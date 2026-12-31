import type { StoryMetadata } from '../community/communityApi'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useAuth } from '../auth/AuthProvider'
import { createUuid } from '../../lib/uuid'
import {
  draftOf,
  draftFingerprint,
  entryTitle,
  JournalSaveError,
  loadEntry,
  newDraft,
  readStories,
  removeEntry,
  saveEntry,
  publishStory,
  unpublishStory,
} from './journalApi'
import type { Draft, JournalEntry } from './journalApi'

import { documentAssetIds } from '../media/mediaApi'
import { documentText } from '../rich-editor/document'
import { recoveryStorageKey, type Recovery } from './recoveryStorage'

function isBlankJournalDraft(draft: Draft) {
  const title = draft.title.trim()
  const hasCustomTitle =
    title.length > 0 && title !== entryTitle('', draft.entry_date)
  const documentHasText = Boolean(
    draft.writing_document && documentText(draft.writing_document).trim(),
  )
  return !(
    hasCustomTitle ||
    draft.body.trim() ||
    documentHasText ||
    draft.page_icon ||
    draft.music ||
    draft.voice_notes?.length ||
    documentAssetIds(draft.writing_document).length ||
    draft.mood !== null ||
    draft.category !== 'Personal' ||
    draft.tags.length ||
    draft.writing_document?.icon ||
    draft.writing_document?.page ||
    (draft.cover_preset && draft.cover_preset !== 'none')
  )
}

