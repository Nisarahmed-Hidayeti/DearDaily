import { PinControl, updatePinnedState } from '../pins/PinControl'
import {
  JournalFilters,
  journalSortKey,
  type JournalSort,
} from './JournalFilters'
import {
  readSortPreference,
  saveSortPreference,
} from '../../lib/sortPreference'
import { entryIcon } from '../rich-editor/emojis'
import { PageCover } from '../rich-editor/PageCover'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { LoadingState } from '../../components/Shared'
import { useAuth } from '../auth/AuthProvider'
import {
  entryTitle,
  readMostRecentlyUpdatedEntry,
  readJournalOverview,
  readJournalPage,
} from '../journal/journalApi'
import type { EntrySummary, JournalCursor } from '../journal/journalApi'
import type { HomeMemory } from './HomeSanctuary'
import { journalStats } from '../journal/journalStats'
import {
  deviceDraftsChangedEvent,
  listDeviceDrafts,
} from '../journal/localDrafts'
import { HomeSanctuary } from './HomeSanctuary'
import {
  EntryQuickActions,
  EntryQuickActionsProvider,
} from './EntryQuickActions'
export default function CloudDashboard({
  library = false,
}: {
  library?: boolean
}) {
  const { client, session } = useAuth()
  const [rows, setRows] = useState<EntrySummary[]>([])
  const [publishedSnapshot, setPublishedSnapshot] = useState<{
    key: string
    ids: Set<string> | null
  } | null>(null)
  const [status, setStatus] = useState('loading')
  const [refresh, setRefresh] = useState(0)
  const [search, setSearch] = useState('')
  const [mood, setMood] = useState('All moods')
  const [date, setDate] = useState('')
  const [deviceDrafts, setDeviceDrafts] = useState(() => listDeviceDrafts())
  const [order, setOrder] = useState(() =>
    readSortPreference(
      journalSortKey,
      ['random', 'newest', 'oldest', 'title'] as const,
      library ? 'newest' : 'random',
    ),
  )
  const [shuffleSeed] = useState(() => crypto.randomUUID())
  const [homeRows, setHomeRows] = useState<HomeMemory[]>([])
  const [cursors, setCursors] = useState<(JournalCursor | null)[]>([null])
  const [nextCursor, setNextCursor] = useState<JournalCursor | null>(null)
  const page = cursors.length - 1
  const after = cursors[page] ?? null
  const [overview, setOverview] = useState<Awaited<
    ReturnType<typeof readJournalOverview>
  > | null>(null)
  const [activityWindow] = useState(() => journalStats([]).activity)
  const scrollRestored = useRef(false)
  useLayoutEffect(() => {
    const locationState = window.history.state?.usr as
      | { restoreJournalScroll?: number }
      | undefined
    if (
      library &&
      status === 'ready' &&
      !scrollRestored.current &&
      typeof locationState?.restoreJournalScroll === 'number'
    ) {
      scrollRestored.current = true
      window.scrollTo(0, locationState.restoreJournalScroll)
    }
  }, [library, status])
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
          order: order === 'random' ? `random:${shuffleSeed}` : order,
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
  }, [client, session, refresh, search, mood, date, order, after, shuffleSeed])
  useEffect(() => {
    if (!library || !client || status !== 'ready') return
    const key = rows.map((row) => row.id).join('|')
    if (!rows.length) {
      let active = true
      queueMicrotask(() => {
        if (active) setPublishedSnapshot({ key, ids: new Set() })
      })
      return () => {
        active = false
      }
    }
    let active = true
    void client
      .from('public_stories')
      .select('id')
      .in('id', rows.map((row) => row.id))
      .then(({ data, error }) => {
        if (!active) return
        setPublishedSnapshot({
          key,
          ids: error
            ? null
            : new Set((data ?? []).map((row) => row.id as string)),
        })
      })
    return () => {
      active = false
    }
  }, [client, library, rows, status])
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
    if (!client || !session || library) return
    let active = true
    void readMostRecentlyUpdatedEntry(client, session.user.id)
      .then((entry) => {
        if (active) setHomeRows(entry ? [entry] : [])
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [client, session, library, refresh])
  useEffect(() => {
    const refreshLocal = () => setDeviceDrafts(listDeviceDrafts())
    window.addEventListener('focus', refreshLocal)
    window.addEventListener(deviceDraftsChangedEvent, refreshLocal)
    return () => {
      window.removeEventListener('focus', refreshLocal)
      window.removeEventListener(deviceDraftsChangedEvent, refreshLocal)
    }
  }, [])
  function resetPage() {
    setCursors([null])
    setNextCursor(null)
    setStatus('loading')
  }
  const filters = (
    <JournalFilters
      pageHeading={
        library
          ? { eyebrow: 'Your journal / Library', title: 'My Journal' }
          : undefined
      }
      action={
        library ? (
          <Link
            className="button journal-new-entry"
            to="/app/write"
            aria-label="New entry"
          >
            <Plus size={17} aria-hidden="true" />
            <span>New Entry</span>
          </Link>
        ) : undefined
      }
      search={search}
      onSearch={(value) => {
        setSearch(value)
        resetPage()
      }}
      order={order}
      mood={mood}
      date={date}
      onApply={(nextOrder: JournalSort, nextMood, nextDate) => {
        saveSortPreference(journalSortKey, nextOrder)
        if (nextOrder === order && nextMood === mood && nextDate === date)
          return
        setOrder(nextOrder)
        setMood(nextMood)
        setDate(nextDate)
        resetPage()
      }}
    />
  )
  return (
    <div className={`page dashboard ${library ? 'journal-library' : ''}`}>
      {library && filters}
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
                <h2>Journal entries on this device</h2>
                <span className="badge">Device only</span>
              </div>
              <EntryQuickActionsProvider>
                <div className="journal-gallery">
                  {deviceDrafts.map((draft) => (
                    <article
                      className="journal-device-draft-row"
                      key={draft.id}
                    >
                      <Link
                        to={`/app/write?deviceDraft=${encodeURIComponent(draft.id)}`}
                        className="entry-row"
                      >
                        <div>
                          <span className="tiny muted">
                            {new Date(draft.updated_at).toLocaleString()}
                          </span>
                          <h3 className="journal-card-title-spacer">
                            {entryTitle(draft.title, draft.entry_date)}
                          </h3>
                          <p>
                            {draft.body.slice(0, 180) ||
                              'An empty page, ready when you are.'}
                          </p>
                          <span className="visibility">
                            Open and sync this page to your account
                          </span>
                        </div>
                      </Link>
                      {library && (
                        <div className="journal-device-row-actions">
                          <EntryQuickActions
                            id={draft.id}
                            draft={draft}
                            storage="device"
                            pinned={!!draft.pinnedAt}
                            onChanged={() =>
                              setDeviceDrafts(listDeviceDrafts())
                            }
                          />
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </EntryQuickActionsProvider>
            </section>
          )}
          {!library && (
            <HomeSanctuary
              memories={homeRows}
              total={overview?.total}
              words={overview?.words}
              activeDates={overview ? Object.keys(overview.activity) : []}
            />
          )}
          <section
            className={
              library ? 'recent journal-library-results' : 'panel recent'
            }
          >
            {!library && filters}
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
            <EntryQuickActionsProvider>
              <div className="journal-gallery">
                {(status === 'loading' ? [] : rows).map((r) => (
                  <article className="pin-card" key={r.id}>
                    <Link to={`/app/write/${r.id}`} className="entry-row">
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
                      <div>
                        <span className="tiny muted">{r.entry_date}</span>
                        <h3 className="journal-card-title-spacer">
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
                    {library && (
                      <div className="journal-card-actions">
                        <EntryQuickActions
                          id={r.id}
                          draft={r}
                          storage="cloud"
                          pinned={!!r.pinned_at}
                          published={
                            publishedSnapshot?.key !==
                              rows.map((row) => row.id).join('|') ||
                            publishedSnapshot.ids === null
                              ? null
                              : publishedSnapshot.ids.has(r.id)
                          }
                          onPin={async (next) => {
                            if (!client) return false
                            const changed = await updatePinnedState(
                              client,
                              r.id,
                              next,
                              'journal',
                            )
                            if (changed)
                              setRows((current) =>
                                current.map((row) =>
                                  row.id === r.id
                                    ? {
                                        ...row,
                                        pinned_at: next
                                          ? new Date().toISOString()
                                          : null,
                                      }
                                    : row,
                                ),
                              )
                            return changed
                          }}
                        />
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </EntryQuickActionsProvider>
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
            Each checkmark marks a day with saved words.
          </p>
        </>
      }
    </div>
  )
}
