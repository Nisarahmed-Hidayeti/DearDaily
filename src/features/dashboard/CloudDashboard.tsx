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
import { createUuid } from '../../lib/uuid'
import { formatLocalDate, parseLocalDate } from '../../lib/dates'
import { entryIcon } from '../rich-editor/emojis'
import { PageCover } from '../rich-editor/PageCover'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { WorkspaceLoading } from '../../components/Shared'
import { useAuth } from '../auth/AuthProvider'
import {
  entryTitle,
  journalEntriesChangedEvent,
  readJournalPage,
  readRecentHomeEntries,
  readHomeMemoryCandidates,
  readHomePublishedStories,
  loadEntry,
  saveEntry,
  draftOf,
  localDay,
} from '../journal/journalApi'
import type { EntrySummary, JournalCursor } from '../journal/journalApi'
import type { HomeMemory } from './homeMemories'
import type { HomePublishedStory } from './HomeSanctuary'
import type { PhotoCoverId } from '../rich-editor/covers'
import { useCloudWritingDays } from './useCloudWritingDays'
import { HomeSanctuary } from './HomeSanctuary'
import CommentsNotifications from '../community/CommentsNotifications'
import {
  EntryQuickActions,
  EntryQuickActionsProvider,
} from './EntryQuickActions'
import { PrivateEntryBadge } from './PrivateEntryBadge'
export default function CloudDashboard({
  library = false,
}: {
  library?: boolean
}) {
  const { client, session } = useAuth()
  const location = useLocation()
  const userId = session?.user.id
  const [rows, setRows] = useState<EntrySummary[]>([])
  const [publishedSnapshot, setPublishedSnapshot] = useState<{
    key: string
    ids: Set<string> | null
  } | null>(null)
  const [status, setStatus] = useState('loading')
  const [refresh, setRefresh] = useState(0)
  const [search, setSearch] = useState('')
  const [mood, setMood] = useState('All moods')
  const [date, setDate] = useState(() => {
    const requested = new URLSearchParams(location.search).get('date')
    return requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : ''
  })
  const [order, setOrder] = useState(() =>
    readSortPreference(
      journalSortKey,
      ['random', 'newest', 'oldest', 'title'] as const,
      library ? 'newest' : 'random',
    ),
  )
  const [shuffleSeed] = useState(createUuid)
  const [homeData, setHomeData] = useState<{
    userId: string
    recent: HomeMemory[]
    memories: HomeMemory[]
    published: HomePublishedStory[]
  } | null>(null)
  const homeRows = homeData && homeData.userId === userId ? homeData.recent : []
  const homeMemories =
    homeData && homeData.userId === userId ? homeData.memories : []
  const publishedStories =
    homeData && homeData.userId === userId ? homeData.published : []
  const [cursors, setCursors] = useState<(JournalCursor | null)[]>([null])
  const [nextCursor, setNextCursor] = useState<JournalCursor | null>(null)
  const page = cursors.length - 1
  const after = cursors[page] ?? null
  const currentPageKey = rows.map((row) => row.id).join('|')
  const currentPublishedSnapshot =
    publishedSnapshot?.key === currentPageKey ? publishedSnapshot : null
  const publishedIds = currentPublishedSnapshot?.ids ?? null
  const publicationCheckFailed =
    currentPublishedSnapshot !== null && currentPublishedSnapshot.ids === null
  const [weekOffset, setWeekOffset] = useState(0)
  useEffect(() => {
    const refreshEntries = () => setRefresh((current) => current + 1)
    window.addEventListener(journalEntriesChangedEvent, refreshEntries)
    return () =>
      window.removeEventListener(journalEntriesChangedEvent, refreshEntries)
  }, [])
  const { activeDates, streak, calendarState } = useCloudWritingDays(
    client,
    userId ?? null,
    weekOffset,
    !library && Boolean(client && userId),
    refresh,
  )
  const scrollRestored = useRef(false)
  useLayoutEffect(() => {
    const locationState = window.history.state?.usr as
      { restoreJournalScroll?: number } | undefined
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
    if (!library || !client || !userId) return
    let active = true
    let loading = false
    const controller = new AbortController()
    const load = async () => {
      if (loading || !active) return
      loading = true
      try {
        const result = await readJournalPage(client, {
          search,
          mood: mood === 'All moods' ? null : mood,
          date: date || null,
          order: order === 'random' ? `random:${shuffleSeed}` : order,
          after,
          signal: controller.signal,
        })
        if (active) {
          setRows(result.rows)
          setNextCursor(result.next)
          setStatus('ready')
        }
      } catch {
        if (active) setStatus('error')
      } finally {
        loading = false
      }
    }
    const delay = window.setTimeout(load, search ? 250 : 0)
    const onFocus = () => {
      if (document.visibilityState !== 'hidden') {
        window.clearTimeout(delay)
        void load()
      }
    }
    window.addEventListener('focus', onFocus)
    return () => {
      active = false
      controller.abort()
      window.clearTimeout(delay)
      window.removeEventListener('focus', onFocus)
    }
  }, [
    client,
    userId,
    library,
    refresh,
    search,
    mood,
    date,
    order,
    after,
    shuffleSeed,
  ])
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
      .in(
        'id',
        rows.map((row) => row.id),
      )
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
    if (!client || !userId || library) return
    let active = true
    let sequence = 0
    const load = () => {
      const request = ++sequence
      const update = (data: Partial<NonNullable<typeof homeData>>) => {
        if (!active || request !== sequence) return
        setHomeData((previous) => ({
          ...(previous?.userId === userId
            ? previous
            : { userId, recent: [], memories: [], published: [] }),
          ...data,
        }))
      }
      const map = (
        row: Awaited<ReturnType<typeof readRecentHomeEntries>>[number],
      ): HomeMemory => ({
        id: row.id,
        title: row.title,
        entry_date: row.entry_date,
        updated_at: row.updated_at,
        cover: row.cover,
        cover_preset: row.cover_preset,
        page_icon: row.icon,
      })
      // A slow or unavailable section must not block the other Home reads.
      void readRecentHomeEntries(client, userId)
        .then((rows) => update({ recent: rows.map(map) }))
        .catch(() => update({ recent: [] }))
      void readHomeMemoryCandidates(client, localDay(), shuffleSeed)
        .then((rows) => update({ memories: rows.map(map) }))
        .catch(() => update({ memories: [] }))
      void readHomePublishedStories(client, userId)
        .then((rows) =>
          update({
            published: rows.map((row) => ({
              ...map(row),
              published_at: row.published_at,
            })),
          }),
        )
        .catch(() => update({ published: [] }))
    }
    load()
    window.addEventListener('focus', load)
    return () => {
      active = false
      window.removeEventListener('focus', load)
    }
  }, [client, userId, library, refresh, shuffleSeed])

  const useSuggestedArtwork = useCallback(
    async (entry: HomeMemory, coverId: string) => {
      if (!client || !userId) return null
      const before = await loadEntry(client, userId, entry.id)
      if (before.updated_at !== entry.updated_at)
        throw new Error('Entry changed')
      const oldDraft = draftOf(before)
      const document = before.writing_document ?? {
        version: 1 as const,
        content: { type: 'doc' as const },
      }
      const nextDraft = {
        ...oldDraft,
        writing_document: {
          ...document,
          page: { cover: coverId as PhotoCoverId, position: 50 },
        },
        cover_preset: null,
      }
      const saved = await saveEntry(
        client,
        userId,
        entry.id,
        nextDraft,
        before.version,
      )
      return async () => {
        try {
          const current = await loadEntry(client, userId, entry.id)
          if (current.version !== saved.version) return false
          await saveEntry(client, userId, entry.id, oldDraft, current.version)
          return true
        } catch {
          return false
        }
      }
    },
    [client, userId],
  )
  function resetPage() {
    setCursors([null])
    setNextCursor(null)
    setStatus('loading')
  }
  const filters = (
    <JournalFilters
      pageHeading={
        library
          ? { title: 'My Journal' }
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
      {library && status === 'loading' && (
        <WorkspaceLoading view="journal" embedded>
          Loading your private pages…
        </WorkspaceLoading>
      )}
      {library && status === 'error' && (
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
          {!library && (
            homeData?.userId === userId ? (
              <HomeSanctuary
                memories={homeMemories}
                recentEntries={homeRows}
                publishedStories={publishedStories}
                workspaceKey={userId ?? 'guest'}
                onUseArtwork={useSuggestedArtwork}
                activeDates={activeDates}
                streak={streak}
                onWeekChange={setWeekOffset}
                calendarState={calendarState}
                onSaveThought={async (id, draft) => {
                  if (!client || !userId) throw new Error('Sign in required')
                  await saveEntry(client, userId, id, draft, null)
                  setRefresh((n) => n + 1)
                }}
                activity={<CommentsNotifications />}
              />
            ) : (
              <WorkspaceLoading view="home" embedded>
                Gathering your saved pages…
              </WorkspaceLoading>
            )
          )}
          {library && (
            <section className="recent journal-library-results">
              {status === 'ready' && !rows.length && (
                <div className="empty-state">
                  <h3>
                    {search ||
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
                    <article className="pin-card journal-story-card" key={r.id}>
                      <Link
                        to={`/app/write/${r.id}`}
                        className="journal-story-cover"
                        aria-label={`Open ${entryTitle(r.title, r.entry_date)}`}
                      >
                        <div className="library-cover" aria-hidden="true">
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
                              {entryIcon(r.writing_document, r.page_icon) ||
                                '✧'}
                            </span>
                          )}
                        </div>
                        {publishedIds !== null && !publishedIds.has(r.id) && (
                          <PrivateEntryBadge />
                        )}
                      </Link>
                      <div className="journal-card-actions journal-story-actions">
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
                        <EntryQuickActions
                          id={r.id}
                          draft={r}
                          storage="cloud"
                          pinned={!!r.pinned_at}
                          published={publishedIds?.has(r.id) ?? null}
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
                      <div className="journal-story-content">
                        <div className="journal-story-meta">
                          <time dateTime={r.entry_date}>
                            {formatLocalDate(parseLocalDate(r.entry_date))}
                          </time>
                          {(publishedIds === null ||
                            publishedIds.has(r.id)) && (
                            <span>
                              {publishedIds === null
                                ? publicationCheckFailed
                                  ? 'Visibility unavailable'
                                  : 'Checking visibility…'
                                : 'Published'}
                            </span>
                          )}
                        </div>
                        <Link
                          to={`/app/write/${r.id}`}
                          className="journal-story-title"
                        >
                          <h3>
                            {entryIcon(r.writing_document, r.page_icon) && (
                              <span>
                                {entryIcon(
                                  r.writing_document,
                                  r.page_icon,
                                )}{' '}
                              </span>
                            )}
                            {entryTitle(r.title, r.entry_date)}
                          </h3>
                        </Link>
                        <p className="journal-story-excerpt">
                          {r.body.slice(0, 190)}
                        </p>
                      </div>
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
          )}
        </>
      }
    </div>
  )
}
