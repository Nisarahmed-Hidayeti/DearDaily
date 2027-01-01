import { loadRichWriter } from '../../app/routeModules'
import {
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { LoadingState, PageHeading } from '../../components/Shared'
import { createUuid } from '../../lib/uuid'
import { useAuth } from '../auth/AuthProvider'
import { findOnThisDay, HomeSanctuary } from '../dashboard/HomeSanctuary'
import { JournalFilters } from '../dashboard/JournalFilters'
import { useLocalJournalFilters } from '../dashboard/useLocalJournalFilters'
import { JournalTitle } from '../journal/JournalTitle'
import {
  draftFingerprint,
  draftOf,
  entryTitle,
  localDay,
  exportMarkdown,
  newDraft,
  type Draft,
} from '../journal/journalApi'
import { PageAppearance } from '../rich-editor/PageAppearance'
import { documentFromText, documentText } from '../rich-editor/document'
import { entryIcon } from '../rich-editor/emojis'
import { OfflineMediaContext, useOfflineMedia } from './OfflineMedia'
import { VoicePlayer } from '../audio/VoiceNotes'
import type { VoiceNote } from '../audio/audio'
import { OfflineAccess } from './OfflineAccess'
import { DeviceEntryChanged, type OfflineJournal } from './database'
import { OfflineWriteGuard, useOffline } from './OfflineProvider'
import {
  EntryQuickActions,
  EntryQuickActionsProvider,
} from '../dashboard/EntryQuickActions'
import '../rich-editor/write-experience.css'

const RichWriter = lazy(() =>
  loadRichWriter().then((module) => ({
    default: module.RichWriter,
  })),
)

export function OfflineDashboard({ library }: { library: boolean }) {
  const offline = useOffline()!
  const { session } = useAuth()
  const { journal, changed } = offline
  const [entries, setEntries] = useState<
    Awaited<ReturnType<OfflineJournal['list']>>
  >([])
  const { toolbar, visiblePages } = useLocalJournalFilters({
    defaultOrder: library ? 'newest' : 'random',
  })
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const scrollRestored = useRef(false)
  const location = useLocation()
  useEffect(() => {
    if (!journal) return
    let active = true
    void journal
      .list()
      .then((rows) => {
        if (active) {
          setEntries(rows)
          setLoaded(true)
        }
      })
      .catch(() => {
        if (active) {
          setFailed(true)
          setLoaded(true)
        }
      })
    return () => {
      active = false
    }
  }, [journal, changed])

  useLayoutEffect(() => {
    const state = location.state as { restoreJournalScroll?: number } | null
    if (
      library &&
      loaded &&
      !scrollRestored.current &&
      typeof state?.restoreJournalScroll === 'number'
    ) {
      scrollRestored.current = true
      window.scrollTo(0, state.restoreJournalScroll)
    }
  }, [library, loaded, location.state])

  if (!journal) return <OfflineAccess fullPage />
  const matching = visiblePages(entries, ({ id, copy }) => ({
    ...copy.draft,
    id,
    pinnedAt: copy.pinnedAt,
  }))
  const savedHomeEntries = entries
    .filter(({ copy }) => copy.draft.status === 'saved')
    .map(({ id, copy }) => ({
      id,
      title: copy.draft.title,
      entry_date: copy.draft.entry_date,
    }))
    .sort((a, b) =>
      b.entry_date.localeCompare(a.entry_date) || b.id.localeCompare(a.id),
    )
  const pending = entries.filter(({ copy }) => copy.dirty).length
  return (
    <div className={`page journal-library${library ? '' : ' offline-home'}`}>
      {library ? (
        <>
          <PageHeading title="My Journal" />
          <p className="page-subtitle">Private pages saved on this device.</p>
        </>
      ) : (
        <HomeSanctuary
          onThisDay={findOnThisDay(savedHomeEntries, localDay())}
          recentEntries={savedHomeEntries.slice(0, 3)}
          activeDates={[
            ...new Set(savedHomeEntries.map((entry) => entry.entry_date)),
          ]}
        />
      )}
      <p role="status">
        {offline.online ? 'Offline journal' : 'Offline'}
        {pending
          ? ' · ' +
            pending +
            (pending === 1 ? ' change to sync' : ' changes to sync')
          : ''}
      </p>
      {pending > 0 && !session && (
        <p role="status">
          {offline.online ? (
            <Link to="/auth/sign-in?next=/app/settings">
              Sign in to sync your saved writing
            </Link>
          ) : (
            'Reconnect and sign in to sync your saved writing.'
          )}{' '}
          Your changes remain encrypted on this device.
        </p>
      )}
      {failed && <p role="alert">Could not read all downloaded entries.</p>}
      {library && (
        <>
          <div className="row">
            <Link to="/app/write" className="button">
              Write a page
            </Link>
            <Link to="/app/settings" className="button secondary">
              Offline settings
            </Link>
          </div>
          <JournalFilters
            {...toolbar}
            defaultOrder="newest"
          />
          <EntryQuickActionsProvider>
            <div className="journal-gallery">
              {matching.map(({ id, copy, stamp }) => (
                <article className="journal-offline-action-card" key={id}>
                  <Link to={'/app/write/' + id} className="entry-row">
                    <h2 className="journal-card-title-spacer">
                      {entryTitle(copy.draft.title, copy.draft.entry_date)}
                    </h2>
                    <time>{copy.draft.entry_date}</time>
                    {copy.conflict && <p>Review conflicting versions</p>}
                  </Link>
                  <div className="journal-list-actions">
                    <EntryQuickActions
                      id={id}
                      draft={copy.draft}
                      storage="offline"
                      pinned={!!copy.pinnedAt}
                      onPin={async (next) => {
                        await journal.write(
                          id,
                          {
                            ...copy,
                            pinnedAt: next ? new Date().toISOString() : null,
                          },
                          stamp,
                        )
                        offline.notifySaved()
                      }}
                      onDelete={async () => {
                        await journal.removeEntry(id, stamp)
                        offline.notifySaved()
                      }}
                    />
                  </div>
                </article>
              ))}
            </div>
          </EntryQuickActionsProvider>
          {!matching.length && (
            <p>
              {entries.length
                ? 'No matching pages.'
                : 'No downloaded pages found.'}
            </p>
          )}
        </>
      )}
    </div>
  )
}

export function OfflineEditor() {
  const journal = useOffline()!.journal
  const { id } = useParams()
  if (!journal) return <OfflineAccess fullPage />
  return (
    <OfflineMediaContext.Provider value={journal}>
      <DeviceEditor
        key={journal.account + '/' + (id ?? '')}
        journal={journal}
        existingId={id}
      />
    </OfflineMediaContext.Provider>
  )
}

type LocalEntry = NonNullable<Awaited<ReturnType<OfflineJournal['read']>>>

function DeviceEditor({
  journal,
  existingId,
}: {
  journal: OfflineJournal
  existingId?: string
}) {
  const { notifySaved, changed, online, message } = useOffline()!
  const { session } = useAuth()
  const writeGuard = useContext(OfflineWriteGuard)
  const [id] = useState(() => existingId ?? createUuid())
  const [draft, setDraft] = useState(newDraft)
  const [pending, setPending] = useState(false)
  const [loaded, setLoaded] = useState(!existingId)
  const [error, setError] = useState('')
  const [entry, setEntry] = useState<LocalEntry>()
  const lastDraft = useRef(draft)
  const storedDraft = useRef(draft)
  const saveInProgress = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const watched = useRef(false)
  const recoveryId = useRef<string | undefined>(undefined)

  useEffect(() => {
    const target = recoveryId.current ?? existingId
    if (!target) return
    let active = true
    const storedAtStart = storedDraft.current
    void journal
      .read(target)
      .then((current) => {
        if (!active || (recoveryId.current ?? existingId) !== target) return
        if (!current) {
          setError('This entry is unavailable in the offline journal.')
          return
        }
        setEntry(current)
        if (
          !watched.current ||
          (lastDraft.current === storedAtStart &&
            storedDraft.current === storedAtStart)
        ) {
          lastDraft.current = current.copy.draft
          storedDraft.current = current.copy.draft
          setDraft(current.copy.draft)
        }
        watched.current = true
        setLoaded(true)
      })
      .catch(() => {
        if (active) setError('This offline entry could not be read.')
      })
    return () => {
      active = false
    }
  }, [changed, existingId, journal])

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current)
    if (saveInProgress.current || lastDraft.current === storedDraft.current)
      return
    saveInProgress.current = true
    try {
      let savedNew = false
      let retries = 0
      while (lastDraft.current !== storedDraft.current) {
        const snapshot = lastDraft.current
        const target = recoveryId.current ?? id
        const current = await journal.read(target)
        const previous = storedDraft.current
        const stored = current?.copy.draft
        const canonicalPrevious = {
          ...previous,
          title: entryTitle(previous.title, previous.entry_date),
        }
        const otherEditorChanged =
          stored &&
          draftFingerprint(stored) !== draftFingerprint(previous) &&
          draftFingerprint(stored) !== draftFingerprint(canonicalPrevious)
        if (
          otherEditorChanged ||
          (!current && existingId && !recoveryId.current)
        ) {
          if (recoveryId.current) throw new DeviceEntryChanged()
          // Store the second editor’s writing locally. It stays out of the
          // sync queue unless the user chooses to keep it as a new entry.
          recoveryId.current = createUuid()
          continue
        }
        try {
          const copy = current?.copy ?? {
            version: null,
            pending: null,
            ...(recoveryId.current
              ? { conflict: { server: null, device: true as const } }
              : {}),
          }
          const next = { ...copy, draft: snapshot, dirty: true }
          const stamp = await journal.write(target, next, current?.stamp)
          storedDraft.current = snapshot
          setEntry({ id: target, stamp, copy: next })
          savedNew ||= !existingId
        } catch (error) {
          // A synchronization acknowledgement can advance the stamp while
          // the editor is saving. Reread before comparing the visible draft.
          if (!(error instanceof DeviceEntryChanged) || ++retries >= 4)
            throw error
        }
      }
      if (
        (savedNew && location.pathname === '/app/write') ||
        (recoveryId.current && location.pathname === '/app/write/' + id)
      )
        window.history.replaceState(
          window.history.state,
          '',
          '/app/write/' + (recoveryId.current ?? id),
        )
      setPending(false)
      setError('')
      notifySaved()
    } catch (error) {
      setError(
        error instanceof DeviceEntryChanged
          ? 'Another tab changed this page. Your current writing is here. Export a copy before reopening the entry.'
          : 'This device could not save the latest writing. Export a copy before leaving.',
      )
    } finally {
      saveInProgress.current = false
    }
  }, [existingId, id, journal, notifySaved])

  useEffect(() => {
    if (!pending) return
    const releaseGuard = writeGuard?.()
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    const leaving = (event: MouseEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest('a[href]') &&
        !window.confirm(
          'Your latest edits are still in this editor. Leave this page?',
        )
      ) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', warn)
    document.addEventListener('click', leaving, true)
    return () => {
      releaseGuard?.()
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('click', leaving, true)
    }
  }, [pending, writeGuard])

  useEffect(() => {
    const flushWhenHidden = () => {
      if (document.visibilityState === 'hidden') void flush()
    }
    document.addEventListener('visibilitychange', flushWhenHidden)
    return () => {
      document.removeEventListener('visibilitychange', flushWhenHidden)
      void flush()
    }
  }, [flush])

  function edit(update: Partial<Draft>) {
    const next = { ...lastDraft.current, ...update }
    lastDraft.current = next
    setDraft(next)
    setPending(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void flush(), 350)
  }

  async function keepRecovery() {
    if (!entry || pending || !entry.copy.conflict?.device) return
    try {
      const next = { ...entry.copy, conflict: undefined }
      const stamp = await journal.write(entry.id, next, entry.stamp)
      setEntry({ ...entry, stamp, copy: next })
      notifySaved()
    } catch {
      setError(
        'Could not keep the recovery as a new page. Your copy remains available.',
      )
    }
  }

  async function keepCloud() {
    if (!entry || pending || !entry.copy.conflict) return
    if (
      !window.confirm(
        entry.copy.conflict.device
          ? 'Discard this device recovery copy? Export it first if you want to keep it.'
          : 'Use the cloud version on this device? Export your offline writing first if you want to keep it.',
      )
    )
      return
    try {
      const server = entry.copy.conflict.server
      if (!server) await journal.removeEntry(entry.id, entry.stamp)
      else
        await journal.write(
          id,
          {
            draft: draftOf(server),
            version: server.version,
            dirty: false,
            pending: null,
            pinnedAt: entry.copy.pinnedAt,
          },
          entry.stamp,
        )
      notifySaved()
      if (!server) {
        setError(
          entry.copy.conflict.device
            ? 'Recovery copy removed.'
            : 'This entry was removed from the cloud.',
        )
        setLoaded(false)
      } else {
        const next = draftOf(server)
        lastDraft.current = next
        storedDraft.current = next
        setDraft(next)
      }
    } catch {
      setError(
        'Could not resolve the conflict. Your current writing remains in the editor.',
      )
    }
  }

  if (!loaded)
    return error ? (
      <p className="page" role="alert">
        {error}
      </p>
    ) : (
      <LoadingState>Opening your offline page…</LoadingState>
    )
  return (
    <div
      className="page editor-page notion-editor"
      data-unsaved-writing={pending}
    >
      <header className="writer-topbar">
        <Link to="/app/journal" className="writer-breadcrumb">
          My Journal
        </Link>
        <span>{online ? 'Offline journal' : 'Offline'}</span>
      </header>
      {(error || message) && <p role="alert">{error || message}</p>}
      {entry?.copy.dirty && !session && (
        <p role="status">
          {online ? (
            <Link to="/auth/sign-in?next=/app/settings">
              Sign in to sync this page
            </Link>
          ) : (
            'Reconnect and sign in to sync this page.'
          )}{' '}
          Your writing remains encrypted on this device.
        </p>
      )}
      {entry?.copy.conflict && (
        <section className="panel" aria-label="Conflicting versions">
          <p>
            {entry.copy.conflict.device
              ? 'Another tab changed this page. Your edits were kept in a device recovery copy.'
              : entry.copy.conflict.server
                ? 'The cloud entry changed while you were editing. Your offline writing is preserved below.'
                : 'This entry was removed from the cloud. Your offline writing is preserved below.'}
          </p>
          {entry.copy.conflict.server && (
            <details>
              <summary>Read the cloud version</summary>
              <p>{entry.copy.conflict.server.body}</p>
            </details>
          )}
          <button
            type="button"
            className="button secondary"
            disabled={pending}
            onClick={() => void keepCloud()}
          >
            {entry.copy.conflict.device
              ? 'Discard device recovery copy'
              : 'Use cloud version on this device'}
          </button>
          {entry.copy.conflict.device && (
            <button
              type="button"
              className="button secondary"
              disabled={pending}
              onClick={() => void keepRecovery()}
            >
              Keep as a new page
            </button>
          )}
        </section>
      )}
      <div className="editor-layout">
        <section className="writing-paper">
          <PageAppearance
            showCover
            offline
            document={draft.writing_document ?? documentFromText(draft.body)}
            icon={entryIcon(draft.writing_document, draft.page_icon)}
            preset={draft.cover_preset}
            onApply={({ document, preset, icon }) =>
              edit({
                writing_document: document,
                cover_preset: preset,
                page_icon: icon,
              })
            }
          />
          <div className="editor-canvas">
            <label className="sr-only" htmlFor="entry-title">
              Entry title
            </label>
            <JournalTitle
              value={draft.title}
              placeholder="Untitled page"
              onChange={(title) => edit({ title })}
            />
            <label>
              Entry date{' '}
              <input
                type="date"
                value={draft.entry_date}
                onChange={(event) => {
                  if (event.target.value)
                    edit({ entry_date: event.target.value })
                }}
              />
            </label>
            <Suspense
              fallback={<LoadingState>Opening the editor…</LoadingState>}
            >
              <RichWriter
                voice={{
                  notes: draft.voice_notes ?? [],
                  renderNote: (note) => <OfflineRecording note={note} />,
                }}
                value={draft.writing_document ?? documentFromText(draft.body)}
                onChange={(document) =>
                  edit({
                    writing_document: document,
                    body: documentText(document),
                  })
                }
                footerAction={
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => exportMarkdown(lastDraft.current)}
                  >
                    Export private copy
                  </button>
                }
              />
            </Suspense>
          </div>
        </section>
      </div>
    </div>
  )
}

function OfflineRecording({ note }: { note: VoiceNote }) {
  const { url } = useOfflineMedia(note.id)
  return url ? (
    <VoicePlayer key={url} note={note} localSource={url} compact />
  ) : (
    <p>Recording unavailable offline.</p>
  )
}
