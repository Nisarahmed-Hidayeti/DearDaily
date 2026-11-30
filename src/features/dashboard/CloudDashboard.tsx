import { PinControl } from '../pins/PinControl'
import { availableMoods } from '../journal/entryMetadata'
import { entryIcon } from '../rich-editor/emojis'
import { PageCover } from '../rich-editor/PageCover'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, Plus } from 'lucide-react'
import { LoadingState, PageHeading } from '../../components/Shared'
import { useAuth } from '../auth/AuthProvider'
import {
  entryTitle,
  readJournalOverview,
  readJournalPage,
} from '../journal/journalApi'
import type { EntrySummary, JournalCursor } from '../journal/journalApi'
import { journalStats } from '../journal/journalStats'
import { listDeviceDrafts } from '../journal/localDrafts'
import ActivityHeatmap from './ActivityHeatmap'
export default function CloudDashboard({
  library = false,
}: {
  library?: boolean
}) {
  const { client, session } = useAuth()
  const [rows, setRows] = useState<EntrySummary[]>([])
  const [status, setStatus] = useState('loading')
  const [refresh, setRefresh] = useState(0)
  const [search, setSearch] = useState('')
  const [mood, setMood] = useState('All moods')
  const [date, setDate] = useState('')
  const [deviceDrafts, setDeviceDrafts] = useState(() => listDeviceDrafts())
  const [order, setOrder] = useState('newest')
  const [cursors, setCursors] = useState<(JournalCursor | null)[]>([null])
  const [nextCursor, setNextCursor] = useState<JournalCursor | null>(null)
  const page = cursors.length - 1
  const after = cursors[page] ?? null
  const [overview, setOverview] = useState<Awaited<
    ReturnType<typeof readJournalOverview>
  > | null>(null)
  const [activityWindow] = useState(() => journalStats([]).activity)
  const [view, setView] = useState<'list' | 'gallery'>(() => {
    try {
      return localStorage.getItem('deardaily.library-view') === 'list'
        ? 'list'
        : 'gallery'
    } catch {
      return 'gallery'
    }
  })
  useEffect(() => {
    if (!client || !session) return
    let active = true
    let sequence = 0
    const load = async () => {
      const request = ++sequence
      try {
        const result = await readJournalPage(client, {
          search,
          mood: mood === 'All moods' ? null : mood,
          date: date || null,
          order,
          after,
        })
        if (active && request === sequence) {
          setRows(result.rows)
          setNextCursor(result.next)
          setStatus('ready')
        }
      } catch {
        if (active && request === sequence) setStatus('error')
      }
    }
    const delay = window.setTimeout(load, search ? 250 : 0)
    window.addEventListener('focus', load)
    return () => {
      active = false
      window.clearTimeout(delay)
      window.removeEventListener('focus', load)
    }
  }, [client, session, refresh, search, mood, date, order, after])
  useEffect(() => {
    if (!client || !session) return
    let active = true
    const load = () =>
      void readJournalOverview(
        client,
        activityWindow[0].date,
        activityWindow.at(-1)!.date,
      )
        .then((result) => {
          if (active) setOverview(result)
        })
        .catch(() => {
          if (active) setOverview(null)
        })
    load()
    window.addEventListener('focus', load)
    return () => {
      active = false
      window.removeEventListener('focus', load)
    }
  }, [client, session, refresh, activityWindow])
  useEffect(() => {
    const refreshLocal = () => setDeviceDrafts(listDeviceDrafts())
    window.addEventListener('focus', refreshLocal)
    return () => window.removeEventListener('focus', refreshLocal)
  }, [])
  const activity = activityWindow.map((day) => {
    const count = overview?.activity[day.date] ?? 0
    return { ...day, minutes: count, level: Math.min(count, 4) }
  })
  function resetPage() {
    setCursors([null])
    setNextCursor(null)
    setStatus('loading')
  }
  return (
    <div className={`page dashboard ${library ? 'journal-library' : ''}`}>
      <PageHeading
        eyebrow="Your journal / Overview"
        title={library ? 'My Journal' : 'A new day. A new page.'}
      >
        <Link className="button" to="/app/write">
          <Plus size={17} />
          New Entry
        </Link>
      </PageHeading>
      {status === 'loading' && (
        <LoadingState>Loading your private entries…</LoadingState>
      )}
      {status === 'error' && (
        <div role="alert">
          <p>
            Could not refresh your entries. Previously loaded data may be out of
            date.
          </p>
          <button
            className="button secondary"
            onClick={() => {
              setStatus('loading')
              setRefresh((n) => n + 1)
            }}
          >
            Retry loading
          </button>
        </div>
      )}
      {
        <>
          {!!deviceDrafts.length && (
            <section className="panel recent device-drafts">
              <div className="row spread">
                <h2>Saved on this device</h2>
                <span className="badge">Private drafts</span>
              </div>
              {deviceDrafts.map((draft) => (
                <Link
                  to={`/app/write?deviceDraft=${encodeURIComponent(draft.id)}`}
                  className="entry-row"
                  key={draft.id}
                >
                  <div>
                    <span className="tiny muted">
                      Saved {new Date(draft.updated_at).toLocaleString()}
                    </span>
                    <h3>{entryTitle(draft.title, draft.entry_date)}</h3>
                    <p>
                      {draft.body.slice(0, 180) ||
                        'An empty page, ready when you are.'}
                    </p>
                    <span className="visibility">
                      Import this private draft into your account
                    </span>
                  </div>
                </Link>
              ))}
            </section>
          )}
          {!library && (
            <>
              <div className="stats">
                {[
                  [overview?.total ?? '—', 'Total entries'],
                  [overview?.words ?? '—', 'Words written'],
                ].map(([value, label]) => (
                  <article className="panel stat" key={label}>
                    <BookOpen />
                    <div>
                      <strong>{value}</strong>
                      <span>{label}</span>
                    </div>
                  </article>
                ))}
              </div>
              <ActivityHeatmap activity={overview ? activity : []} real />
            </>
          )}
          <section className="panel recent">
            <div className="row spread">
              <h2>Your pages</h2>
              <div
                className="library-view-toggle"
                role="group"
                aria-label="Journal view"
              >
                <button
                  aria-pressed={view === 'list'}
                  onClick={() => {
                    setView('list')
                    try {
                      localStorage.setItem('deardaily.library-view', 'list')
                    } catch {
                      /* Storage unavailable. */
                    }
                  }}
                >
                  List
                </button>
                <button
                  aria-pressed={view === 'gallery'}
                  onClick={() => {
                    setView('gallery')
                    try {
                      localStorage.setItem('deardaily.library-view', 'gallery')
                    } catch {
                      /* Storage unavailable. */
                    }
                  }}
                >
                  Gallery
                </button>
              </div>
            </div>
            <div className="filters journal-filters">
              <label>
                Sort
                <select
                  value={order}
                  onChange={(e) => {
                    setOrder(e.target.value)
                    resetPage()
                  }}
                >
                  <option value="newest">Newest</option>
                  <option value="oldest">Oldest</option>
                  <option value="title">Title</option>
                </select>
              </label>
              <label className="journal-filter-search">
                Search
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    resetPage()
                  }}
                  placeholder="Title, words or tags"
                />
              </label>
              <label>
                Mood
                <select
                  value={mood}
                  onChange={(e) => {
                    setMood(e.target.value)
                    resetPage()
                  }}
                >
                  {['All moods', ...availableMoods.map((mood) => mood[0])].map(
                    (m) => (
                      <option key={m}>{m}</option>
                    ),
                  )}
                </select>
              </label>
              <label>
                Date
                <input
                  type="date"
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value)
                    resetPage()
                  }}
                />
              </label>
            </div>
            {status === 'ready' && !rows.length && (
              <div className="empty-state">
                <h3>
                  {overview?.total ||
                  search ||
                  mood !== 'All moods' ||
                  date ||
                  page > 0
                    ? 'No matching pages.'
                    : 'Your first page is waiting.'}
                </h3>
                <Link to="/app/write">Write an entry</Link>
              </div>
            )}
            <div
              className={
                view === 'gallery' ? 'journal-gallery' : 'journal-list'
              }
            >
              {(status === 'loading' ? [] : rows).map((r) => (
                <div className="pin-card" key={r.id}>
                  <Link to={`/app/write/${r.id}`} className="entry-row">
                    {view === 'gallery' && (
                      <div className="library-cover">
                        {r.writing_document?.page ||
                        (r.cover_preset && r.cover_preset !== 'none') ? (
                          <PageCover
                            size="thumbnail"
                            privateMedia
                            document={r.writing_document}
                            preset={r.cover_preset}
                          />
                        ) : (
                          <span>
                            {entryIcon(r.writing_document, r.page_icon) || '✧'}
                          </span>
                        )}
                      </div>
                    )}
                    <div>
                      <span className="tiny muted">
                        {r.entry_date} · {r.status}
                      </span>
                      <h3>
                        {entryIcon(r.writing_document, r.page_icon) && (
                          <span>
                            {entryIcon(r.writing_document, r.page_icon)}{' '}
                          </span>
                        )}
                        {entryTitle(r.title, r.entry_date)}
                      </h3>
                      <p>{r.body.slice(0, 150)}</p>
                      <span className="visibility">Private source entry</span>
                    </div>
                  </Link>
                  <PinControl
                    id={r.id}
                    label={entryTitle(r.title, r.entry_date)}
                    pinned={!!r.pinned_at}
                    scope="journal"
                    onChange={() => {
                      resetPage()
                      setRefresh((current) => current + 1)
                    }}
                  />
                </div>
              ))}
            </div>
            {(page > 0 || nextCursor) && (
              <nav aria-label="Journal pages" className="row">
                <button
                  className="button secondary"
                  disabled={page === 0 || status === 'loading'}
                  onClick={() => {
                    setStatus('loading')
                    setCursors((current) => current.slice(0, -1))
                  }}
                >
                  Previous
                </button>
                <span>Page {page + 1}</span>
                <button
                  className="button secondary"
                  disabled={!nextCursor || status === 'loading'}
                  onClick={() => {
                    if (!nextCursor) return
                    setStatus('loading')
                    setCursors((current) => [...current, nextCursor])
                  }}
                >
                  Next
                </button>
              </nav>
            )}
          </section>
          <p className="tiny muted">
            Each checkmark is a day you wrote. Drafts do not count.
          </p>
        </>
      }
    </div>
  )
}
