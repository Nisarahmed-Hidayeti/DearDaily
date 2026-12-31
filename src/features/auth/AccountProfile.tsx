import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CalendarDays,
  ChartNoAxesColumn,
  Feather,
  Globe2,
  Grid3X3,
  Link2,
  LockKeyhole,
  PenLine,
  Settings,
  SquarePen,
} from 'lucide-react'
import { useAuth } from './AuthProvider'
import { studioPolishEnabled } from '../rich-editor/studioPolish'
import {
  avatars,
  communityEnabled,
  myProfile,
  storyPage,
  type PublicProfile,
  type CommunityStory,
} from '../community/communityApi'
import {
  ownImages,
  profileImagesEnabled,
  type ProfileImages,
} from '../profile-images/api'
import { ProfileImage } from '../profile-images/ProfileImage'
import { photographicCovers } from '../rich-editor/covers'
import { ProfileTile } from '../community/ProfileTile'
import { StreakBadge } from '../dashboard/StreakBadge'
import { useCloudWritingDays } from '../dashboard/useCloudWritingDays'
import { weekStart } from '../dashboard/writingWeek'
import ActivityHeatmap from '../dashboard/ActivityHeatmap'
import { shiftDay } from '../journal/writingStreak'
import {
  entryTitle,
  journalEnabled,
  readJournalOverview,
  readJournalPage,
  type EntrySummary,
} from '../journal/journalApi'

type Overview = Awaited<ReturnType<typeof readJournalOverview>>
type Section = 'journal' | 'stories' | 'activity'
const numbers = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 1,
})

export default function AccountProfile({
  name,
  openSettings,
}: {
  name: string
  openSettings: () => void
}) {
  const { client, session } = useAuth()
  const user = session!.user
  const [profile, setProfile] = useState<PublicProfile | null>()
  const [photos, setPhotos] = useState<ProfileImages>()
  const [overview, setOverview] = useState<Overview>()
  const [section, setSection] = useState<Section>(
    journalEnabled ? 'journal' : 'stories',
  )
  const [week, setWeek] = useState(0)
  const [attempt, retry] = useState(0)
  const [error, setError] = useState(false)
  const { today, activeDates, streak, calendarState } = useCloudWritingDays(
    client,
    user.id,
    week,
    journalEnabled,
    attempt,
  )
  const start = weekStart(today, -11)

  useEffect(() => {
    if (!client) return
    let active = true
    const failed = () => {
      if (active) setError(true)
    }
    if (communityEnabled)
      void myProfile(client).then((value) => {
        if (active) setProfile(value)
      }, failed)
    if (profileImagesEnabled)
      void ownImages(client).then((value) => {
        if (active) setPhotos(value)
      }, failed)
    if (journalEnabled)
      void readJournalOverview(client, start, shiftDay(start, 83)).then(
        (value) => {
          if (active) setOverview(value)
        },
        failed,
      )
    return () => {
      active = false
    }
  }, [client, attempt, start])

  const displayName = profile?.display_name || name || 'DearDaily writer'
  const banner =
    photographicCovers.find((item) => item.id === profile?.cover_id)?.src ??
    '/covers/misty-reflection.jpg'
  const publicPath = profile?.visible
    ? '/u/' + encodeURIComponent(profile.username)
    : null
  const website = studioPolishEnabled && profile?.public_panel?.link
  const joined = new Date(user.created_at).toLocaleDateString(undefined, {
    month: 'short',
    year: 'numeric',
  })
  return (
    <div className="writer-profile">
      <header className="writer-top">
        {!publicPath && <LockKeyhole size={16} aria-label="Private profile" />}
        <span>{profile?.username ? '@' + profile.username : 'My profile'}</span>
        <button
          type="button"
          onClick={openSettings}
          aria-label="Account settings"
          title="Settings"
          aria-haspopup="dialog"
        >
          <Settings size={23} />
        </button>
      </header>
      <div className="writer-banner">
        <ProfileImage
          asset={photos?.banner_asset}
          position={photos?.banner_position}
          fallback={<img src={banner} alt="" className="writer-landscape" />}
          alt="Your banner"
        />
      </div>
      <div className="writer-summary">
        <div className="writer-avatar">
          <ProfileImage
            asset={photos?.avatar_asset}
            alt="Your profile photo"
            fallback={
              (profile && avatars[profile.avatar]) ||
              name.trim().charAt(0).toUpperCase() ||
              '✧'
            }
          />
        </div>
        {journalEnabled && (
          <div
            className="writer-stats"
            aria-label="Your private writing statistics"
          >
            <div>
              <strong title={overview?.total.toLocaleString()}>
                {overview ? numbers.format(overview.total) : '—'}
              </strong>
              Entries
            </div>
            <div>
              <strong title={overview?.words.toLocaleString()}>
                {overview ? numbers.format(overview.words) : '—'}
              </strong>
              Words
            </div>
            <div>
              {calendarState !== 'ready' && week === 0 ? (
                <strong>—</strong>
              ) : (
                <StreakBadge
                  activeDates={activeDates}
                  today={today}
                  count={streak}
                  workspace={user.id}
                  calendarState={calendarState}
                  weekOffset={week}
                  onWeekChange={setWeek}
                />
              )}
              Streak
            </div>
          </div>
        )}
      </div>
      <div className="writer-bio">
        <h1>{displayName}</h1>
        {profile?.bio && <p>{profile.bio}</p>}
        <div className="writer-meta">
          <span>
            <CalendarDays size={14} />
            Joined {joined}
          </span>
          {website && (
            <a href={website} target="_blank" rel="noopener noreferrer">
              <Link2 size={15} />
              {new URL(website).hostname}
            </a>
          )}
        </div>
      </div>
      <div className="writer-actions">
        {communityEnabled ? (
          <Link to="/account/public-profile">
            <PenLine size={16} />
            {profile === null ? 'Set up profile' : 'Edit profile'}
          </Link>
        ) : (
          <button onClick={openSettings}>
            <PenLine size={16} />
            Edit profile
          </button>
        )}
        {publicPath ? (
          <Link to={publicPath}>
            <Globe2 size={16} />
            View public profile
          </Link>
        ) : (
          <Link to="/app/write">
            <SquarePen size={16} />
            New entry
          </Link>
        )}
      </div>
      {(error || (journalEnabled && calendarState === 'error')) && (
        <p className="writer-alert" role="alert">
          Some profile details couldn’t load.{' '}
          <button
            onClick={() => {
              setError(false)
              retry((n) => n + 1)
            }}
          >
            Retry
          </button>
        </p>
      )}
      {(journalEnabled || communityEnabled) && (
        <>
          <div className="writer-tabs" role="group" aria-label="Your writing">
            {journalEnabled && (
              <button
                aria-pressed={section === 'journal'}
                onClick={() => setSection('journal')}
              >
                <LockKeyhole />
                Journal
              </button>
            )}
            {communityEnabled && (
              <button
                aria-pressed={section === 'stories'}
                onClick={() => setSection('stories')}
              >
                <Grid3X3 />
                Stories
              </button>
            )}
            {journalEnabled && (
              <button
                aria-pressed={section === 'activity'}
                onClick={() => setSection('activity')}
              >
                <ChartNoAxesColumn />
                Activity
              </button>
            )}
          </div>
          {section === 'activity' ? (
            !overview ? (
              !error && <p className="writer-more">Loading activity…</p>
            ) : (
              <ActivityHeatmap
                real
                title="Writing activity"
                activity={Array.from({ length: 84 }, (_, index) => {
                  const date = shiftDay(start, index)
                  const count = overview.activity[date] ?? 0
                  return { date, minutes: count, level: Math.min(4, count) }
                })}
              />
            )
          ) : (
            <WritingGrid
              key={section}
              journal={section === 'journal'}
              profile={profile}
              failed={error}
            />
          )}
        </>
      )}
    </div>
  )
}