export function useJournalEntry(
  existingId?: string,
  newId?: string,
  importingDeviceDraft = false,
) {
  const { client, session } = useAuth()
  const userId = session!.user.id
  const [id] = useState(() => existingId ?? newId ?? createUuid())
  const [loadInitially] = useState(Boolean(existingId))
  const [initialDraft] = useState(newDraft)
  const [draft, setDraft] = useState<Draft>(initialDraft)
  const [row, setRow] = useState<JournalEntry | null>(null)
  const [confirmed, setConfirmed] = useState(() =>
    draftFingerprint(initialDraft),
  )
  const [ready, setReady] = useState(!existingId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [retryDelay, setRetryDelay] = useState(0)
  const retries = useRef(0)
  const [publicVoiceCount, setPublicVoiceCount] = useState(0)
  const [published, setPublished] = useState(false)
  const [publicationStatus, setPublicationStatus] = useState<
    'loading' | 'ready' | 'error'
  >(loadInitially ? 'loading' : 'ready')
  const publicationRequest = useRef(0)
  const [publicMetadata, setPublicMetadata] = useState<StoryMetadata | null>(
    null,
  )
  const epoch = useRef(0)
  const lock = useRef(false)
  const pendingSave = useRef<Promise<JournalEntry | undefined> | null>(null)
  const emptyNewPage = !row && isBlankJournalDraft(draft)
  const dirty = !emptyNewPage && draftFingerprint(draft) !== confirmed
  const recoveryKey = recoveryStorageKey(
    userId,
    loadInitially || row || importingDeviceDraft ? id : 'new',
  )
  const [initialCheckpoint] = useState(() => {
    try {
      const value = localStorage.getItem(recoveryKey)
      if (value === null) return null
      const recovery = JSON.parse(value) as Recovery | null
      return recovery?.draft && typeof recovery.draft.body === 'string'
        ? { key: recoveryKey, value, recovery }
        : null
    } catch {
      return null
    }
  })
  const [recovery, setRecovery] = useState(initialCheckpoint?.recovery ?? null)
  const [savedLocally, setSavedLocally] = useState(false)
  const lastCheckpoint = useRef<{ key: string; value: string } | null>(
    initialCheckpoint,
  )
  useLayoutEffect(() => {
    if (!ready || recovery) return
    let stored = false
    try {
      const previous = lastCheckpoint.current
      if (dirty) {
        const existing = localStorage.getItem(recoveryKey)
        // Another editor can hold unsynced writing for the same entry.
        if (
          existing === null ||
          (previous?.key === recoveryKey && existing === previous.value)
        ) {
          const value = JSON.stringify({ draft, version: row?.version ?? null })
          localStorage.setItem(recoveryKey, value)
          lastCheckpoint.current = { key: recoveryKey, value }
          stored = true
        }
      } else {
        lastCheckpoint.current = null
      }
      if (
        previous &&
        (!dirty || (stored && previous.key !== recoveryKey)) &&
        localStorage.getItem(previous.key) === previous.value
      )
        localStorage.removeItem(previous.key)
    } catch {
      // Storage can be disabled or full.
    }
    // Adopt the entry URL only when it can reopen the latest committed words.
    if (
      row &&
      (!dirty || stored) &&
      window.location.pathname === '/app/write'
    ) {
      window.history.replaceState(window.history.state, '', '/app/write/' + id)
    }
    let active = true
    queueMicrotask(() => {
      if (active) setSavedLocally(stored)
    })
    return () => {
      active = false
    }
  }, [ready, recovery, dirty, draft, row, recoveryKey, id])
  useEffect(() => {
    if (!ready || !recovery || recovery.version !== (row?.version ?? null))
      return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      setDraft(recovery.draft)
      setRecovery(null)
    })
    return () => {
      active = false
    }
  }, [ready, recovery, row?.version])
  const discardRecovery = () => {
    try {
      const checkpoint = lastCheckpoint.current
      if (
        checkpoint &&
        localStorage.getItem(checkpoint.key) === checkpoint.value
      )
        localStorage.removeItem(checkpoint.key)
      lastCheckpoint.current = null
    } catch {
      // Storage can be disabled.
    }
    setRecovery(null)
  }
  useEffect(() => {
    const lifetime = epoch
    return () => {
      lifetime.current++
    }
  }, [])
  const refreshPublication = useCallback(async () => {
    if (!client) return
    const generation = epoch.current
    const request = ++publicationRequest.current
    const current = () =>
      generation === epoch.current && request === publicationRequest.current
    setPublicationStatus('loading')
    try {
      const stories = await readStories(client, id)
      if (!current()) return
      const story = stories[0]
      setPublished(!!story)
      setPublicVoiceCount(story?.voice_notes?.length ?? 0)
      setPublicMetadata((story as typeof story & StoryMetadata) ?? null)
      setPublicationStatus('ready')
    } catch {
      if (current()) setPublicationStatus('error')
    }
  }, [client, id])

  const reload = useCallback(async () => {
    if (!client) return
    const generation = epoch.current
    setReady(false)
    setError('')
    void refreshPublication()
    try {
      const entry = await loadEntry(client, userId, id)
      if (generation !== epoch.current) return
      setDraft(draftOf(entry))
      setConfirmed(draftFingerprint(draftOf(entry)))
      setRow(entry)
      setReady(true)
    } catch {
      if (generation === epoch.current)
        setError(
          'Could not load this entry. Your current words remain here; export them before reloading.',
        )
    }
  }, [client, userId, id, refreshPublication])
  useEffect(() => {
    const generation = epoch.current
    void Promise.resolve().then(() => {
      if (loadInitially && generation === epoch.current) void reload()
    })
  }, [loadInitially, reload])
  const save = useCallback((): Promise<JournalEntry | undefined> => {
    if (lock.current) return pendingSave.current ?? Promise.resolve(undefined)
    if (!client || !ready || recovery) return Promise.resolve(undefined)
    const generation = epoch.current
    const snapshot = {
      ...draft,
      status: 'saved' as const,
    }
    lock.current = true
    setBusy(true)
    setError('')
    const request = (async () => {
      try {
        if (isBlankJournalDraft(snapshot)) {
          if (!row) return
          await removeEntry(client, userId, id, row.version)
          if (generation !== epoch.current) return
          retries.current = 0
          setRetryDelay(0)
          setRow(null)
          setConfirmed(draftFingerprint(snapshot))
          publicationRequest.current++
          setPublished(false)
          setPublicVoiceCount(0)
          setPublicMetadata(null)
          setPublicationStatus('ready')
          setDraft((current) => ({ ...current, status: 'saved' }))
          if (window.location.pathname === `/app/write/${id}`)
            window.history.replaceState(
              window.history.state,
              '',
              `/app/write${window.location.search}${window.location.hash}`,
            )
          return
        }
        const result = await saveEntry(
          client,
          userId,
          id,
          snapshot,
          row?.version ?? null,
        )
        if (generation !== epoch.current) return
        retries.current = 0
        setRetryDelay(0)
        setRow(result)
        setConfirmed(draftFingerprint(draftOf(result)))
        // Canonical titles are merged only if the submitted title was not edited meanwhile.
        setDraft((current) => ({
          ...current,
          title:
            current.title === snapshot.title ? result.title : current.title,
          status: 'saved',
        }))
        return result
      } catch (cause) {
        if (generation === epoch.current) {
          if (
            cause instanceof JournalSaveError &&
            cause.kind === 'retryable' &&
            retries.current < 3
          ) {
            setRetryDelay(2000 * 2 ** retries.current)
            retries.current++
          } else {
            setRetryDelay(0)
            setError(
              cause instanceof JournalSaveError
                ? cause.message
                : 'Cloud save not confirmed. Keep or export your recovery copy.',
            )
          }
        }
      } finally {
        lock.current = false
        pendingSave.current = null
        if (generation === epoch.current) setBusy(false)
      }
    })()
    pendingSave.current = request
    return request
  }, [client, ready, draft, userId, id, row, recovery])
  useEffect(() => {
    if (!ready || !dirty || busy || error || recovery || !navigator.onLine)
      return
    const timer = window.setTimeout(() => void save(), retryDelay || 1200)
    return () => window.clearTimeout(timer)
  }, [
    ready,
    dirty,
    busy,
    error,
    save,
    row,
    draft.title,
    draft.body,
    draft.entry_date,
    recovery,
    retryDelay,
  ])
  useEffect(() => {
    if (!dirty || savedLocally) return
    const before = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    const leave = (event: MouseEvent) => {
      const anchor = (event.target as Element).closest?.('a[href]')
      if (
        anchor &&
        !window.confirm(
          'Some changes are not saved. Leave this page? Export a copy first if you need it.',
        )
      ) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', before)
    document.addEventListener('click', leave, true)
    return () => {
      window.removeEventListener('beforeunload', before)
      document.removeEventListener('click', leave, true)
    }
  }, [dirty, savedLocally])
  async function action(
    kind: 'publish' | 'unpublish' | 'delete',
    metadata?: StoryMetadata,
  ) {
    if (
      !client ||
      !row ||
      lock.current ||
      (kind !== 'delete' && publicationStatus !== 'ready') ||
      (kind === 'publish' && (dirty || recovery))
    )
      return false
    const generation = epoch.current
    lock.current = true
    setBusy(true)
    setError('')
    try {
      if (kind === 'publish') {
        const story = metadata
          ? await publishStory(client, userId, row, published, metadata)
          : await publishStory(client, userId, row, published)
        if (generation === epoch.current) {
          setPublished(true)
          setPublicVoiceCount(story.voice_notes?.length ?? 0)
          if (metadata) setPublicMetadata(metadata)
        }
      } else if (kind === 'unpublish') {
        await unpublishStory(client, id)
        if (generation === epoch.current) setPublished(false)
      } else await removeEntry(client, userId, id, row.version)
      return generation === epoch.current
    } catch (cause) {
      if (generation === epoch.current)
        setError(
          cause instanceof Error &&
            cause.message.startsWith('Voice notes could not be copied')
            ? cause.message
            : 'The action was not confirmed. Reload to check the server before trying again.',
        )
      return false
    } finally {
      lock.current = false
      if (generation === epoch.current) setBusy(false)
    }
  }
  useEffect(() => {
    const retry = () => {
      if (!ready && loadInitially) void reload()
      else {
        if (loadInitially && publicationStatus === 'error')
          void refreshPublication()
        if (dirty && !recovery) void save()
      }
    }
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [
    dirty,
    ready,
    loadInitially,
    reload,
    recovery,
    save,
    publicationStatus,
    refreshPublication,
  ])
  return {
    savedLocally,
    recovery,
    discardRecovery,
    publicVoiceCount,
    id,
    draft,
    setDraft,
    row,
    ready,
    busy,
    error,
    dirty,
    published,
    publicMetadata,
    publicationStatus,
    refreshPublication,
    save,
    reload,
    action,
  }
}
