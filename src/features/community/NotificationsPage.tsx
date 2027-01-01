import { useCallback, useEffect, useId, useState } from 'react'
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Heart,
  MessageCircle,
  Moon,
  UserPlus,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { avatars, communityEnabled } from './communityApi'
import { useAuth } from '../auth/AuthProvider'
import { mayReadPrivateActivity } from './CommentsNotifications'
import {
  loadActivityPage,
  markActivityRead,
  unreadActivityCount,
  loadFollowingPage,
  type ActivityCursor,
  type ActivityNotice,
  type FollowingCursor,
  type FollowingWriter,
} from './notificationApi'
import {
  deviceDraftsChangedEvent,
  listDeviceDrafts,
} from '../journal/localDrafts'
import { localDay } from '../journal/journalApi'
import { calculateWritingStreak, WritingDays } from '../dashboard/WritingDays'
import { useCloudWritingDays } from '../dashboard/useCloudWritingDays'
import './comments.css'
import '../explore/following.css'

function localTime(value: string) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Recently'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function authorLabel(author: ActivityNotice['author']) {
  return author.kind === 'named' ? author.display_name : author.label
}

const shortDate = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
})
const shortTime = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
})

function ActivityHeading() {
  return (
    <header className="activity-heading">
      <Link to="/" aria-label="Back to Home">
        <ArrowLeft size={20} aria-hidden="true" />
      </Link>
      <h1>Activity</h1>
    </header>
  )
}

function ActivityRow({
  notice,
  busy,
  onOpen,
}: {
  notice: ActivityNotice
  busy: boolean
  onOpen: () => void
}) {
  const description = useId()
  const { author } = notice
  const date = new Date(notice.created_at)
  const timestamp = localTime(notice.created_at)
  const label = !Number.isFinite(date.getTime())
    ? timestamp
    : localDay(date) === localDay()
      ? shortTime.format(date)
      : date.getFullYear() === new Date().getFullYear()
        ? shortDate.format(date)
        : date.toLocaleDateString()

  return (
    <li>
      <button
        type="button"
        className={`activity-row${notice.read_at ? '' : ' is-unread'}`}
        aria-label={
          notice.kind === 'comment'
            ? `View comment on ${notice.story_title ?? 'story'}`
            : notice.kind === 'like'
              ? `View story ${notice.story_title ?? ''}`
              : notice.author.kind === 'named'
                ? `View profile @${notice.author.username}`
                : 'View activity from a reader'
        }
        aria-describedby={description}
        aria-busy={busy}
        disabled={busy}
        onClick={onOpen}
      >
        <span className="activity-symbol" aria-hidden="true">
          {notice.kind === 'follow' ? (
            author.kind === 'named' ? (
              (avatars[author.avatar] ?? <UserPlus size={17} />)
            ) : (
              <Moon size={17} />
            )
          ) : author.kind === 'named' ? (
            (avatars[author.avatar] ?? '✧')
          ) : (
            <Moon size={17} />
          )}
        </span>
        <span id={description} className="activity-details">
          <span className="activity-byline">
            <strong dir="auto">{authorLabel(author)}</strong>
            {author.kind === 'named' && (
              <span dir="ltr">@{author.username}</span>
            )}
            <time
              dateTime={notice.created_at}
              title={timestamp}
              aria-label={timestamp}
            >
              {label}
            </time>
            {!notice.read_at && (
              <span className="activity-unread-dot">
                <span className="sr-only">Unread</span>
              </span>
            )}
          </span>
          <span className="activity-excerpt" dir="auto">
            {notice.kind === 'comment'
              ? notice.body
              : notice.kind === 'like'
                ? 'Liked your story.'
                : 'Started following you.'}
          </span>
          {notice.story_title && (
            <span className="activity-source">
              <BookOpen size={13} aria-hidden="true" />
              <span dir="auto">{notice.story_title}</span>
            </span>
          )}
        </span>
      </button>
    </li>
  )
}

