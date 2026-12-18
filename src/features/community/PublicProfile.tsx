import { usePublicMetadata } from '../../app/usePublicMetadata'
import { navigateToNotFound } from '../../app/navigateToNotFound'
import { liveRhythmEnabled } from './liveRhythm'
import ActivityHeatmap from '../dashboard/ActivityHeatmap'
import { publicRhythmEnabled, rhythmActivity } from './publicRhythm'
import { ProfileImage, usePublicImages } from '../profile-images/ProfileImage'
import type { PublicImages } from '../profile-images/api'
import { studioPolishEnabled } from '../rich-editor/studioPolish'
import { validateProfilePanel } from './profilePanel'
import { publicStreaksEnabled } from './publicStreakConfig'
import { photographicCovers } from '../rich-editor/covers'
import { Camera, ImagePlus } from 'lucide-react'
import { profileImagesEnabled } from '../profile-images/api'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { LoadingState, PageHeading } from '../../components/Shared'
import {
  avatars,
  communityEnabled,
  profileFields,
  storyPage,
  validUsername,
} from './communityApi'
import type { PublicProfile as Profile, CommunityStory } from './communityApi'
import { StoryCard } from './StoryCard'
export default function PublicProfile() {
  const { username = '' } = useParams()
  const { session } = useAuth()
  return (
    <ProfileRoute
      key={`${username}:${session?.user.id ?? 'guest'}`}
      username={username}
    />
  )
}

