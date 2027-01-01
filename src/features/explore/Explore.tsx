import {
  readSortPreference,
  saveSortPreference,
} from '../../lib/sortPreference'
import { usePublicMetadata } from '../../app/usePublicMetadata'
import { navigateToNotFound } from '../../app/navigateToNotFound'
import { VoiceNotes } from '../audio/VoiceNotes'
import { voiceNotesEnabled } from '../audio/audio'
import { entryIcon } from '../rich-editor/emojis'
import { PublicAuthor } from '../community/PublicAuthor'
import { PageCover } from '../rich-editor/PageCover'
import { WritingMusic } from '../music/WritingMusic'
import { persistentMusicEnabled } from '../music/music'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { ArrowRight, Search, X, SlidersHorizontal } from 'lucide-react'
import { LoadingState, Logo } from '../../components/Shared'
import { RichRead } from '../rich-editor/RichRead'
import { useAuth } from '../auth/AuthProvider'
import { journalEnabled, readStories } from '../journal/journalApi'
import { allJournalCategories } from '../journal/entryMetadata'
import type { PublicStory } from '../journal/journalApi'
import DemoExplore from './DemoExplore'
import {
  communityEnabled,
  discoveryCandidates,
  listOwnStoryIds,
  readingTime,
  searchPublicProfiles,
  storiesByIds,
  storyPage,
} from '../community/communityApi'
import { StoryCard } from '../community/StoryCard'
import { FollowButton, StoryLike } from '../community/ReaderActions'
import ReportStory from '../community/ReportStory'
import CommentsPanel from '../community/CommentsPanel'
import type {
  CommunityStory,
  StoryDiscoveryCandidate,
} from '../community/communityApi'
import type { PublicProfile } from '../community/communityApi'
import {
  discoveryCandidateLimit,
  discoveryPageSize,
  discoverySnapshotKey,
  newDiscoverySeed,
  rankDiscoveryStories,
  rankDiscoveryBatch,
  rankMoreByAuthor,
  rankSearchStories,
  readDiscoverySnapshot,
  readViewedStoryIds,
  rememberViewedStory,
  writeDiscoverySnapshot,
} from './discovery'
import type { DiscoverySnapshot } from './discovery'
import type { StoryCursor } from '../community/communityApi'
import { publicStoryCollection } from '../community/communityApi'
import { ExploreFilters } from './ExploreFilters'
import './following.css'
import {
  activeFilterLabels,
  emptyExploreFilters,
  filterPublicStories,
} from './filters'
import type { ExploreFilters as ExploreFilterState } from './filters'
export { StoryDetail } from './DemoExplore'
// Appending a batch preserves existing story objects. Keep the expensive
// excerpt and cover work local to incoming cards, including during searches.
const FeedCard = memo(StoryCard)

