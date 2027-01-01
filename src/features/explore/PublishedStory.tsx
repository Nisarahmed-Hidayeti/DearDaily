import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { usePublicMetadata } from '../../app/usePublicMetadata'
import { navigateToNotFound } from '../../app/navigateToNotFound'
import { LoadingState } from '../../components/Shared'
import { VoiceNotes } from '../audio/VoiceNotes'
import { voiceNotesEnabled } from '../audio/audio'
import { entryIcon } from '../rich-editor/emojis'
import { PublicAuthor } from '../community/PublicAuthor'
import { FollowButton, StoryLike } from '../community/ReaderActions'
import { PageCover } from '../rich-editor/PageCover'
import { WritingMusic } from '../music/WritingMusic'
import { persistentMusicEnabled } from '../music/music'
import { RichRead } from '../rich-editor/RichRead'
import { useAuth } from '../auth/AuthProvider'
import { readStories } from '../journal/journalApi'
import {
  communityEnabled,
  discoveryCandidates,
  readingTime,
  storiesByIds,
} from '../community/communityApi'
import type { CommunityStory } from '../community/communityApi'
import { StoryCard } from '../community/StoryCard'
import ReportStory from '../community/ReportStory'
import CommentsPanel from '../community/CommentsPanel'
import {
  rankMoreByAuthor,
  readViewedStoryIds,
  rememberViewedStory,
} from './discovery'

export function PublishedStory() {
  const { id } = useParams()
  const { state } = useLocation()
  const { client, session } = useAuth()
  const viewerId = session?.user.id
  const [story, setStory] = useState<CommunityStory | null>(null)
  const [status, setStatus] = useState('loading')
  const [resolvedId, setResolvedId] = useState<string | null>(null)
  const [related, setRelated] = useState<CommunityStory[]>([])
  useEffect(() => {
    if (!client || !id) return
    let active = true
    const controller = new AbortController()
    const signal = controller.signal
    let loading = false
    let relatedAuthor: string | undefined
    const load = async () => {
      if (loading || document.visibilityState === 'hidden') return
      loading = true
      try {
        const rows = await readStories(client, id, signal)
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
            if (!active) return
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
            if (active) setRelated([])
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
      controller.abort()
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
        to={state?.fromFollowing ? '/explore?feed=following' : '/explore'}
      >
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
              <div className="reader-report">
                <ReportStory key={story.id} id={story.id} />
              </div>
            </div>
          )}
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