function useMobileActivityLayout() {
  const matchesMobile = () =>
    typeof window !== 'undefined' &&
    window.matchMedia?.('(max-width: 767px)').matches === true
  const [mobile, setMobile] = useState(matchesMobile)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(max-width: 767px)')
    const update = () => setMobile(query.matches)
    query.addEventListener?.('change', update)
    return () => query.removeEventListener?.('change', update)
  }, [])

  return mobile
}

export default function NotificationsPage({
  embedded = false,
}: {
  embedded?: boolean
}) {
  const { client, session } = useAuth()
  const permanent = Boolean(session && !session.user.is_anonymous)
  const accountKey = permanent ? session!.user.id : 'guest'
  const mobile = useMobileActivityLayout()

  if (mobile) {
    return (
      <MobileActivityPage
        key={accountKey}
        client={client}
        userId={permanent ? session!.user.id : null}
        permanent={permanent}
      />
    )
  }
  if (!permanent) {
    return (
      <div className="activity-screen">
        <ActivityHeading />
        <div className="activity-section-title">
          <h2>Activity</h2>
        </div>
        <section className="activity-empty">
          <MessageCircle size={19} aria-hidden="true" />
          <p>No story activity yet.</p>
        </section>
      </div>
    )
  }
  if (!communityEnabled || !client) {
    return (
      <div className="activity-screen">
        <ActivityHeading />
        <p role="status">Activity is unavailable right now.</p>
      </div>
    )
  }
  return (
    <NotificationsForAccount
      key={accountKey}
      client={client}
      embedded={embedded}
    />
  )
}

function MobileActivityPage({
  client,
  userId,
  permanent,
}: {
  client: ReturnType<typeof useAuth>['client']
  userId: string | null
  permanent: boolean
}) {
  const [weekOffset, setWeekOffset] = useState(0)
  const accountCalendar = useCloudWritingDays(
    client,
    userId,
    weekOffset,
    permanent && Boolean(client && userId),
  )
  const [guestDates, setGuestDates] = useState(() =>
    listDeviceDrafts()
      .filter((draft) => draft.status === 'saved')
      .map((draft) => draft.entry_date),
  )

  useEffect(() => {
    if (permanent) return
    const refresh = () =>
      setGuestDates(
        listDeviceDrafts()
          .filter((draft) => draft.status === 'saved')
          .map((draft) => draft.entry_date),
      )
    window.addEventListener('focus', refresh)
    window.addEventListener('storage', refresh)
    window.addEventListener(deviceDraftsChangedEvent, refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      window.removeEventListener('storage', refresh)
      window.removeEventListener(deviceDraftsChangedEvent, refresh)
    }
  }, [permanent])

  const today = accountCalendar.today
  const activeDates = permanent ? accountCalendar.activeDates : guestDates
  const streak = permanent
    ? accountCalendar.streak
    : calculateWritingStreak(guestDates, today)

  return (
    <div className="activity-screen">
      <ActivityHeading />
      <WritingDays
        activeDates={activeDates}
        streak={streak}
        calendarState={permanent ? accountCalendar.calendarState : 'ready'}
        weekOffset={weekOffset}
        onWeekChange={setWeekOffset}
      />
      {permanent && communityEnabled && client ? (
        <NotificationsForAccount client={client} embedded={false} mobile />
      ) : permanent ? (
        <p className="activity-mobile-note" role="status">
          Story activity is unavailable right now.
        </p>
      ) : (
        <>
          <div className="activity-section-title">
            <h2>Activity</h2>
          </div>
          <section className="activity-empty">
            <MessageCircle size={19} aria-hidden="true" />
            <p>No story activity yet.</p>
          </section>
        </>
      )}
    </div>
  )
}

