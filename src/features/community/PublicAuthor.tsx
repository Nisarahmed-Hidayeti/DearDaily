import { ProfileImage, usePublicImages } from '../profile-images/ProfileImage'
import { AvatarSymbol } from './AvatarSymbol'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { validUsername } from './communityApi'
type Author = { username: string; display_name: string; avatar: string }
export function PublicAuthor({
  username,
  compact = false,
}: {
  username?: string | null
  compact?: boolean
}) {
  const photos = usePublicImages(username)
  const { client } = useAuth()
  const [author, setAuthor] = useState<Author | null>(null)
  useEffect(() => {
    if (!client || !username || !validUsername(username)) return
    let active = true
    void client
      .from('public_profiles')
      .select('username,display_name,avatar')
      .eq('username', username)
      .eq('visible', true)
      .maybeSingle()
      .then(({ data, error }) => {
        if (active) setAuthor(error ? null : (data as Author | null))
      })
    return () => {
      active = false
    }
  }, [client, username])
  if (!username)
    return compact ? null : <span className="muted">Anonymous</span>
  if (!author || author.username !== username)
    return compact ? null : <span className="muted">@{username}</span>
  return (
    <Link className="public-author" to={`/u/${author.username}`}>
      <span className="author-symbol" aria-hidden="true">
        <ProfileImage
          publicId={photos?.avatar}
          fallback={<AvatarSymbol name={author.avatar} />}
          alt=""
        />
      </span>
      <span>{author.display_name || `@${author.username}`}</span>
    </Link>
  )
}
