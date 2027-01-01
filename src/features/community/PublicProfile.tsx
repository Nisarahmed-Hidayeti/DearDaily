import { usePublicMetadata } from '../../app/usePublicMetadata'
import { navigateToNotFound } from '../../app/navigateToNotFound'
import { liveRhythmEnabled } from './liveRhythm'
import ActivityHeatmap from '../dashboard/ActivityHeatmap'
import { publicRhythmEnabled, rhythmActivity } from './publicRhythm'
import { ProfileImage, usePublicImages } from '../profile-images/ProfileImage'
import type { PublicImages } from '../profile-images/api'
import { validateProfilePanel } from './profilePanel'
import { publicStreaksEnabled } from './publicStreakConfig'
import { photographicCovers } from '../rich-editor/covers'
import {
  Camera,
  ImagePlus,
  PenLine,
  LayoutGrid,
  List,
  Share2,
  ChevronDown,
  Sparkles,
  ChartNoAxesColumn,
} from 'lucide-react'
import { profileImagesEnabled } from '../profile-images/api'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { LoadingState } from '../../components/Shared'
import {
  communityEnabled,
  profileFields,
  publicProfileWordCount,
  storyPage,
  validUsername,
} from './communityApi'
import type { PublicProfile as Profile, CommunityStory } from './communityApi'
import { StoryCard } from './StoryCard'
import { ProfileTile } from './ProfileTile'
import { FollowButton } from './ReaderActions'
import { AvatarSymbol } from './AvatarSymbol'
import { PinControl, PinnedStoryMark } from '../pins/PinControl'
import { defaultTheme, isThemeId } from '../theme/themes'
import type { ThemeId } from '../theme/themes'
import { readAccountTheme } from '../theme/themePreference'
import '../auth/account-profile.css'
import './public-profile.css'
const publicStatNumbers = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 1,
})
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
  const [ownerTheme, setOwnerTheme] = useState<ThemeId>()
  const [stories, setStories] = useState<CommunityStory[]>([])
  const [storyCount, setStoryCount] = useState(0)
  const [wordCount, setWordCount] = useState<number | null>(null)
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
      const [list, stats] = await Promise.all([
        storyPage(client, { username, page }),
        result.data
          ? publicProfileWordCount(client, username)
          : Promise.resolve({ data: null, error: null }),
      ])
      const rawWordCount = typeof stats === 'number' ? stats : null
      if (active) {
        setProfile(result.data as Profile | null)
        setStories(list.stories)
        setStoryCount(list.count)
        setWordCount(
          typeof rawWordCount === 'number' &&
            Number.isSafeInteger(rawWordCount) &&
            rawWordCount >= 0
            ? rawWordCount
            : null,
        )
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
    if (!client || !validUsername(username)) return
    let active = true
    void (async () => {
      if (
        accountId &&
        ownership?.accountId === accountId &&
        ownership.username === username
      ) {
        if (active) setOwnerTheme(readAccountTheme(accountId, defaultTheme))
        return
      }
      const result = await client.rpc('public_profile_theme', {
        profile_username: username,
      })
      if (active && !result.error && isThemeId(result.data))
        setOwnerTheme(result.data)
    })().catch(() => {
      // Theme color is decorative; keep the viewer palette if it cannot load.
    })
    return () => {
      active = false
    }
  }, [accountId, client, ownership, username])
  useEffect(() => {
    if (resolvedUsername === username && status === 'ready' && !profile)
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
    <div className="page public-profile writer-account">
      {status === 'loading' ? (
        <LoadingState>Loading profile…</LoadingState>
      ) : status === 'error' ? (
        <p role="alert">Profile unavailable. Reload to retry.</p>
      ) : profile ? (
        <PublicProfileSurface
          profile={profile}
          ownerTheme={ownerTheme}
          stories={stories}
          photos={photos}
          storyCount={storyCount}
          wordCount={wordCount}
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
  ownerTheme,
  stories,
  photos,
  storyCount = stories.length,
  wordCount = null,
  page,
  more,
  onPageChange,
  preview = false,
  onPinChange,
}: {
  profile: Profile
  ownerTheme?: ThemeId
  stories: CommunityStory[]
  photos: PublicImages | null | undefined
  storyCount?: number
  wordCount?: number | null
  page: number
  more: boolean
  onPageChange: (page: number | ((current: number) => number)) => void
  preview?: boolean
  onPinChange?: () => void
}) {
  const [listView, setListView] = useState(false)
  const [showRhythm, setShowRhythm] = useState(false)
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
  const hasBanner = Boolean(cover || photos?.banner)
  const requestPhotoChange = (slot: 'avatar' | 'banner') =>
    window.dispatchEvent(
      new CustomEvent('deardaily:edit-profile-photo', { detail: { slot } }),
    )
  const Heading = preview ? 'h2' : 'h1'
  const sharedCount =
    (publicStreaksEnabled ||
      (liveRhythmEnabled && profile.public_activity_live)) &&
    typeof profile.public_streak === 'number' &&
    Number.isInteger(profile.public_streak) &&
    profile.public_streak >= 0
      ? profile.public_streak
      : null
  const panel = (() => {
    try {
      return validateProfilePanel(profile.public_panel ?? {})
    } catch {
      return null
    }
  })()
  const showStreak = panel?.show_streak ?? true
  const showWords = panel?.show_words ?? true
  const showStoryCount = panel?.show_count ?? true
  const hasCalendar =
    (publicRhythmEnabled ||
      (liveRhythmEnabled && profile.public_activity_live)) &&
    !!rhythmActivity(profile.public_rhythm)
  const hasRhythm = hasCalendar || (showStreak && sharedCount !== null)
  return (
    <div
      className={`writer-profile public-writer${hasBanner ? ' has-public-banner' : ''}${preview ? ' profile-surface-preview' : ''}`}
    >
      <header className="writer-top">
        <span>@{profile.username}</span>
        {!preview && (
          <div className="public-tools">
            {onPinChange && (
              <Link
                to="/account/public-profile"
                aria-label="Edit profile"
                title="Edit profile"
              >
                <PenLine size={20} />
              </Link>
            )}
            {!onPinChange && <FollowButton username={profile.username} />}
            <ShareProfile username={profile.username} />
          </div>
        )}
      </header>
      {hasBanner && (
        <div className="writer-banner public-profile-banner">
          <ProfileImage
            publicId={photos?.banner}
            position={photos?.banner_position}
            fallback={
              cover ? (
                <img src={cover.src} alt="Author-selected public banner" />
              ) : (
                <span className="writer-landscape" aria-hidden="true" />
              )
            }
            alt="Author-selected public banner"
          />
          {preview && profileImagesEnabled && (
            <button
              type="button"
              className="profile-preview-edit profile-preview-edit-banner"
              aria-label="Change public banner"
              onClick={() => requestPhotoChange('banner')}
            >
              <ImagePlus size={16} />
              <span>{photos?.banner ? 'Change banner' : 'Add banner'}</span>
            </button>
          )}
        </div>
      )}
      <section className="profile-masthead">
        <div className="writer-summary">
          <div
            className="writer-avatar profile-preview-avatar"
            data-theme={ownerTheme}
          >
            <ProfileImage
              publicId={photos?.avatar}
              fallback={<AvatarSymbol name={profile.avatar} />}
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
          </div>
          <div className="public-author-name">
            <Heading>{profile.display_name || '@' + profile.username}</Heading>
            <div
              className="writer-stats public-profile-stats"
              aria-label="Public profile statistics"
            >
              {showStoryCount && (
                <div>
                  <strong title={storyCount.toLocaleString()}>
                    {publicStatNumbers.format(storyCount)}
                  </strong>
                  Stories
                </div>
              )}
              {showWords && wordCount !== null && (
                <div>
                  <strong title={wordCount.toLocaleString()}>
                    {publicStatNumbers.format(wordCount)}
                  </strong>
                  Words
                </div>
              )}
              {hasRhythm && (
                <div>
                  <button
                    type="button"
                    className="streak-trigger"
                    aria-expanded={showRhythm}
                    aria-label={
                      showStreak && sharedCount !== null
                        ? `${sharedCount} day writing streak; show activity`
                        : 'Show writing activity'
                    }
                    title={
                      showStreak && sharedCount !== null
                        ? `${sharedCount} day writing streak`
                        : 'Writing activity'
                    }
                    onClick={() => setShowRhythm(!showRhythm)}
                  >
                    {showStreak && sharedCount !== null ? (
                      <span className="streak-mark" aria-hidden="true">
                        <Sparkles className="streak-star" />
                        {publicStatNumbers.format(sharedCount)}
                      </span>
                    ) : (
                      <ChartNoAxesColumn size={19} aria-hidden="true" />
                    )}
                    <span className="streak-label">
                      {showStreak && sharedCount !== null ? 'Streak' : 'Activity'}
                    </span>
                    <ChevronDown
                      className="streak-chevron"
                      size={12}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        {(profile.bio || panel?.interests.length || panel?.link) && (
          <div className="writer-bio">
            {profile.bio && <p>{profile.bio}</p>}
            <ProfileDetails profile={profile} />
          </div>
        )}
        {hasRhythm && showRhythm && (
          <PublicRhythm
            count={showStreak ? sharedCount : null}
            live={!!profile.public_activity_live}
            name={profile.display_name}
            snapshot={profile.public_rhythm}
          />
        )}
      </section>
      {!stories.length && storyCount === 0 ? (
        <p className="writer-empty public-profile-empty">
          No published stories yet.
        </p>
      ) : (
        <div className="profile-writing-layout">
          <details
            className="profile-stories-disclosure"
            open={!profile.stories_collapsed}
          >
            <summary>
              Published stories <ChevronDown size={15} />
            </summary>
            <div
              className="public-views"
              role="group"
              aria-label="Story layout"
            >
              <button
                type="button"
                aria-label="Grid view"
                aria-pressed={!listView}
                onClick={() => setListView(false)}
              >
                <LayoutGrid size={18} />
              </button>
              <button
                type="button"
                aria-label="List view"
                aria-pressed={listView}
                onClick={() => setListView(true)}
              >
                <List size={20} />
              </button>
            </div>
            <div
              className={
                listView ? 'story-grid public-story-list' : 'writer-grid'
              }
              ref={grid}
            >
              {stories.map((story) => {
                const editable =
                  !preview &&
                  story.public_username === profile.username &&
                  onPinChange
                return listView ? (
                  <StoryCard
                    key={story.id}
                    story={story}
                    onPinChange={editable ? refreshPins : undefined}
                  />
                ) : (
                  <article
                    key={story.id}
                    className="profile-pinned-card public-tile"
                    data-story-id={story.id}
                  >
                    <ProfileTile
                      item={story}
                      title={story.title}
                      showPin={false}
                      emptyCover
                      publishedAt={story.published_at}
                    />
                    {editable ? (
                      <PinControl
                        id={story.id}
                        label={story.title}
                        pinned={!!story.pinned_at}
                        scope="profile"
                        onChange={refreshPins}
                      />
                    ) : story.pinned_at ? (
                      <PinnedStoryMark />
                    ) : null}
                  </article>
                )
              })}
            </div>
            {(page > 0 || more) && (
              <div className="public-pages">
                <button
                  type="button"
                  className="button secondary"
                  disabled={!page}
                  onClick={() => onPageChange((current) => current - 1)}
                >
                  Previous
                </button>
                <span aria-live="polite">Page {page + 1}</span>
                <button
                  type="button"
                  className="button secondary"
                  disabled={!more}
                  onClick={() => onPageChange((current) => current + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </details>
        </div>
      )}
    </div>
  )
}

function ShareProfile({ username }: { username: string }) {
  const [notice, setNotice] = useState('')
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 3500)
    return () => window.clearTimeout(timer)
  }, [notice])
  async function share() {
    const url = new URL(
      '/u/' + encodeURIComponent(username),
      window.location.origin,
    ).href
    if (navigator.share) {
      try {
        await navigator.share({ url })
        return
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setNotice('Link copied')
    } catch {
      setNotice('Copy the link from your address bar.')
    }
  }
  return (
    <>
      <button
        type="button"
        aria-label="Share profile"
        title="Share profile"
        onClick={share}
      >
        <Share2 size={21} />
      </button>
      {notice && (
        <span className="public-share-notice" role="status">
          {notice}
        </span>
      )}
    </>
  )
}

function ProfileDetails({ profile }: { profile: Profile }) {
  const panel = (() => {
    try {
      return validateProfilePanel(profile.public_panel ?? {})
    } catch {
      return null
    }
  })()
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
  const activity = publicRhythmEnabled || live ? rhythmActivity(snapshot) : null
  if (activity)
    return (
      <aside
        className="profile-rhythm profile-rhythm-calendar"
        aria-label="Shared writing rhythm"
      >
        <ActivityHeatmap compact real title={title} activity={activity} />
        {(publicStreaksEnabled || live) &&
          Number.isInteger(count) &&
          count! >= 0 && (
            <small>
              {count} {count === 1 ? 'day' : 'days'} · shared streak
            </small>
          )}
      </aside>
    )
  if (
    (!publicStreaksEnabled && !live) ||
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
