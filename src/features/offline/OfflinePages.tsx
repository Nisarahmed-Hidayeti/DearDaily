import {
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import { Link, useParams } from 'react-router-dom'
import { LoadingState } from '../../components/Shared'
import { HomeSanctuary } from '../dashboard/HomeSanctuary'
import { JournalTitle } from '../journal/JournalTitle'
import {
  draftFingerprint,
  draftOf,
  entryTitle,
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
import '../rich-editor/write-experience.css'

const RichWriter = lazy(() =>
  import('../rich-editor/RichWriter').then((module) => ({
    default: module.RichWriter,
  })),
)

export function OfflineDashboard({ library }: { library: boolean }) {
  const offline = useOffline()!
  const { journal, changed } = offline
  const [entries, setEntries] = useState<
    Awaited<ReturnType<OfflineJournal['list']>>
  >([])
  const [search, setSearch] = useState('')
  const [oldest, setOldest] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!journal) return
    let active = true
    void journal
      .list()
      .then((rows) => {
        if (active) setEntries(rows)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [journal, changed])

  if (!journal) return <OfflineAccess fullPage />
  const ordered = entries
    .slice()
    .sort(
      (a, b) =>
        Number(!!b.copy.pinnedAt) - Number(!!a.copy.pinnedAt) ||
        a.copy.draft.entry_date.localeCompare(b.copy.draft.entry_date) *
          (oldest ? 1 : -1),
    )
  const matching = ordered.filter(({ copy: { draft } }) =>
    [draft.title, draft.body, draft.entry_date, ...draft.tags].some((value) =>
      value.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
    ),
  )
  const pending = entries.filter(({ copy }) => copy.dirty).length
  return (
    <div className="page journal-library">
      {library ? (
        <h1>My Journal</h1>
      ) : (
        <HomeSanctuary
          memories={ordered.map(({ id, copy }) => ({ id, ...copy.draft }))}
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
      {failed && <p role="alert">Could not read all downloaded entries.</p>}
      <div className="row">
        <Link to="/app/write" className="button">
          Write a page
        </Link>
        <Link to="/app/settings" className="button secondary">
          Offline settings
        </Link>
      </div>
      <label>
        Search downloaded entries{' '}
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      <label>
        Sort{' '}
        <select
          value={oldest ? 'oldest' : 'newest'}
          onChange={(event) => setOldest(event.target.value === 'oldest')}
        >
          <option value="newest">Newest</option>
          <option value="oldest">Oldest</option>
        </select>
      </label>
      <div className="journal-gallery">
        {matching.map(({ id, copy, stamp }) => (
          <article className="entry-row" key={id}>
            <Link to={'/app/write/' + id}>
              <h2>{entryTitle(copy.draft.title, copy.draft.entry_date)}</h2>
              <time>{copy.draft.entry_date}</time>
              {copy.conflict && <p>Review conflicting versions</p>}
            </Link>
            <button
              className="text-button"
              type="button"
              aria-pressed={!!copy.pinnedAt}
              onClick={() =>
                void journal
                  .write(
                    id,
                    {
                      ...copy,
                      pinnedAt: copy.pinnedAt ? null : new Date().toISOString(),
                    },
                    stamp,
                  )
                  .then(offline.notifySaved)
                  .catch(() => setFailed(true))
              }
            >
              {copy.pinnedAt ? 'Unpin on this device' : 'Pin on this device'}
            </button>
          </article>
        ))}
      </div>
      {!matching.length && <p>No downloaded pages found.</p>}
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
  const writeGuard = useContext(OfflineWriteGuard)
  const [id] = useState(() => existingId ?? crypto.randomUUID())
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

  useEffect(() => {
    if (!existingId) return
    let active = true
    const storedAtStart = storedDraft.current
    void journal
      .read(existingId)
      .then((current) => {
        if (!active) return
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
        const current = await journal.read(id)
        const previous = storedDraft.current
        const stored = current?.copy.draft
        const canonicalPrevious = {
          ...previous,
          title: entryTitle(previous.title, previous.entry_date),
        }
        if (
          stored &&
          draftFingerprint(stored) !== draftFingerprint(previous) &&
          draftFingerprint(stored) !== draftFingerprint(canonicalPrevious)
        )
          throw new DeviceEntryChanged()
        if (!current && existingId) throw new DeviceEntryChanged()
        try {
          const copy = current?.copy ?? { version: null, pending: null }
          const next = { ...copy, draft: snapshot, dirty: true }
          const stamp = await journal.write(id, next, current?.stamp)
          storedDraft.current = snapshot
          setEntry({ id, stamp, copy: next })
          savedNew ||= !existingId
        } catch (error) {
          // A synchronization acknowledgement can advance the stamp while
          // the editor is saving. Reread before comparing the visible draft.
          if (!(error instanceof DeviceEntryChanged) || ++retries >= 4)
            throw error
        }
      }
      if (savedNew && location.pathname === '/app/write')
        window.history.replaceState(
          window.history.state,
          '',
          '/app/write/' + id,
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

  async function keepCloud() {
    if (!entry || pending || !entry.copy.conflict) return
    if (
      !window.confirm(
        'Use the cloud version on this device? Export your offline writing first if you want to keep it.',
      )
    )
      return
    try {
      const server = entry.copy.conflict.server
      if (!server) await journal.removeEntry(id, entry.stamp)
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
        setError('This entry was removed from the cloud.')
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
      {entry?.copy.conflict && (
        <section className="panel" aria-label="Conflicting versions">
          <p>
            {entry.copy.conflict.server
              ? 'The cloud entry changed while you were editing.'
              : 'This entry was removed from the cloud.'}{' '}
            Your offline writing is preserved below.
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
            Use cloud version on this device
          </button>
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
            {draft.voice_notes?.map((note) => (
              <OfflineRecording key={note.id} note={note} />
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}

function OfflineRecording({ note }: { note: VoiceNote }) {
  const { url } = useOfflineMedia(note.id)
  return url ? (
    <VoicePlayer key={url} note={note} localSource={url} />
  ) : (
    <p>Recording unavailable offline.</p>
  )
}