function ProfileRoute({ username }: { username: string }) {
  const photos = usePublicImages(username)
  const { client, session } = useAuth()
  const accountId = session?.user.id
  const [ownership, setOwnership] = useState<{
    accountId: string
    username: string
  }>()
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (!client || !accountId || !communityEnabled || !validUsername(username))
      return
    let active = true
    void (async () => {
      try {
        const { data, error } = await client.rpc('my_public_profile')
        if (active && !error && data?.visible && data.username === username)
          setOwnership({ accountId, username })
      } catch {
        // Ownership is optional for viewing a public profile.
      }
    })()
    return () => {
      active = false
    }
  }, [client, accountId, username])
  const canPin =
    !!accountId &&
    ownership?.accountId === accountId &&
    ownership.username === username
  const [profile, setProfile] = useState<Profile | null>(null)
  const [stories, setStories] = useState<CommunityStory[]>([])
  const [storyCount, setStoryCount] = useState(0)
  const [page, setPage] = useState(0)
  const [more, setMore] = useState(false)
  const [status, setStatus] = useState('loading')
  const [resolvedUsername, setResolvedUsername] = useState<string | null>(null)
  useEffect(() => {
    let active = true
    if (!client || !communityEnabled || !validUsername(username)) return
    void (async () => {
      const result = await client
        .from('public_profiles')
        .select(profileFields)
        .eq('username', username)
        .eq('visible', true)
        .maybeSingle()
      if (result.error) throw result.error
      if (liveRhythmEnabled && result.data) {
        const activity = await client.rpc('get_public_writing_activity', {
          profile_username: username,
        })
        if (activity.error) throw activity.error
        if (!activity.data) result.data = null
        else Object.assign(result.data, activity.data)
      }
      const list = await storyPage(client, { username, page })
      if (active) {
        setProfile(result.data as Profile | null)
        setStories(list.stories)
        setStoryCount(list.count)
        setMore(list.more)
        setResolvedUsername(username)
        setStatus('ready')
      }
    })().catch(() => {
      if (active) setStatus('error')
    })
    const refresh = async () => {
      if (!liveRhythmEnabled || document.visibilityState === 'hidden') return
      const result = await client.rpc('get_public_writing_activity', {
        profile_username: username,
      })
      if (active && !result.error)
        setProfile((current) =>
          result.data && current ? { ...current, ...result.data } : null,
        )
    }
    const timer = liveRhythmEnabled
      ? window.setInterval(() => void refresh().catch(() => {}), 60000)
      : null
    document.addEventListener('visibilitychange', refresh)
    return () => {
      active = false
      if (timer) window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [client, username, page, revision])
  useEffect(() => {
    if (
      resolvedUsername === username &&
      status === 'ready' &&
      !profile
    )
      navigateToNotFound()
  }, [profile, resolvedUsername, status, username])
  function refreshAfterPin() {
    setPage(0)
    setRevision((current) => current + 1)
    window.dispatchEvent(new Event('deardaily:public-stories'))
  }
  const visibleProfile =
    status === 'ready' && profile?.username === username ? profile : null
  usePublicMetadata({
    title: visibleProfile
      ? `${visibleProfile.display_name} | DearDaily`
      : 'Public profile | DearDaily',
    description:
      visibleProfile?.bio.replace(/\s+/g, ' ').trim().slice(0, 150) ||
      'Discover public writing on DearDaily.',
    path: visibleProfile ? `/u/${encodeURIComponent(username)}` : undefined,
    noindex: !visibleProfile,
  })
  if (!validUsername(username))
    return (
      <div className="page">
        <h1>This public profile is not available.</h1>
      </div>
    )
  if (!communityEnabled)
    return (
      <div className="page">
        <h1>Public profiles are not enabled yet.</h1>
      </div>
    )
  return (
    <div className="page public-profile">
      {status === 'loading' ? (
        <LoadingState>Loading profile…</LoadingState>
      ) : status === 'error' ? (
        <p role="alert">Profile unavailable. Reload to retry.</p>
      ) : profile ? (
        <PublicProfileSurface
          profile={profile}
          stories={stories}
          photos={photos}
          storyCount={storyCount}
          page={page}
          more={more}
          onPageChange={setPage}
          onPinChange={canPin ? refreshAfterPin : undefined}
        />
      ) : (
        <h1>This public profile is not available.</h1>
      )}
    </div>
  )
}

export function PublicProfileSurface({
  profile,
  stories,
  photos,
  storyCount = stories.length,
  page,
  more,
  onPageChange,
  preview = false,
  onPinChange,
}: {
  profile: Profile
  stories: CommunityStory[]
  photos: PublicImages | null | undefined
  storyCount?: number
  page: number
  more: boolean
  onPageChange: (page: number | ((current: number) => number)) => void
  preview?: boolean
  onPinChange?: () => void
}) {
  const grid = useRef<HTMLDivElement>(null)
  const previousPositions = useRef<Map<string, DOMRect> | null>(null)
  function refreshPins() {
    if (window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches)
      previousPositions.current = new Map(
        [
          ...(grid.current?.querySelectorAll<HTMLElement>('[data-story-id]') ??
            []),
        ].map((card) => [card.dataset.storyId!, card.getBoundingClientRect()]),
      )
    onPinChange?.()
  }
  useLayoutEffect(() => {
    const positions = previousPositions.current
    previousPositions.current = null
    if (
      !positions ||
      !window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches
    )
      return
    const animations: Animation[] = []
    for (const card of grid.current?.querySelectorAll<HTMLElement>(
      '[data-story-id]',
    ) ?? []) {
      const previous = positions.get(card.dataset.storyId!)
      if (!previous || !card.animate) continue
      const current = card.getBoundingClientRect()
      const x = previous.left - current.left
      const y = previous.top - current.top
      if (x || y)
        animations.push(
          card.animate(
            [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }],
            { duration: 190, easing: 'ease-out' },
          ),
        )
    }
    return () => animations.forEach((animation) => animation.cancel())
  }, [stories])
  const cover = photographicCovers.find((item) => item.id === profile.cover_id)
  const requestPhotoChange = (slot: 'avatar' | 'banner') =>
    window.dispatchEvent(
      new CustomEvent('deardaily:edit-profile-photo', { detail: { slot } }),
    )
  return (
    <div
      className={`public-profile${preview ? ' profile-surface-preview' : ''}`}
    >
      <div className="public-profile-banner">
        {photos?.banner ? (
          <ProfileImage
            publicId={photos.banner}
            position={photos.banner_position}
            fallback={null}
            alt="Author-selected public banner"
          />
        ) : cover ? (
          <img
            src={cover.src}
            alt="Author-selected public banner"
            loading="lazy"
          />
        ) : (
          <span className="public-profile-empty-banner" aria-hidden="true" />
        )}
        <span
          className="public-profile-story-count"
          aria-label={`${storyCount} published ${storyCount === 1 ? 'story' : 'stories'}`}
        >
          {storyCount} {storyCount === 1 ? 'story' : 'stories'}
        </span>
        {preview && profileImagesEnabled && (
          <button
            type="button"
            className="profile-preview-edit profile-preview-edit-banner"
            aria-label="Change public banner"
            onClick={() => requestPhotoChange('banner')}
          >
            <ImagePlus size={16} />
            <span>
              {photos?.banner || cover ? 'Change banner' : 'Add banner'}
            </span>
          </button>
        )}
      </div>
      <section className="profile-masthead panel">
        <div className="profile-identity">
          <span
            className={`profile-avatar${preview ? ' profile-preview-avatar' : ''}`}
          >
            <ProfileImage
              publicId={photos?.avatar}
              fallback={avatars[profile.avatar]}
              alt=""
            />
            {preview && profileImagesEnabled && (
              <button
                type="button"
                className="profile-preview-edit profile-preview-edit-avatar"
                aria-label="Change profile photo"
                onClick={() => requestPhotoChange('avatar')}
              >
                <Camera size={15} />
              </button>
            )}
          </span>
          <PageHeading
            eyebrow={`@${profile.username}`}
            title={profile.display_name}
            level={preview ? 2 : 1}
          />
          <ProfileDetails profile={profile} />
          <p className="profile-bio">{profile.bio}</p>
        </div>
        <PublicRhythm
          count={profile.public_streak}
          live={!!profile.public_activity_live}
          name={profile.display_name}
          snapshot={profile.public_rhythm}
        />
      </section>
      <div className="profile-writing-layout">
        <details
          className="profile-stories-disclosure"
          open={!profile.stories_collapsed}
        >
          <summary>Published stories · {storyCount}</summary>
          <div className="story-grid" ref={grid}>
            {stories.map((story) => (
              <StoryCard
                key={story.id}
                story={story}
                onPinChange={
                  !preview &&
                  story.public_username === profile.username &&
                  onPinChange
                    ? refreshPins
                    : undefined
                }
              />
            ))}
          </div>
          {!stories.length && (
            <p className="panel">
              A quiet beginning. No attributed stories here yet.
            </p>
          )}
          <div className="row">
            <button
              className="button secondary"
              disabled={!page}
              onClick={() => onPageChange((current) => current - 1)}
            >
              Previous
            </button>
            <span>Page {page + 1}</span>
            <button
              className="button secondary"
              disabled={!more}
              onClick={() => onPageChange((current) => current + 1)}
            >
              Next
            </button>
          </div>
        </details>
      </div>
    </div>
  )
}

