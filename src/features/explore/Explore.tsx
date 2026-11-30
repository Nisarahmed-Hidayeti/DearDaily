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
import { LoadingState, PageHeading } from '../../components/Shared'
import { RichRead } from '../rich-editor/RichRead'
import { useAuth } from '../auth/AuthProvider'
import { journalEnabled, readStories } from '../journal/journalApi'
import type { PublicStory } from '../journal/journalApi'
import DemoExplore from './DemoExplore'
import {
  categories,
  communityEnabled,
  readingTime,
  storyPage,
} from '../community/communityApi'
import { StoryCard } from '../community/StoryCard'
import ReportStory from '../community/ReportStory'
import type { CommunityStory } from '../community/communityApi'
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
  const [status, setStatus] = useState('loading')
  const [retry, setRetry] = useState(0)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [oldest, setOldest] = useState(false)
  const [page, setPage] = useState(0)
  const [more, setMore] = useState(false)
  useEffect(() => {
    let active = true
    if (!client) return
    const timer = window.setTimeout(() => {
      void (
        communityEnabled
          ? storyPage(client, { search, category, oldest, page })
          : readStories(client).then((stories) => ({ stories, more: false }))
      )
        .then((data) => {
          if (active) {
            setRows(data.stories)
            setMore(data.more)
            setStatus('ready')
          }
        })
        .catch(() => {
          if (active) setStatus('error')
        })
    }, 250)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [client, retry, search, category, oldest, page])
  if (!client)
    return (
      <div className="page">
        <h1>Public stories are not configured.</h1>
        <Link to="/explore/samples">Read the fictional examples</Link>
      </div>
    )
  return (
    <div className="page explore">
      <PageHeading eyebrow="" title="Explore" />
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
      {status === 'ready' && !rows.length && (
        <p className="panel">
          {search || category
            ? 'No stories match these filters.'
            : 'No public stories yet.'}
        </p>
      )}
      {communityEnabled && (
        <form
          className="explore-controls"
          aria-label="Filter public stories"
          onSubmit={(e) => e.preventDefault()}
        >
          <label>
            Search story titles
            <input
              type="search"
              maxLength={100}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(0)
                setStatus('loading')
              }}
            />
          </label>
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
              {categories.map((c) => (
                <option key={c}>{c}</option>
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
      {communityEnabled && (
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
      <Link className="text-link" to="/explore/samples">
        Explore fictional examples
      </Link>
    </div>
  )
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
