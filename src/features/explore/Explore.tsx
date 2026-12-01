import { usePublicMetadata } from '../../app/usePublicMetadata'
import { VoiceNotes } from '../audio/VoiceNotes'
import { voiceNotesEnabled } from '../audio/audio'
import { entryIcon } from '../rich-editor/emojis'
import { PublicAuthor } from '../community/PublicAuthor'
import { PageCover } from '../rich-editor/PageCover'
import { WritingMusic } from '../music/WritingMusic'
import { persistentMusicEnabled } from '../music/music'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowRight, Search, X } from 'lucide-react'
import { LoadingState } from '../../components/Shared'
import { RichRead } from '../rich-editor/RichRead'
import { useAuth } from '../auth/AuthProvider'
import { journalEnabled, readStories } from '../journal/journalApi'
import type { PublicStory } from '../journal/journalApi'
import DemoExplore from './DemoExplore'
import {
  categories,
  communityEnabled,
  readingTime,
  searchPublicProfiles,
  storyPage,
} from '../community/communityApi'
import { StoryCard } from '../community/StoryCard'
import ReportStory from '../community/ReportStory'
import type { CommunityStory } from '../community/communityApi'
import type { PublicProfile } from '../community/communityApi'
export { StoryDetail } from './DemoExplore'
export default function Explore() {
  usePublicMetadata({
    title: 'Explore stories | DearDaily',
    description: 'Discover stories DearDaily writers have chosen to publish.',
    path: '/explore',
  })
  return journalEnabled ? <PublicStories /> : <DemoExplore />
}
function PublicStories() {
  const { client } = useAuth()
  const [rows, setRows] = useState<PublicStory[]>([])
  const [people, setPeople] = useState<PublicProfile[]>([])
  const [status, setStatus] = useState('loading')
  const [retry, setRetry] = useState(0)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [oldest, setOldest] = useState(false)
  const [page, setPage] = useState(0)
  const [more, setMore] = useState(false)
  const [view, setView] = useState<'discover' | 'stories' | 'people'>(
    'discover',
  )
  const [focused, setFocused] = useState(false)
  const [recent, setRecent] = useState(readRecentSearches)
  const tabs: ('discover' | 'stories' | 'people')[] = communityEnabled
    ? ['discover', 'stories', 'people']
    : ['discover', 'stories']
  useEffect(() => {
    let active = true
    if (!client) return
    const timer = window.setTimeout(() => {
      const load = async () => {
        if (view === 'people' && communityEnabled) {
          const result = await searchPublicProfiles(client, search)
          if (active) {
            setPeople(result)
            setStatus('ready')
          }
          return
        }
        if (communityEnabled) {
          const result = await storyPage(client, {
            search,
            category,
            oldest: view === 'stories' && oldest,
            page: view === 'stories' ? page : 0,
          })
          if (active) {
            setRows(result.stories)
            setMore(result.more)
            setStatus('ready')
          }
          return
        }
        const stories = await readStories(client)
        const filtered = stories.filter((story) =>
          story.title
            .toLocaleLowerCase()
            .includes(search.trim().toLocaleLowerCase()),
        )
        if (active) {
          setRows(filtered)
          setMore(false)
          setStatus('ready')
        }
      }
      void load().catch(() => {
        if (active) setStatus('error')
      })
    }, 250)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [client, retry, search, category, oldest, page, view])
  if (!client)
    return (
      <div className="page">
        <h1>Public stories are not configured.</h1>
        <Link to="/explore/samples">Read the fictional examples</Link>
      </div>
    )
  return (
    <div className="page explore">
      <header className="explore-intro">
        <p className="eyebrow">A WORLD OF WORDS</p>
        <h1>Explore</h1>
        <p>Find a story, a subject, or a voice that stays with you.</p>
      </header>
      <form
        className="explore-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault()
          const query = search.trim()
          if (!query) return
          const next = [
            query,
            ...recent.filter((item) => item !== query),
          ].slice(0, 5)
          setRecent(next)
          writeRecentSearches(next)
          setFocused(false)
        }}
      >
        <Search size={20} aria-hidden="true" />
        <label className="sr-only" htmlFor="explore-search-input">
          Search public stories and people
        </label>
        <input
          id="explore-search-input"
          type="search"
          maxLength={80}
          placeholder={
            view === 'people'
              ? 'Search public writers'
              : 'Search stories, topics, or writers'
          }
          value={search}
          onFocus={() => setFocused(true)}
          onBlur={() => window.setTimeout(() => setFocused(false), 120)}
          onChange={(event) => {
            setSearch(event.target.value)
            setPage(0)
            setStatus('loading')
          }}
        />
        {search && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setSearch('')}
          >
            <X size={17} />
          </button>
        )}
        {focused && !search && recent.length > 0 && (
          <div className="explore-recent" aria-label="Recent searches">
            <span>Recent searches</span>
            {recent.map((query) => (
              <button
                type="button"
                key={query}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setSearch(query)}
              >
                <Search size={13} /> {query}
              </button>
            ))}
          </div>
        )}
      </form>
      <div className="explore-tabs" role="tablist" aria-label="Explore views">
        {tabs.map((tab) => (
          <button
            type="button"
            role="tab"
            aria-selected={view === tab}
            className={view === tab ? 'active' : ''}
            key={tab}
            onClick={() => {
              setView(tab)
              setStatus('loading')
              setPage(0)
            }}
          >
            {tab === 'discover'
              ? 'Discover'
              : tab === 'stories'
                ? 'Stories'
                : 'People'}
          </button>
        ))}
      </div>
      {view === 'discover' && communityEnabled && (
        <nav className="explore-topics" aria-label="Browse public topics">
          <button
            className={!category ? 'selected' : ''}
            onClick={() => {
              setCategory('')
              setStatus('loading')
            }}
          >
            All writing
          </button>
          {categories.map((item) => (
            <button
              className={category === item ? 'selected' : ''}
              key={item}
              onClick={() => {
                setCategory(item)
                setStatus('loading')
              }}
            >
              {item}
            </button>
          ))}
        </nav>
      )}
      {status === 'error' && (
        <div role="alert">
          Could not load public {view === 'people' ? 'writers' : 'stories'}.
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
      {view === 'stories' && communityEnabled && (
        <form
          className="explore-controls"
          aria-label="Filter public stories"
          onSubmit={(e) => e.preventDefault()}
        >
          <label>
            Category
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value)
                setPage(0)
                setStatus('loading')
              }}
            >
              <option value="">All categories</option>
              {categories.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label>
            Sort
            <select
              value={oldest ? 'oldest' : 'newest'}
              onChange={(e) => {
                setOldest(e.target.value === 'oldest')
                setPage(0)
                setStatus('loading')
              }}
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </label>
        </form>
      )}
      {view !== 'people' && status === 'ready' && !rows.length && (
        <p className="explore-empty">
          {search || category
            ? 'No stories match your search yet.'
            : 'No public stories yet. A good story takes its time.'}
        </p>
      )}
      {view !== 'people' && (
        <div className="story-grid" aria-busy={status === 'loading'}>
          {status === 'loading' ? (
            <>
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
            </>
          ) : (
            rows.map((r) => <StoryCard key={r.id} story={r} />)
          )}
        </div>
      )}
      {view === 'people' && status === 'ready' && !people.length && (
        <p className="explore-empty">
          {search
            ? 'No public writers match that search.'
            : 'Search for a public writer by name or username.'}
        </p>
      )}
      {view === 'people' && status === 'ready' && !!people.length && (
        <div className="explore-people" aria-busy="false">
          {people.map((person) => (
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
      )}
      {view === 'stories' && communityEnabled && (
        <div className="row">
          <button
            className="button secondary"
            disabled={!page || status === 'loading'}
            onClick={() => {
              setStatus('loading')
              setPage((p) => p - 1)
            }}
          >
            Previous
          </button>
          <span>Page {page + 1}</span>
          <button
            className="button secondary"
            disabled={!more || status === 'loading'}
            onClick={() => {
              setStatus('loading')
              setPage((p) => p + 1)
            }}
          >
            Next
          </button>
        </div>
      )}
      <Link className="text-link explore-sample-link" to="/explore/samples">
        Read clearly labeled sample stories
      </Link>
    </div>
  )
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
  const { client } = useAuth()
  const [story, setStory] = useState<CommunityStory | null>(null)
  const [status, setStatus] = useState('loading')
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
        setStatus('ready')
        const author = current?.public_username ?? undefined
        if (!communityEnabled || !author) {
          relatedAuthor = undefined
          setRelated([])
        } else if (relatedAuthor !== author) {
          setRelated([])
          try {
            const result = await storyPage(client, {
              username: author,
              page: 0,
            })
            if (!active) return
            setRelated(result.stories.filter((s) => s.id !== id).slice(0, 3))
            relatedAuthor = author
          } catch {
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
  }, [client, id])
  const published = status === 'ready' && story?.id === id ? story : null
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
      <Link className="text-link" to="/explore">
        Back to stories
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
            <PublicAuthor username={story.public_username} />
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
          {communityEnabled && <ReportStory id={story.id} />}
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
