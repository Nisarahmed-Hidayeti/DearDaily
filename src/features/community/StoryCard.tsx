import { PinControl, PinnedStoryMark } from '../pins/PinControl'
import { validateMusic } from '../music/music'
import { entryIcon } from '../rich-editor/emojis'
import { PublicAuthor } from './PublicAuthor'
import { PageCover } from '../rich-editor/PageCover'
import { suggestedCover } from '../dashboard/homeMemories'
import { Link } from 'react-router-dom'
import type { CommunityStory } from './communityApi'
export function StoryCard({
  story: s,
  onPinChange,
  editorial = false,
  fromFollowing = false,
  emptyCover = false,
  index = 0,
}: {
  story: CommunityStory
  onPinChange?: () => void
  editorial?: boolean
  fromFollowing?: boolean
  emptyCover?: boolean
  index?: number
}) {
  let hasMusic = false
  try {
    if (s.music) {
      validateMusic(s.music)
      hasMusic = true
    }
  } catch {
    /* Unknown public format remains a normal story. */
  }
  const hasCover = Boolean(
    s.writing_document?.page || (s.cover_preset && s.cover_preset !== 'none'),
  )
  const discoveryCover =
    editorial && !emptyCover && !hasCover ? suggestedCover(s) : null
  const body = typeof s.body === 'string' ? s.body : ''
  const excerpt = body.replace(/\s+/g, ' ').trim().slice(0, 190)
  const storyPath = `/explore/published/${s.id}`
  return (
    <article
      className={`story-card profile-pinned-card${editorial ? ' editorial-story-card' : ''}`}
      data-story-id={s.id}
      data-editorial-index={editorial ? index : undefined}
      data-art="cover"
    >
      {onPinChange ? (
        <PinControl
          id={s.id}
          label={s.title}
          pinned={!!s.pinned_at}
          scope="profile"
          onChange={onPinChange}
        />
      ) : s.pinned_at ? (
        <PinnedStoryMark />
      ) : null}
      <Link
        to={storyPath}
        state={fromFollowing ? { fromFollowing: true } : undefined}
        className="story-art"
        aria-label={`Read ${s.title}`}
      >
        {hasCover ? (
          <PageCover
            size="thumbnail"
            document={s.writing_document}
            preset={s.cover_preset}
            fallback={
              <span className="story-icon-fallback" aria-hidden="true">
                {entryIcon(s.writing_document, s.page_icon) || '✧'}
              </span>
            }
          />
        ) : discoveryCover ? (
          <img
            className="story-default-cover"
            src={discoveryCover.thumbnail}
            alt=""
            loading="lazy"
            decoding="async"
          />
        ) : (
          <span className="story-icon-fallback" aria-hidden="true">
            {entryIcon(s.writing_document, s.page_icon) || '✧'}
          </span>
        )}
      </Link>
      <div className="story-content">
        <h2>
          <Link
            to={storyPath}
            state={fromFollowing ? { fromFollowing: true } : undefined}
          >
            {entryIcon(s.writing_document, s.page_icon) && (
              <span className="story-page-icon" aria-hidden="true">
                {entryIcon(s.writing_document, s.page_icon)}
              </span>
            )}
            <span>{s.title}</span>
          </Link>
        </h2>
        {editorial && excerpt && (
          <p className="story-excerpt">
            {excerpt}
            {body.length > excerpt.length ? '…' : ''}
          </p>
        )}
        <div className="story-metadata">
          <PublicAuthor username={s.public_username} compact />
          {s.public_category && <span>{s.public_category}</span>}
          <time dateTime={s.published_at}>
            {new Date(s.published_at).toLocaleDateString()}
          </time>
        </div>
        {hasMusic && (
          <Link
            className="story-listen"
            to={storyPath}
            state={fromFollowing ? { fromFollowing: true } : undefined}
            aria-label={`Listen with ${s.title}`}
          >
            ♫ Listen
          </Link>
        )}
      </div>
    </article>
  )
}
