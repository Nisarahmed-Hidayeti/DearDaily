import { Pin } from 'lucide-react'
import { Link } from 'react-router-dom'
import { suggestedCover } from '../dashboard/homeMemories'
import { PageCover } from '../rich-editor/PageCover'
import type { CommunityStory } from './communityApi'

const publicationDate = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
})

export function ProfileTile({
  item,
  title,
  journal = false,
  showPin = true,
  emptyCover = false,
  publishedAt,
}: {
  item: Pick<
    CommunityStory,
    'id' | 'writing_document' | 'cover_preset' | 'pinned_at'
  >
  title: string
  journal?: boolean
  showPin?: boolean
  emptyCover?: boolean
  publishedAt?: string
}) {
  const date = publishedAt ? Date.parse(publishedAt) : NaN
  return (
    <Link
      className="writer-tile"
      aria-label={title}
      to={journal ? '/app/write/' + item.id : '/explore/published/' + item.id}
    >
      <PageCover
        size="thumbnail"
        privateMedia={journal}
        document={item.writing_document}
        preset={item.cover_preset}
        fallback={
          emptyCover ? (
            <span className="profile-tile-empty-cover" aria-hidden="true">✧</span>
          ) : (
            <img loading="lazy" alt="" src={suggestedCover(item).thumbnail} />
          )
        }
      />
      {showPin && item.pinned_at && (
        <Pin
          className="writer-pin"
          size={15}
          fill="currentColor"
          aria-label="Pinned"
        />
      )}
      <span className="writer-tile-title">{title}</span>
      {Number.isFinite(date) && (
        <time dateTime={publishedAt}>{publicationDate.format(date)}</time>
      )}
    </Link>
  )
}
