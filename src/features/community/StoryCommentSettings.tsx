import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Modal } from '../../components/Shared'
import { useAuth } from '../auth/AuthProvider'
import {
  commentsFeatureEnabled,
  loadOwnerCommentSettings,
  restoreCommentDiscussion,
  saveStoryCommentSettings,
  type CommentMode,
  type OwnerCommentSettings,
} from './commentsApi'
import { CommentChoices, isCommentMode } from './CommentChoices'
import './comments.css'

export default function StoryCommentSettings({
  storyId,
  onSaved,
  knownOwner = false,
}: {
  storyId: string
  onSaved?: () => void
  knownOwner?: boolean
}) {
  const { session: outerSession } = useAuth()
  const accountKey = outerSession
    ? `${outerSession.user.id}:${outerSession.user.is_anonymous ? 'temporary' : 'permanent'}`
    : 'guest'
  return (
    <StoryCommentSettingsView
      key={`${storyId}:${accountKey}`}
      storyId={storyId}
      onSaved={onSaved}
      knownOwner={knownOwner}
    />
  )
}

function StoryCommentSettingsView({
  storyId,
  onSaved,
  knownOwner,
}: {
  storyId: string
  onSaved?: () => void
  knownOwner: boolean
}) {
  const { client, session } = useAuth()
  const [settings, setSettings] = useState<OwnerCommentSettings | null>(null)
  const [savedMode, setSavedMode] = useState<CommentMode>('off')
  const [mode, setMode] = useState<CommentMode>('off')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [confirm, setConfirm] = useState<'save' | 'restore' | null>(null)
  const [restoreId, setRestoreId] = useState('')
  const permanent = Boolean(session && !session.user.is_anonymous)
  const changed = mode !== savedMode

  useEffect(() => {
    let active = true
    if (!commentsFeatureEnabled || !permanent || !client) {
      return
    }
    void loadOwnerCommentSettings(client, storyId)
      .then((value) => {
        if (!active) return
        if (!value.is_owner) {
          setSettings(null)
          return
        }
        const nextMode = isCommentMode(value.mode) ? value.mode : 'off'
        setSettings(value)
        setSavedMode(nextMode)
        setMode(nextMode)
        setMessage('')
      })
      .catch(() => {
        if (active)
          setMessage('Story settings could not be confirmed. Reload to retry.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [client, storyId, permanent])

  if (
    !commentsFeatureEnabled ||
    !permanent ||
    !client ||
    (!settings && !knownOwner)
  )
    return null

  async function save(confirmed = false) {
    if (!client || !settings || busy) return
    const reopening = savedMode === 'off' && mode !== 'off'
    if (reopening && !confirmed) {
      setConfirm('save')
      return
    }
    setBusy(true)
    setMessage('')
    try {
      await saveStoryCommentSettings(
        client,
        storyId,
        mode,
        true,
        reopening && confirmed,
      )
      setSavedMode(mode)
      setMessage('Story comment settings saved.')
      const refreshed = await loadOwnerCommentSettings(client, storyId)
      if (refreshed.is_owner) setSettings(refreshed)
      onSaved?.()
    } catch {
      setMessage(
        'Could not confirm the latest settings. Reload before retrying.',
      )
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  async function restore(confirmed = false) {
    if (!client || !settings || !restoreId || busy) return
    if (!confirmed) {
      setConfirm('restore')
      return
    }
    setBusy(true)
    setMessage('')
    try {
      await restoreCommentDiscussion(
        client,
        storyId,
        restoreId,
        mode,
        true,
        true,
      )
      const refreshed = await loadOwnerCommentSettings(client, storyId)
      if (refreshed.is_owner) setSettings(refreshed)
      setSavedMode(mode)
      setRestoreId('')
      setMessage(
        'The previous conversation was restored with your saved visibility choice.',
      )
      onSaved?.()
    } catch {
      setMessage(
        'Restoration was not confirmed. Your current conversation settings were not changed.',
      )
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  return (
    <section
      className="comments-owner-settings"
      aria-label="Story comment settings"
    >
      <details>
        <summary>
          <span>Comments on this story</span>
          <ChevronDown aria-hidden="true" size={16} />
        </summary>
        {loading ? (
          <p role="status">Checking story settings…</p>
        ) : settings ? (
          <>
            <CommentChoices mode={mode} disabled={busy} onMode={setMode} />
            <div className="comments-settings-actions">
              <button
                type="button"
                className="button secondary"
                disabled={busy || !changed}
                onClick={() => {
                  setMode(savedMode)
                  setMessage('')
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button"
                disabled={busy || !changed}
                onClick={() => void save()}
              >
                {busy ? 'Saving…' : 'Save choices'}
              </button>
            </div>
            {settings.restorable_discussions?.length ? (
              <div className="comments-restore-list">
                <p>
                  Previous conversations from when this story was unpublished:
                </p>
                {settings.restorable_discussions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="button secondary"
                    disabled={busy}
                    onClick={() => {
                      setRestoreId(item.id)
                      setConfirm('restore')
                    }}
                  >
                    Restore conversation from{' '}
                    {new Date(item.created_at).toLocaleDateString()}
                  </button>
                ))}
              </div>
            ) : null}
          </>
        ) : (
          <p role="status">{message || 'Story settings are unavailable.'}</p>
        )}
        {message && settings && <p role="status">{message}</p>}
      </details>
      {confirm && (
        <Modal
          title={
            confirm === 'restore'
              ? 'Restore this conversation?'
              : 'Reopen this conversation?'
          }
          onClose={() => {
            if (!busy) {
              setConfirm(null)
              setRestoreId('')
            }
          }}
        >
          <p>
            {confirm === 'restore'
              ? 'The previous comments may become visible beneath this public story. The selected visibility choice will be saved with the restored conversation.'
              : 'The comments from this story will become visible again under the choices you selected. This does not restore conversations that were removed or permanently deleted.'}
          </p>
          <div className="comments-confirm-actions">
            <button
              className="button secondary"
              type="button"
              disabled={busy}
              onClick={() => {
                setConfirm(null)
                setRestoreId('')
              }}
            >
              Cancel
            </button>
            <button
              className="button"
              type="button"
              disabled={busy}
              onClick={() =>
                void (confirm === 'restore' ? restore(true) : save(true))
              }
            >
              {confirm === 'restore'
                ? 'Restore conversation'
                : 'Reopen conversation'}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
