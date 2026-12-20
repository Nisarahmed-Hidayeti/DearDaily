import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { isCommentMode } from '../community/CommentChoices'
import {
  commentsFeatureEnabled,
  commentsRolloutEnabled,
  loadOwnerCommentSettings,
  saveStoryCommentSettings,
  type CommentMode,
  type OwnerCommentSettings,
} from '../community/commentsApi'

type Choices = { mode: CommentMode; notifications: boolean }
type Preferences = {
  key: string
  saved: Choices
  selected: Choices
  confirmed: boolean
}

const closed: Choices = { mode: 'off', notifications: false }

function matches(settings: OwnerCommentSettings, choices: Choices) {
  return (
    settings.is_owner === true &&
    settings.mode === choices.mode &&
    settings.notifications_enabled === choices.notifications
  )
}

export function usePublicationComments(
  storyId: string,
  published: boolean,
  reviewing: boolean,
) {
  const { client, session } = useAuth()
  const enabled = Boolean(
    commentsFeatureEnabled && client && session && !session.user.is_anonymous,
  )
  const key = JSON.stringify([session?.user.id, storyId, published])
  const [preferences, setPreferences] = useState<Preferences | null>(null)
  const [unavailable, setUnavailable] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const current = enabled && preferences?.key === key ? preferences : null
  const loadedPublished = published && !!current
  const loading = enabled && reviewing && !current && unavailable !== key

  useEffect(() => {
    if (!enabled || !client || !reviewing || saving || loadedPublished) return
    let active = true
    // A private page has no discussion. Never interpret a missing owner
    // response for an existing public story as permission to open comments.
    async function read() {
      if (!client || !(await commentsRolloutEnabled(client))) return
      if (!published) {
        return {
          key,
          saved: closed,
          selected: { mode: 'both' as const, notifications: false },
          confirmed: false,
        }
      }
      const settings = await loadOwnerCommentSettings(client, storyId)
      if (
        settings?.is_owner !== true ||
        !isCommentMode(settings.mode) ||
        typeof settings.notifications_enabled !== 'boolean'
      )
        return
      const saved = {
        mode: settings.mode,
        notifications: settings.notifications_enabled,
      }
      return { key, selected: saved, saved, confirmed: false }
    }
    void read()
      .catch(() => undefined)
      .then((next) => {
        if (!active) return
        setUnavailable(next ? '' : key)
        setPreferences((previous) => {
          // Keep an explicit choice when returning from review to the same draft.
          if (next && !published && previous?.key === key) return previous
          return next ?? null
        })
      })
    return () => {
      active = false
    }
  }, [
    enabled,
    client,
    key,
    published,
    reviewing,
    saving,
    storyId,
    loadedPublished,
  ])

  const changed =
    !!current &&
    (current.saved.mode !== current.selected.mode ||
      current.saved.notifications !== current.selected.notifications)
  const reopening =
    !!current &&
    published &&
    current.saved.mode === 'off' &&
    current.selected.mode !== 'off'

  function choose(next: Partial<Choices>) {
    if (!current || saving) return
    setMessage('')
    setPreferences({
      ...current,
      selected: { ...current.selected, ...next },
      confirmed: next.mode === undefined && current.confirmed,
    })
  }

  // The publication trigger creates a closed discussion. Only the confirmed
  // writer action below can open it. A failed insert must never write settings.
  async function save(afterPublish: boolean) {
    if (!current || !changed) return true
    if (!client || saving || (reopening && !current.confirmed)) return false
    const { selected } = current
    setSaving(true)
    setMessage('')
    let verified = false
    try {
      const result = await saveStoryCommentSettings(
        client,
        storyId,
        selected.mode,
        selected.notifications,
        reopening && current.confirmed,
      )
      verified = matches(result, selected)
    } catch {
      // The response may have been lost after the transaction committed.
    }
    if (!verified) {
      try {
        verified = matches(
          await loadOwnerCommentSettings(client, storyId),
          selected,
        )
      } catch {
        // Do not claim that an uncertain write succeeded or that it failed.
      }
    }
    if (verified) {
      setPreferences({ ...current, saved: selected, confirmed: false })
      if (!afterPublish) setMessage('Comment settings saved.')
    } else {
      setMessage(
        (afterPublish ? 'Story published. ' : '') +
          'Could not confirm comment settings. Check the public story before sharing.',
      )
    }
    setSaving(false)
    return verified
  }

  function reset() {
    setMessage('')
    setPreferences(null)
    setUnavailable('')
  }

  return {
    enabled,
    current,
    loading,
    changed,
    reopening,
    saving,
    message,
    choose,
    save,
    reset,
    confirm: (confirmed: boolean) =>
      current && setPreferences({ ...current, confirmed }),
  }
}