export default function Explore() {
  usePublicMetadata({
    title: 'Explore stories | DearDaily',
    description: 'Discover stories DearDaily writers have chosen to publish.',
    path: '/explore',
  })
  return journalEnabled ? <PublicStories /> : <DemoExplore />
}
function PublicStories() {
  const { client, session } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const following = searchParams.get('feed') === 'following'
  const permanent = Boolean(session && !session.user.is_anonymous)
  const [visitId] = useState(newDiscoverySeed)
  const [rows, setRows] = useState<PublicStory[]>([])
  const [people, setPeople] = useState<{
    query: string
    profiles: PublicProfile[]
  }>()
  const [status, setStatus] = useState('loading')
  const [retry, setRetry] = useState(0)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [sort, setSort] = useState(() =>
    readSortPreference('deardaily.explore-sort', ['latest', 'oldest'] as const),
  )
  const [page, setPage] = useState(0)
  const [more, setMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadMoreError, setLoadMoreError] = useState(false)
  const [focused, setFocused] = useState(false)
  const [recent, setRecent] = useState(readRecentSearches)
  const [filters, setFilters] =
    useState<ExploreFilterState>(emptyExploreFilters)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [filterAnchor, setFilterAnchor] = useState<HTMLElement | null>(null)
  const filterHistoryMarker = useRef<string | null>(null)
  const [filterPosition, setFilterPosition] = useState<{
    top: number
    right: number
  }>()
  const cursors = useRef(new Map<string, Map<number, StoryCursor>>())
  const discoverySnapshots = useRef(new Map<string, DiscoverySnapshot>())
  const pageCache = useRef(
    new Map<string, { rows: CommunityStory[]; more: boolean }>(),
  )
  const loadMoreSentinel = useRef<HTMLDivElement>(null)
  const loadingMoreRef = useRef(false)
  function resetFeedPagination() {
    loadingMoreRef.current = false
    setLoadingMore(false)
    setLoadMoreError(false)
  }
  const query = search.trim()
  const activeFilters = activeFilterLabels(filters)
  const hasFilters = activeFilters.length > 0
  const matches = people?.query === query ? people.profiles : []
  const userId = session?.user.id ?? null
  const snapshotKey = `${discoverySnapshotKey(userId, category, query)}.${visitId}`
  const viewKey = `${snapshotKey}.${sort}.${following ? 'following' : 'all'}`
  function chooseFeed(nextFollowing: boolean) {
    const next = new URLSearchParams(searchParams)
    if (nextFollowing) next.set('feed', 'following')
    else next.delete('feed')
    setSearchParams(next)
    if (nextFollowing) setFilters(emptyExploreFilters)
    resetFeedPagination()
    setRows([])
    setPage(0)
    setStatus('loading')
  }
  function changeSearch(value: string) {
    if (value.trim() !== query) setPeople(undefined)
    resetFeedPagination()
    setRows([])
    setPage(0)
    setSearch(value)
    if (value !== search || page !== 0) setStatus('loading')
  }
  useEffect(() => {
    if (!client || !communityEnabled || !query) return
    let active = true
    const timer = window.setTimeout(() => {
      void searchPublicProfiles(client, query).then(
        (profiles) => {
          if (active) setPeople({ query, profiles })
        },
        () => {
          if (active) setPeople(undefined)
        },
      )
    }, 250)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [client, query, retry])
  useEffect(() => {
    let active = true
    if (!client) return
    const timer = window.setTimeout(() => {
      const load = async () => {
        if (communityEnabled) {
          const applyPage = (nextRows: CommunityStory[], nextMore: boolean) => {
            if (!active) return
            setRows((current) => {
              if (page === 0) return nextRows
              const existingIds = new Set(current.map(({ id }) => id))
              return [
                ...current,
                ...nextRows.filter(({ id }) => !existingIds.has(id)),
              ]
            })
            setMore(nextMore)
            setStatus('ready')
            setLoadingMore(false)
            setLoadMoreError(false)
            loadingMoreRef.current = false
          }
          const filterKey = hasFilters ? JSON.stringify(filters) : ''
          const cacheKey = `${viewKey}.${filterKey}.${page}`
          if (following) {
            if (!permanent) {
              if (!active) return
              setRows([])
              setMore(false)
              setStatus('ready')
              return
            }
            const cursor = cursors.current.get(viewKey)?.get(page)
            const result = await storyPage(client, {
              search: query,
              category,
              following: true,
              after: cursor,
            })
            if (!active) return
            if (result.stories.length) {
              const last = result.stories[result.stories.length - 1]
              const cursorPages = cursors.current.get(viewKey) ?? new Map()
              cursorPages.set(page + 1, {
                id: last.id,
                published_at: last.published_at,
              })
              cursors.current.set(viewKey, cursorPages)
            }
            applyPage(result.stories, result.more)
            return
          }
          const cached = pageCache.current.get(cacheKey)
          if (cached) {
            applyPage(cached.rows, cached.more)
            return
          }

          if (hasFilters) {
            const all = await publicStoryCollection(client, {
              category,
              search: query,
            })
            const viewed = readViewedStoryIds(userId)
            let filtered = filterPublicStories(all, filters, viewed)
            if (sort === 'random') {
              let ownIds: string[] = []
              if (userId) {
                try {
                  ownIds = await listOwnStoryIds(client, userId)
                } catch {
                  /* Keep public discovery available. */
                }
              }
              filtered = rankDiscoveryStories(filtered, {
                seed: `${visitId}:${filterKey}`,
                viewedIds: viewed,
                ownIds,
              })
            } else {
              filtered.sort((left, right) => {
                const order =
                  left.published_at.localeCompare(right.published_at) ||
                  left.id.localeCompare(right.id)
                return sort === 'oldest' ? order : -order
              })
            }
            const pageMetadata = filtered.slice(
              page * discoveryPageSize,
              (page + 1) * discoveryPageSize,
            )
            const pageRows = await storiesByIds(
              client,
              pageMetadata.map(({ id }) => id),
            )
            const pageMore = filtered.length > (page + 1) * discoveryPageSize
            pageCache.current.set(cacheKey, { rows: pageRows, more: pageMore })
            applyPage(pageRows, pageMore)
            return
          }

          if (sort === 'random') {
            const key = `${snapshotKey}.random`
            let snapshot =
              discoverySnapshots.current.get(key) ?? readDiscoverySnapshot(key)
            let ownIds: string[] = []
            let ownIdsLoaded = false
            if (!snapshot) {
              const batch = await discoveryCandidates(client, {
                category,
                search: query,
                batch: 0,
              })
              if (userId && !query) {
                try {
                  ownIds = await listOwnStoryIds(client, userId)
                } catch {
                  // Public discovery still works when the ownership lookup is unavailable.
                }
                ownIdsLoaded = true
              }
              const ordered = query
                ? rankSearchStories(batch.candidates, query)
                : null
              const groups = !query
                ? rankDiscoveryBatch(batch.candidates, {
                    seed: newDiscoverySeed(),
                    viewedIds: readViewedStoryIds(userId),
                    ownIds,
                  })
                : null
              const initialIds = query
                ? (ordered ?? []).map((story) => story.id)
                : (groups?.unseen.map((story) => story.id) ?? [])
              const deferredSeenIds =
                groups?.seen.map((story) => story.id) ?? []
              const deferredOwnIds = groups?.own.map((story) => story.id) ?? []
              const initialSnapshot = {
                ids: [
                  ...initialIds,
                  ...(batch.hasMore
                    ? []
                    : [...deferredSeenIds, ...deferredOwnIds]),
                ],
                createdAt: Date.now(),
                hasMore: batch.hasMore,
                nextBatch: 1,
                deferredSeenIds: batch.hasMore ? deferredSeenIds : [],
                deferredOwnIds: batch.hasMore ? deferredOwnIds : [],
              }
              writeDiscoverySnapshot(
                key,
                initialSnapshot.ids,
                initialSnapshot.hasMore,
                initialSnapshot.nextBatch,
                initialSnapshot.deferredSeenIds,
                initialSnapshot.deferredOwnIds,
              )
              snapshot = readDiscoverySnapshot(key)
              if (!snapshot) snapshot = initialSnapshot
              discoverySnapshots.current.set(key, snapshot)
            }
            const needed = (page + 1) * discoveryPageSize
            while (snapshot.ids.length < needed && snapshot.hasMore) {
              if (userId && !query && !ownIdsLoaded) {
                try {
                  ownIds = await listOwnStoryIds(client, userId)
                } catch {
                  // Public discovery still works when the ownership lookup is unavailable.
                }
                ownIdsLoaded = true
              }
              const batch = await discoveryCandidates(client, {
                category,
                search: query,
                batch: snapshot.nextBatch,
              })
              const alreadyRanked = new Set<string>([
                ...snapshot.ids,
                ...snapshot.deferredSeenIds,
                ...snapshot.deferredOwnIds,
              ])
              const fresh: StoryDiscoveryCandidate[] = batch.candidates.filter(
                (candidate) => !alreadyRanked.has(candidate.id),
              )
              const groups = query
                ? null
                : rankDiscoveryBatch(fresh, {
                    seed: `${visitId}:${snapshot.nextBatch}`,
                    viewedIds: readViewedStoryIds(userId),
                    ownIds,
                  })
              const nextRanked: StoryDiscoveryCandidate[] = query
                ? rankSearchStories(fresh, query)
                : (groups?.unseen ?? [])
              const deferredSeenIds: string[] = [
                ...snapshot.deferredSeenIds,
                ...(groups?.seen.map((candidate) => candidate.id) ?? []),
              ]
              const deferredOwnIds: string[] = [
                ...snapshot.deferredOwnIds,
                ...(groups?.own.map((candidate) => candidate.id) ?? []),
              ]
              const isLastBatch = !batch.hasMore
              snapshot = {
                ids: [
                  ...snapshot.ids,
                  ...nextRanked.map((candidate) => candidate.id),
                  ...(isLastBatch
                    ? [...deferredSeenIds, ...deferredOwnIds]
                    : []),
                ].slice(0, discoveryCandidateLimit),
                createdAt: snapshot.createdAt,
                hasMore: batch.hasMore,
                nextBatch: snapshot.nextBatch + 1,
                deferredSeenIds: isLastBatch ? [] : deferredSeenIds,
                deferredOwnIds: isLastBatch ? [] : deferredOwnIds,
              }
              discoverySnapshots.current.set(key, snapshot)
              writeDiscoverySnapshot(
                key,
                snapshot.ids,
                snapshot.hasMore,
                snapshot.nextBatch,
                snapshot.deferredSeenIds,
                snapshot.deferredOwnIds,
              )
              if (!fresh.length && !batch.hasMore) break
            }
            const ids = snapshot.ids
            const pageIds = ids.slice(
              page * discoveryPageSize,
              (page + 1) * discoveryPageSize,
            )
            const pageRows = await storiesByIds(client, pageIds)
            const pageMore =
              ids.length > (page + 1) * discoveryPageSize || snapshot.hasMore
            pageCache.current.set(cacheKey, { rows: pageRows, more: pageMore })
            applyPage(pageRows, pageMore)
            return
          }

          const cursor = cursors.current.get(viewKey)?.get(page)
          const result = await storyPage(client, {
            search: query,
            category,
            oldest: following ? false : sort === 'oldest',
            after: cursor,
          })
          if (result.stories.length) {
            const last = result.stories[result.stories.length - 1]
            const cursorPages = cursors.current.get(viewKey) ?? new Map()
            cursorPages.set(page + 1, {
              id: last.id,
              published_at: last.published_at,
            })
            cursors.current.set(viewKey, cursorPages)
          }
          pageCache.current.set(cacheKey, {
            rows: result.stories,
            more: result.more,
          })
          applyPage(result.stories, result.more)
          return
        }
        const stories = await readStories(client)
        const filtered = stories.filter((story) =>
          story.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
        )
        if (active) {
          setRows(filtered)
          setMore(false)
          setStatus('ready')
        }
      }
      void load().catch(() => {
        if (!active) return
        loadingMoreRef.current = false
        setLoadingMore(false)
        if (page > 0) {
          setLoadMoreError(true)
          return
        }
        setRows([])
        setStatus('error')
      })
    }, 250)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [
    client,
    retry,
    query,
    category,
    sort,
    page,
    viewKey,
    snapshotKey,
    userId,
    visitId,
    filters,
    hasFilters,
    following,
    permanent,
  ])
  useEffect(() => {
    if (!following) return
    const refreshFollowing = () => {
      if (document.visibilityState === 'hidden') return
      resetFeedPagination()
      setRows([])
      setPage(0)
      setStatus('loading')
    }
    const onReaderAction = (event: Event) => {
      const detail = (event as CustomEvent<{ kind?: unknown }>).detail
      if (detail?.kind === 'follow') refreshFollowing()
    }
    window.addEventListener('focus', refreshFollowing)
    window.addEventListener('deardaily:reader-action', onReaderAction)
    document.addEventListener('visibilitychange', refreshFollowing)
    return () => {
      window.removeEventListener('focus', refreshFollowing)
      window.removeEventListener('deardaily:reader-action', onReaderAction)
      document.removeEventListener('visibilitychange', refreshFollowing)
    }
  }, [following])
  const loadNextPage = useCallback(() => {
    if (
      !communityEnabled ||
      status !== 'ready' ||
      !more ||
      loadingMoreRef.current ||
      loadMoreError
    )
      return
    loadingMoreRef.current = true
    setLoadingMore(true)
    setLoadMoreError(false)
    setPage((current) => current + 1)
  }, [loadMoreError, more, status])
  useEffect(() => {
    if (
      !communityEnabled ||
      status !== 'ready' ||
      !more ||
      loadingMore ||
      loadMoreError
    )
      return
    const sentinel = loadMoreSentinel.current
    if (!sentinel || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadNextPage()
      },
      { rootMargin: '640px 0px' },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [loadMoreError, more, status, loadingMore, loadNextPage])
  const closeFilters = useCallback(() => {
    const marker = filterHistoryMarker.current
    filterHistoryMarker.current = null
    if (marker && window.history.state?.exploreFilters === marker)
      window.history.back()
    setFiltersOpen(false)
  }, [])
  function openFilters(anchor: HTMLButtonElement) {
    const marker = `explore-filters-${Date.now()}-${Math.random().toString(36).slice(2)}`
    filterHistoryMarker.current = marker
    window.history.pushState(
      { ...(window.history.state ?? {}), exploreFilters: marker },
      '',
    )
    const rect = anchor.getBoundingClientRect()
    setFilterAnchor(anchor)
    setFilterPosition({
      top: Math.max(12, Math.min(rect.bottom + 8, window.innerHeight - 560)),
      right: Math.max(12, window.innerWidth - rect.right),
    })
    setFiltersOpen(true)
  }
  function renderFilterTrigger(className: string) {
    if (following) return null
    return (
      <button
        type="button"
        className={`explore-filter-trigger ${className}`}
        aria-label="Filters and sorting"
        aria-haspopup="dialog"
        aria-expanded={filtersOpen}
        onClick={(event) => openFilters(event.currentTarget)}
      >
        <SlidersHorizontal size={16} aria-hidden="true" />
        {(hasFilters || sort !== 'random') && (
          <span
            className="explore-filter-indicator"
            aria-label="Explore options active"
          />
        )}
      </button>
    )
  }
  function removeFilter(label: string) {
    resetFeedPagination()
    setFilters((current) => {
      if (label === 'Only unseen stories') return { ...current, unseen: false }
      if (current.moods.includes(label as ExploreFilterState['moods'][number]))
        return {
          ...current,
          moods: current.moods.filter((mood) => mood !== label),
        }
      if (
        label === 'Past 7 days' ||
        label === 'Past 30 days' ||
        label === 'This year' ||
        label === `${current.from} – ${current.through}`
      )
        return { ...current, date: 'any', from: '', through: '' }
      const type =
        label === 'With voice notes'
          ? 'voice'
          : label === 'With photos'
            ? 'photo'
            : label === 'Text only'
              ? 'text'
              : null
      return type
        ? { ...current, types: current.types.filter((item) => item !== type) }
        : current
    })
    setRows([])
    setPage(0)
    setStatus('loading')
  }
  if (!client)
    return (
      <div className="page">
        <p role="status">Public stories are temporarily unavailable.</p>
      </div>
    )
  return (
    <div className="page explore">
      <header className="explore-intro">
        <div className="explore-heading-row">
          <h1>Explore</h1>
          <div className="explore-mobile-brand">
            <Logo />
          </div>
          <div className="explore-filter-row explore-filter-row-heading">
            {renderFilterTrigger('explore-filter-trigger-desktop')}
          </div>
        </div>
        <div className="explore-search-toolbar">
          <form
            className="explore-search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault()
              const value = search.trim()
              if (!value) return
              const next = [
                value,
                ...recent.filter((item) => item !== value),
              ].slice(0, 5)
              setRecent(next)
              writeRecentSearches(next)
              setFocused(false)
            }}
          >
            <Search size={20} aria-hidden="true" />
            <label className="sr-only" htmlFor="explore-search-input">
              Search public stories, topics, and people
            </label>
            <input
              id="explore-search-input"
              type="search"
              maxLength={80}
              placeholder="Stories, topics, people"
              value={search}
              onFocus={() => setFocused(true)}
              onBlur={() => window.setTimeout(() => setFocused(false), 120)}
              onChange={(event) => changeSearch(event.target.value)}
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => changeSearch('')}
              >
                <X size={17} />
              </button>
            )}
            {focused && !search && recent.length > 0 && (
              <div className="explore-recent" aria-label="Recent searches">
                <span>Recent searches</span>
                {recent.map((item) => (
                  <button
                    type="button"
                    key={item}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => changeSearch(item)}
                  >
                    <Search size={13} /> {item}
                  </button>
                ))}
              </div>
            )}
          </form>
          {renderFilterTrigger('explore-filter-trigger-mobile')}
        </div>
      </header>
      <nav className="explore-feed-tabs" aria-label="Story feeds">
        <button
          type="button"
          aria-current={!following ? 'page' : undefined}
          className={!following ? 'is-active' : ''}
          onClick={() => chooseFeed(false)}
        >
          Explore
        </button>
        <button
          type="button"
          aria-current={following ? 'page' : undefined}
          className={following ? 'is-active' : ''}
          onClick={() => chooseFeed(true)}
        >
          Following
        </button>
      </nav>
      {filtersOpen && (
        <ExploreFilters
          initial={filters}
          initialSort={sort}
          anchor={filterAnchor}
          position={filterPosition}
          onClose={closeFilters}
          onApply={(next, nextSort) => {
            saveSortPreference('deardaily.explore-sort', nextSort)
            if (next === filters && nextSort === sort) return
            resetFeedPagination()
            setFilters(next)
            setSort(nextSort)
            setRows([])
            setPage(0)
            setStatus('loading')
          }}
        />
      )}
      {hasFilters && (
        <div className="explore-active-filters" aria-label="Applied filters">
          {activeFilters.map((label) => (
            <button
              type="button"
              key={label}
              aria-label={`Remove ${label} filter`}
              onClick={() => removeFilter(label)}
            >
              {label}
              <X size={13} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
      {status === 'error' && (
        <div role="alert">
          Could not load public stories.
          <button
            className="button secondary"
            onClick={() => {
              setStatus('loading')
              setRetry((n) => n + 1)
            }}
          >
            Retry
          </button>
        </div>
      )}
      <form
        className="explore-controls"
        aria-label="Explore topics"
        onSubmit={(e) => e.preventDefault()}
      >
        <div className="explore-topics" role="group" aria-label="Story topics">
          <button
            type="button"
            className={!category ? 'is-active' : ''}
            aria-pressed={!category}
            onClick={() => {
              resetFeedPagination()
              setRows([])
              setCategory('')
              setPage(0)
              setStatus('loading')
            }}
          >
            All stories
          </button>
          {['Uncategorized', ...allJournalCategories].map((item) => (
            <button
              type="button"
              key={item}
              className={category === item ? 'is-active' : ''}
              aria-pressed={category === item}
              onClick={() => {
                resetFeedPagination()
                setRows([])
                setCategory(category === item ? '' : item)
                setPage(0)
                setStatus('loading')
              }}
            >
              {item}
            </button>
          ))}
        </div>
      </form>
      {status === 'ready' &&
        !rows.length &&
        (following && !permanent ? (
          <section className="following-empty">
            <h2>Follow writers to build your feed</h2>
            <p>
              Sign in to see the newest public stories from writers you follow.
            </p>
            <Link
              className="text-link"
              to={
                '/auth/sign-in?next=' +
                encodeURIComponent('/explore?feed=following')
              }
            >
              Sign in
            </Link>
          </section>
        ) : following ? (
          <section className="following-empty">
            <h2>No followed stories yet</h2>
            <p>
              Follow a writer from their profile to see their newest public
              stories here.
            </p>
            <Link className="text-link" to="/app/notifications">
              Manage who you follow
            </Link>
          </section>
        ) : (
          <p className="explore-empty">
            {hasFilters && filters.moods.length && !rows.length
              ? 'No public stories match those moods.'
              : hasFilters
                ? 'No stories match these filters.'
                : search || category
                  ? 'No stories match your search yet.'
                  : 'No public stories yet. A good story takes its time.'}
          </p>
        ))}
      {status === 'loading' ? (
        <div className="story-grid editorial-story-grid" aria-busy="true">
          <span className="sr-only" role="status">
            Loading public stories…
          </span>
          {[0, 1, 2].map((id) => (
            <div key={id} className="story-skeleton" aria-hidden="true">
              <div />
              <span />
              <span />
            </div>
          ))}
        </div>
      ) : (
        <StoryGrid
          rows={rows}
          loadingMore={loadingMore}
          fromFollowing={following}
        />
      )}
      {query && matches.length > 0 && (
        <section aria-labelledby="explore-people-title">
          <h2 id="explore-people-title">People</h2>
          <div className="explore-people">
            {matches.map((person) => (
              <Link
                className="explore-person"
                to={`/u/${encodeURIComponent(person.username)}`}
                key={person.username}
              >
                <span className="explore-person-avatar" aria-hidden="true">
                  {person.display_name.slice(0, 1).toLocaleUpperCase()}
                </span>
                <span>
                  <strong>{person.display_name}</strong>
                  <small>@{person.username}</small>
                  {person.bio && (
                    <small className="explore-person-bio">{person.bio}</small>
                  )}
                </span>
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      )}
      {communityEnabled && (
        <div className="row explore-infinite-scroll" ref={loadMoreSentinel}>
          {loadingMore && <span role="status">Loading more stories…</span>}
          {loadMoreError && (
            <p role="alert">
              Could not load more stories.{' '}
              <button
                className="button secondary"
                onClick={() => {
                  loadingMoreRef.current = true
                  setLoadingMore(true)
                  setLoadMoreError(false)
                  setRetry((value) => value + 1)
                }}
              >
                Retry
              </button>
            </p>
          )}
          {more && !loadingMore && !loadMoreError && (
            <button className="button secondary" onClick={loadNextPage}>
              Load more stories
            </button>
          )}
          {!more && rows.length > 0 && (
            <span role="status">You’re all caught up.</span>
          )}
        </div>
      )}
    </div>
  )
}

// Balance columns inside each batch. A single multicolumn container
// redistributes the stories already on screen whenever more are appended.
function StoryGrid({
  rows,
  loadingMore,
  fromFollowing = false,
}: {
  rows: PublicStory[]
  loadingMore: boolean
  fromFollowing?: boolean
}) {
  const groups = []
  for (let start = 0; start < rows.length; start += discoveryPageSize) {
    const batch = rows.slice(start, start + discoveryPageSize)
    groups.push(
      <div
        key={batch[0].id}
        className="story-grid editorial-story-grid"
        aria-busy={loadingMore}
      >
        {batch.map((story, index) => (
          <FeedCard
            key={story.id}
            story={story}
            editorial
            index={start + index}
            fromFollowing={fromFollowing}
          />
        ))}
      </div>,
    )
  }
  return groups
}

const recentSearchKey = 'deardaily.explore-recent-searches.v1'
function readRecentSearches(): string[] {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(recentSearchKey) ?? '[]',
    )
    return Array.isArray(value)
      ? value
          .filter((item): item is string => typeof item === 'string')
          .slice(0, 5)
      : []
  } catch {
    return []
  }
}
function writeRecentSearches(searches: string[]) {
  try {
    localStorage.setItem(recentSearchKey, JSON.stringify(searches))
  } catch {
    /* Search still works without storage. */
  }
}
export function PublishedStory() {
  const { id } = useParams()
  const location = useLocation()
  const { client, session } = useAuth()
  const fromFollowing =
    (location.state as { fromFollowing?: unknown } | null)?.fromFollowing ===
    true
  const viewerId = session?.user.id
  const [story, setStory] = useState<CommunityStory | null>(null)
  const [status, setStatus] = useState('loading')
  const [resolvedId, setResolvedId] = useState<string | null>(null)
  const [related, setRelated] = useState<CommunityStory[]>([])
  useEffect(() => {
    if (!client || !id) return
    let active = true
    let loading = false
    let relatedAuthor: string | undefined
    const load = async () => {
      if (loading || document.visibilityState === 'hidden') return
      loading = true
      try {
        const rows = await readStories(client, id)
        if (!active) return
        const current: CommunityStory | null = rows[0] ?? null
        setStory(current)
        setResolvedId(id)
        setStatus('ready')
        const author = current?.public_username ?? undefined
        if (!communityEnabled || !author) {
          relatedAuthor = undefined
          setRelated([])
        } else if (relatedAuthor !== author) {
          setRelated([])
          try {
            const candidates = await discoveryCandidates(client, {
              username: author,
            })
            const relatedCandidates = rankMoreByAuthor(
              candidates.candidates,
              current,
              3,
              readViewedStoryIds(viewerId),
            )
            const result = await storiesByIds(
              client,
              relatedCandidates.map((candidate) => candidate.id),
            )
            if (!active) return
            setRelated(result)
            relatedAuthor = author
          } catch {
            setRelated([])
            // Related stories are optional and can be retried on focus.
          }
        }
      } catch {
        if (active) setStatus('error')
      } finally {
        loading = false
      }
    }
    void load()
    window.addEventListener('focus', load)
    document.addEventListener('visibilitychange', load)
    return () => {
      active = false
      window.removeEventListener('focus', load)
      document.removeEventListener('visibilitychange', load)
    }
  }, [client, id, viewerId])
  useEffect(() => {
    if (id && resolvedId === id && status === 'ready' && !story)
      navigateToNotFound()
  }, [id, resolvedId, status, story])
  const published = status === 'ready' && story?.id === id ? story : null
  const publishedId = published?.id
  useEffect(() => {
    if (publishedId) rememberViewedStory(publishedId, viewerId)
  }, [publishedId, viewerId])
  usePublicMetadata({
    title: published
      ? `${published.title} | DearDaily`
      : 'Public story | DearDaily',
    description:
      published?.body.replace(/\s+/g, ' ').trim().slice(0, 150) ||
      'Read a public story on DearDaily.',
    path: published ? `/explore/published/${published.id}` : undefined,
    noindex: !published,
  })
  if (!client)
    return (
      <div className="page">
        <h1>Public stories are not configured.</h1>
      </div>
    )
  return (
    <div className="page detail">
      <Link
        className="text-link"
        to={fromFollowing ? '/explore?feed=following' : '/explore'}
      >
        {fromFollowing ? 'Back to Following' : 'Back to stories'}
      </Link>
      {status === 'loading' || (story && story.id !== id) ? (
        <LoadingState>Loading story…</LoadingState>
      ) : status === 'error' ? (
        <p role="alert">
          Could not confirm whether this story is still public. Reload to retry.
        </p>
      ) : story ? (
        <>
          <div className="story-cover-byline">
            <p className="eyebrow">
              {story.public_category ?? 'Published story'} ·{' '}
              {readingTime(story.body)} min read ·{' '}
              {new Date(story.published_at).toLocaleDateString()}
            </p>
            <div className="reader-byline">
              <PublicAuthor username={story.public_username} />
              {communityEnabled && story.public_username && (
                <FollowButton username={story.public_username} />
              )}
            </div>
          </div>
          <PageCover
            priority
            document={story.writing_document}
            preset={story.cover_preset}
          />
          {entryIcon(story.writing_document, story.page_icon) && (
            <div className="writer-icon">
              {entryIcon(story.writing_document, story.page_icon)}
            </div>
          )}
          <div className="story-title-row">
            <h1>{story.title}</h1>
            {persistentMusicEnabled && story.music?.provider === 'youtube' && (
              <WritingMusic
                key={`${story.id}:${story.music.id}`}
                value={story.music}
                publicCopy
              />
            )}
          </div>
          <article>
            <RichRead document={story.writing_document} fallback={story.body} />
          </article>
          {voiceNotesEnabled && (
            <VoiceNotes notes={story.voice_notes ?? []} publicCopy />
          )}
          <div className="tag-list">
            {story.public_tags?.map((t) => (
              <span className="tag" key={t}>
                #{t}
              </span>
            ))}
          </div>
          {communityEnabled && (
            <div className="story-reactions">
              <StoryLike storyId={story.id} />
            </div>
          )}
          {communityEnabled && <ReportStory id={story.id} />}
          {communityEnabled && (
            <CommentsPanel key={story.id} storyId={story.id} />
          )}
          {!!related.length && (
            <section className="more-by-author">
              <h2>More from this author</h2>
              <div className="story-grid">
                {related.map((s) => (
                  <StoryCard key={s.id} story={s} />
                ))}
              </div>
            </section>
          )}
        </>
      ) : (
        <h1>This story is not available.</h1>
      )}
    </div>
  )
}