function ProfileDetails({ profile }: { profile: Profile }) {
  let panel
  try {
    panel = studioPolishEnabled
      ? validateProfilePanel(profile.public_panel ?? {})
      : null
  } catch {
    panel = null
  }
  if (!panel?.interests.length && !panel?.link) return null
  return (
    <aside className="profile-details" aria-label="Shared profile details">
      {!!panel?.interests.length && (
        <div className="profile-interests">
          {panel.interests.filter(Boolean).map((interest, i) => (
            <span className="tag" key={i}>
              {interest}
            </span>
          ))}
        </div>
      )}
      {panel?.link && (
        <a
          className="tag profile-website-link"
          href={panel.link}
          target="_blank"
          rel="noopener noreferrer"
        >
          Personal website ↗
        </a>
      )}
    </aside>
  )
}

export function PublicRhythm({
  count,
  live = false,
  name = 'Writer',
  snapshot,
}: {
  count?: number | null
  live?: boolean
  name?: string
  snapshot?: unknown
}) {
  const firstWord = name.trim().split(/\s+/)[0] || 'Writer'
  const firstName = firstWord.toLowerCase() === 'the' ? name.trim() : firstWord
  const title = `${firstName}’s writing rhythm`
  const activity = publicRhythmEnabled ? rhythmActivity(snapshot) : null
  if (activity)
    return (
      <aside
        className="profile-rhythm profile-rhythm-calendar"
        aria-label="Shared writing rhythm"
      >
        <ActivityHeatmap compact real title={title} activity={activity} />
        {publicStreaksEnabled && Number.isInteger(count) && count! >= 0 && (
          <small>
            {count} {count === 1 ? 'day' : 'days'} · shared streak
          </small>
        )}
      </aside>
    )
  if (
    !publicStreaksEnabled ||
    typeof count !== 'number' ||
    !Number.isInteger(count) ||
    count < 0
  )
    return null
  // The existing RPC shares a count snapshot only. Never infer calendar dates from it.
  return (
    <aside className="profile-rhythm" aria-label="Shared writing rhythm">
      <span className="eyebrow">{title}</span>
      <div className="profile-rhythm-count">
        <span aria-hidden="true">✓</span>
        <strong>{count}</strong>
        <span>{count === 1 ? 'day' : 'days'}</span>
      </div>
      <small>
        {live ? 'Current writing streak' : 'Shared streak snapshot'}
      </small>
    </aside>
  )
}