function NotificationsForAccount({
  client,
  embedded,
  mobile = false,
}: {
  embedded: boolean
  mobile?: boolean
  client: NonNullable<ReturnType<typeof useAuth>['client']>
}) {
  const navigate = useNavigate()
  const [items, setItems] = useState<ActivityNotice[]>([])
  const [cursor, setCursor] = useState<ActivityCursor>(null)
  const [hasMore, setHasMore] = useState(false)
  const [unread, setUnread] = useState<number | null>(null)
  const [status, setStatus] = useState<
    'loading' | 'ready' | 'error' | 'stepup'
  >('loading')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [view, setView] = useState<'activity' | 'following'>('activity')

  const loadFirst = useCallback(async () => {
    setStatus('loading')
    try {
      if (!(await mayReadPrivateActivity(client))) {
        setStatus('stepup')
        return
      }
      const [page, count] = await Promise.all([
        loadActivityPage(client),
        unreadActivityCount(client),
      ])
      setItems(page.items)
      setCursor(page.next_cursor)
      setHasMore(page.has_more)
      setUnread(count)
      setStatus('ready')
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? error.code
          : ''
      setStatus(code === '42501' ? 'stepup' : 'error')
    }
  }, [client])

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (active) void loadFirst()
    })
    return () => {
      active = false
    }
  }, [loadFirst])

  async function openNotice(notice: ActivityNotice) {
    if (busyId) return
    setBusyId(notice.id)
    try {
      if (!notice.read_at)
        await markActivityRead(client, notice.id, notice.kind)
      setItems((current) =>
        current.map((item) =>
          item.id === notice.id
            ? { ...item, read_at: item.read_at ?? new Date().toISOString() }
            : item,
        ),
      )
      if (!notice.read_at)
        setUnread((current) =>
          current === null ? current : Math.max(0, current - 1),
        )
      if (notice.kind === 'comment' && notice.comment_id)
        navigate(
          `/explore/published/${notice.story_id}?comment=${encodeURIComponent(notice.comment_id)}#comments`,
        )
      else if (notice.kind === 'like' && notice.story_id)
        navigate(`/explore/published/${notice.story_id}`)
      else if (notice.author.kind === 'named')
        navigate(`/u/${encodeURIComponent(notice.author.username)}`)
    } catch {
      setStatus('error')
    } finally {
      setBusyId(null)
    }
  }

  async function loadMore() {
    if (!cursor || loadingMore) return
    setLoadingMore(true)
    try {
      const page = await loadActivityPage(client, cursor)
      setItems((current) => [
        ...current,
        ...page.items.filter(
          (next) => !current.some((old) => old.id === next.id),
        ),
      ])
      setCursor(page.next_cursor)
      setHasMore(page.has_more)
    } catch {
      setStatus('error')
    } finally {
      setLoadingMore(false)
    }
  }

  const Container = embedded || mobile ? 'section' : 'div'
  return (
    <Container
      className={
        embedded
          ? 'page activity-page'
          : mobile
            ? 'activity-inbox'
            : 'activity-screen'
      }
    >
      {embedded ? (
        <div className="activity-page-top">
          <Link to="/app/notifications">
            Open full page <ChevronRight size={16} aria-hidden="true" />
          </Link>
        </div>
      ) : (
        !mobile && <ActivityHeading />
      )}
      {embedded && unread !== null && unread > 0 && (
        <p className="activity-unread-summary">
          <Heart size={15} aria-hidden="true" /> {unread} unread
        </p>
      )}
      <div className="activity-tabs" role="tablist" aria-label="Activity views">
        <button
          type="button"
          role="tab"
          id="activity-tab-activity"
          aria-controls="activity-panel"
          aria-selected={view === 'activity'}
          className={view === 'activity' ? 'is-active' : ''}
          onClick={() => setView('activity')}
        >
          Activity
        </button>
        <button
          type="button"
          role="tab"
          id="activity-tab-following"
          aria-controls="following-panel"
          aria-selected={view === 'following'}
          className={view === 'following' ? 'is-active' : ''}
          onClick={() => setView('following')}
        >
          Following
        </button>
      </div>
      {view === 'following' ? (
        <FollowingList client={client} />
      ) : (
        <div
          role="tabpanel"
          id="activity-panel"
          aria-labelledby="activity-tab-activity"
        >
          {!embedded && status === 'ready' && (
            <div className="activity-section-title">
              <h2>Activity</h2>
              {unread !== null && unread > 0 && <span>{unread} unread</span>}
            </div>
          )}
          {status === 'loading' && <p role="status">Checking activity…</p>}
          {status === 'stepup' && (
            <section className="panel">
              <h2>Verify your sign-in</h2>
              <p>
                Confirm your account session before opening private activity.
              </p>
              <Link className="button secondary" to="/account">
                Open account security
              </Link>
            </section>
          )}
          {status === 'error' && (
            <section className="panel" role="alert">
              <p>
                Activity could not be confirmed. Your inbox may be out of date.
              </p>
              <button
                className="button secondary"
                type="button"
                onClick={() => void loadFirst()}
              >
                Try again
              </button>
            </section>
          )}
          {status === 'ready' && !items.length && (
            <section className="activity-empty">
              {embedded ? (
                <Heart size={24} aria-hidden="true" />
              ) : (
                <MessageCircle size={19} aria-hidden="true" />
              )}
              <p>No story activity yet.</p>
            </section>
          )}
          {status === 'ready' && !!items.length && !embedded && (
            <ul className="activity-list" aria-label="Story activity">
              {items.map((notice) => (
                <ActivityRow
                  key={notice.id}
                  notice={notice}
                  busy={busyId === notice.id}
                  onOpen={() => void openNotice(notice)}
                />
              ))}
            </ul>
          )}
          {status === 'ready' && !!items.length && embedded && (
            <div className="activity-feed" aria-label="Story activity">
              {items.map((notice) => (
                <article
                  className={`activity-card${notice.read_at ? '' : ' is-unread'}`}
                  key={notice.id}
                >
                  <div className="activity-card-head">
                    <span className="activity-story-label">
                      {notice.story_title ? (
                        <>
                          On <strong>{notice.story_title}</strong>
                        </>
                      ) : notice.kind === 'follow' ? (
                        'New follower'
                      ) : (
                        'Story activity'
                      )}
                    </span>
                    {!notice.read_at && (
                      <span
                        className="activity-unread-dot"
                        aria-label="Unread"
                      />
                    )}
                  </div>
                  <p className="activity-comment">
                    {notice.kind === 'comment'
                      ? `“${notice.body ?? ''}”`
                      : notice.kind === 'like'
                        ? 'Liked your story.'
                        : 'Started following you.'}
                  </p>
                  <div className="activity-comment-meta">
                    <strong>{authorLabel(notice.author)}</strong>
                    <time dateTime={notice.created_at}>
                      {localTime(notice.created_at)}
                    </time>
                  </div>
                  {notice.author.kind === 'named' && (
                    <span className="activity-username">
                      @{notice.author.username}
                    </span>
                  )}
                  <div className="activity-card-actions">
                    <button
                      type="button"
                      className="activity-card-open"
                      aria-label={
                        notice.kind === 'comment'
                          ? `View comment on ${notice.story_title ?? 'story'}`
                          : notice.kind === 'like'
                            ? `View story ${notice.story_title ?? ''}`
                            : notice.author.kind === 'named'
                              ? `View profile @${notice.author.username}`
                              : 'View activity from a reader'
                      }
                      title={
                        notice.kind === 'comment'
                          ? 'View comment'
                          : notice.kind === 'like'
                            ? 'View story'
                            : 'View profile'
                      }
                      disabled={busyId === notice.id}
                      onClick={() => void openNotice(notice)}
                    >
                      <ChevronRight size={17} aria-hidden="true" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
          {status === 'ready' && hasMore && (
            <button
              className="button secondary activity-load-more"
              type="button"
              disabled={loadingMore}
              onClick={() => void loadMore()}
            >
              {loadingMore ? 'Loading…' : 'Load more'}
            </button>
          )}
        </div>
      )}
    </Container>
  )
}

function FollowingList({
  client,
}: {
  client: NonNullable<ReturnType<typeof useAuth>['client']>
}) {
  const [items, setItems] = useState<FollowingWriter[]>([])
  const [cursor, setCursor] = useState<FollowingCursor>(null)
  const [status, setStatus] = useState<
    'loading' | 'ready' | 'error' | 'stepup'
  >('loading')
  const [loadingMore, setLoadingMore] = useState(false)
  const [busyUsername, setBusyUsername] = useState<string | null>(null)
  const [hasMore, setHasMore] = useState(false)

  const loadFirst = useCallback(async () => {
    setStatus('loading')
    try {
      if (!(await mayReadPrivateActivity(client))) {
        setStatus('stepup')
        return
      }
      const page = await loadFollowingPage(client)
      setItems(page.items)
      setCursor(page.next_cursor)
      setHasMore(page.has_more)
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }, [client])

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (active) void loadFirst()
    })
    return () => {
      active = false
    }
  }, [loadFirst])

  async function unfollow(writer: FollowingWriter) {
    if (busyUsername) return
    setBusyUsername(writer.username)
    try {
      const { data, error } = await client.rpc('dd_writer_follow', {
        handle: writer.username,
        enabled: false,
      })
      if (error || data !== false) throw new Error('Unfollow was not confirmed')
      setItems((current) =>
        current.filter((item) => item.username !== writer.username),
      )
      window.dispatchEvent(
        new CustomEvent('deardaily:reader-action', {
          detail: { kind: 'follow', target: writer.username, enabled: false },
        }),
      )
    } catch {
      setStatus('error')
    } finally {
      setBusyUsername(null)
    }
  }

  async function loadMore() {
    if (!cursor || loadingMore || busyUsername) return
    setLoadingMore(true)
    try {
      const page = await loadFollowingPage(client, cursor)
      setItems((current) => {
        const present = new Set(current.map((item) => item.username))
        return [
          ...current,
          ...page.items.filter((item) => !present.has(item.username)),
        ]
      })
      setCursor(page.next_cursor)
      setHasMore(page.has_more)
    } catch {
      setStatus('error')
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <section
      role="tabpanel"
      id="following-panel"
      aria-labelledby="activity-tab-following"
      className="activity-following"
    >
      {status === 'loading' && (
        <p role="status">Loading the writers you follow…</p>
      )}
      {status === 'stepup' && (
        <section className="panel">
          <h2>Verify your sign-in</h2>
          <p>
            Confirm your account session before opening your private following
            list.
          </p>
          <Link className="button secondary" to="/account">
            Open account security
          </Link>
        </section>
      )}
      {status === 'error' && (
        <section className="panel" role="alert">
          <p>Your following list could not be confirmed.</p>
          <button
            className="button secondary"
            type="button"
            onClick={() => void loadFirst()}
          >
            Try again
          </button>
        </section>
      )}
      {status === 'ready' && items.length === 0 && (
        <section className="activity-empty">
          <UserPlus size={19} aria-hidden="true" />
          <h2>No writers followed yet</h2>
          <p>Follow a writer to keep their newest public stories close.</p>
          <Link className="button secondary" to="/explore">
            Explore stories
          </Link>
        </section>
      )}
      {status === 'ready' && items.length > 0 && (
        <ul className="following-list" aria-label="Writers you follow">
          {items.map((writer) => (
            <li key={writer.username}>
              <Link
                className="following-profile"
                to={`/u/${encodeURIComponent(writer.username)}`}
              >
                <span className="following-avatar" aria-hidden="true">
                  {avatars[writer.avatar] ?? '✧'}
                </span>
                <span className="following-name">
                  <strong dir="auto">{writer.display_name}</strong>
                  <small dir="ltr">@{writer.username}</small>
                </span>
              </Link>
              <button
                className="button secondary following-unfollow"
                type="button"
                aria-label={`Unfollow @${writer.username}`}
                title="Following"
                disabled={busyUsername !== null || loadingMore}
                aria-busy={busyUsername === writer.username}
                onClick={() => void unfollow(writer)}
              >
                {busyUsername === writer.username ? 'Updating…' : 'Following'}
              </button>
            </li>
          ))}
        </ul>
      )}
      {status === 'ready' && hasMore && (
        <button
          className="button secondary activity-load-more"
          type="button"
          disabled={loadingMore}
          onClick={() => void loadMore()}
        >
          {loadingMore ? 'Loading…' : 'Load more writers'}
        </button>
      )}
    </section>
  )
}