function WritingGrid({
  journal,
  profile,
  failed,
}: {
  journal: boolean
  profile?: PublicProfile | null
  failed: boolean
}) {
  const { client } = useAuth()
  const [items, setItems] = useState<(EntrySummary | CommunityStory)[]>()
  const [error, setError] = useState(false)
  const [attempt, retry] = useState(0)
  const username =
    journal || profile === null || profile?.visible === false
      ? null
      : profile?.username
  useEffect(() => {
    if (!client || username === undefined) return
    let active = true
    const load = async () => {
      if (journal)
        return (
          await readJournalPage(client, {
            search: '',
            mood: null,
            date: null,
            order: 'newest',
            after: null,
          })
        ).rows
      if (!username) return []
      return (await storyPage(client, { username })).stories
    }
    void load().then(
      (rows) => {
        if (active) setItems(rows)
      },
      () => {
        if (active) setError(true)
      },
    )
    return () => {
      active = false
    }
  }, [client, journal, username, attempt])

  if (error)
    return (
      <p className="writer-alert" role="alert">
        Couldn’t load your writing.{' '}
        <button
          onClick={() => {
            setError(false)
            retry((n) => n + 1)
          }}
        >
          Retry
        </button>
      </p>
    )
  if (!items)
    return !journal && failed ? null : (
      <div
        className="writer-grid"
        aria-label="Loading writing"
        aria-busy="true"
      >
        {Array.from({ length: 6 }, (_, n) => (
          <span key={n} />
        ))}
      </div>
    )
  return (
    <>
      {items.length ? (
        <div className="writer-grid">
          {items.map((item) => {
            const title =
              journal && 'entry_date' in item
                ? entryTitle(item.title, item.entry_date)
                : item.title
            return (
              <ProfileTile
                key={item.id}
                item={item}
                title={title}
                journal={journal}
              />
            )
          })}
        </div>
      ) : (
        <div className="writer-empty">
          <Feather size={30} />
          <h2>{journal ? 'Your first entry' : 'No stories on your profile'}</h2>
          {journal ? (
            <Link to="/app/write">Write today</Link>
          ) : (
            <p>Stories you publish with your byline appear here.</p>
          )}
        </div>
      )}
      <Link
        className="writer-more"
        to={journal ? '/app/journal' : '/app/published'}
      >
        {journal ? 'Open full journal' : 'Manage published stories'}
      </Link>
    </>
  )
}
