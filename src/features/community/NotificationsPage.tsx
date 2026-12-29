import { useCallback, useEffect, useId, useState } from 'react'
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  MessageCircle,
  Moon,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { avatars } from './communityApi'
import { useAuth } from '../auth/AuthProvider'
import { commentsFeatureEnabled } from './commentsApi'
import { mayReadPrivateActivity } from './CommentsNotifications'
import {
  loadActivityPage,
  markActivityRead,
  unreadActivityCount,
  type ActivityCursor,
  type ActivityNotice,
} from './notificationApi'
import {
  deviceDraftsChangedEvent,
  listDeviceDrafts,
} from '../journal/localDrafts'
import { localDay } from '../journal/journalApi'
import { calculateWritingStreak, WritingDays } from '../dashboard/WritingDays'
import { useCloudWritingDays } from '../dashboard/useCloudWritingDays'
import './comments.css'

function localTime(value: string) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Recently'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function authorLabel(author: ActivityNotice['author']) {
  return author.kind === 'named' ? author.display_name : 'Anonymous'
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

function CommentRow({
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
    <li className="activity-card">
      <button
        type="button"
        className={`activity-row${notice.read_at ? '' : ' is-unread'}`}
        aria-label={`View comment on ${notice.story_title}`}
        aria-describedby={description}
        aria-busy={busy}
        disabled={busy}
        onClick={onOpen}
      >
        <span className="activity-symbol" aria-hidden="true">
          {author.kind === 'named' ? (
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
            {notice.body}
          </span>
          <span className="activity-source">
            <BookOpen size={13} aria-hidden="true" />
            <span dir="auto">{notice.story_title}</span>
          </span>
        </span>
      </button>
    </li>
  )
}

export default function NotificationsPage({
  embedded = false,
}: {
  embedded?: boolean
}) {
  const { client, session } = useAuth()
  const permanent = Boolean(session && !session.user.is_anonymous)
  const accountKey = permanent ? session!.user.id : 'guest'
  return (
    <ActivityPage
      key={accountKey}
      client={client}
      userId={permanent ? session!.user.id : null}
      embedded={embedded}
    />
  )
}

function savedDeviceDates() {
  return listDeviceDrafts()
    .filter((draft) => draft.status === 'saved')
    .map((draft) => draft.entry_date)
}

function ActivityPage({
  client,
  userId,
  embedded,
}: {
  client: ReturnType<typeof useAuth>['client']
  userId: string | null
  embedded: boolean
}) {
  const permanent = userId !== null
  const [weekOffset, setWeekOffset] = useState(0)
  const accountCalendar = useCloudWritingDays(
    client,
    userId,
    weekOffset,
    permanent && Boolean(client && userId),
  )
  const [guestDates, setGuestDates] = useState(() =>
    permanent ? [] : savedDeviceDates(),
  )

  useEffect(() => {
    if (permanent) return
    const refresh = () => setGuestDates(savedDeviceDates())
    window.addEventListener('focus', refresh)
    window.addEventListener('storage', refresh)
    window.addEventListener(deviceDraftsChangedEvent, refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      window.removeEventListener('storage', refresh)
      window.removeEventListener(deviceDraftsChangedEvent, refresh)
    }
  }, [permanent])

  const today = localDay()
  const activeDates = permanent ? accountCalendar.activeDates : guestDates
  const streak = permanent
    ? accountCalendar.streak
    : calculateWritingStreak(guestDates, today)

  return (
    <div
      className={
        embedded ? 'activity-screen activity-embedded' : 'activity-screen'
      }
    >
      {embedded ? (
        <div className="activity-page-top">
          <Link to="/app/notifications">
            Open full page <ChevronRight size={16} aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <ActivityHeading />
      )}
      <WritingDays
        activeDates={activeDates}
        streak={streak}
        calendarState={permanent ? accountCalendar.calendarState : 'ready'}
        weekOffset={weekOffset}
        onWeekChange={setWeekOffset}
      />
      {permanent && commentsFeatureEnabled && client ? (
        <NotificationsForAccount client={client} />
      ) : permanent ? (
        <p role="status">Story activity is unavailable right now.</p>
      ) : null}
    </div>
  )
}

function NotificationsForAccount({
  client,
}: {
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
      if (!notice.read_at) await markActivityRead(client, notice.id)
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
      navigate(
        `/explore/published/${notice.story_id}?comment=${encodeURIComponent(notice.comment_id)}#comments`,
      )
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

  return (
    <section className="activity-page activity-inbox">
      {status === 'ready' && (
        <div className="activity-section-title">
          <h2>Comments</h2>
          {unread !== null && unread > 0 && <span>{unread} unread</span>}
        </div>
      )}
      {status === 'loading' && <p role="status">Checking activity…</p>}
      {status === 'stepup' && (
        <section className="panel">
          <h2>Verify your sign-in</h2>
          <p>Confirm your account session before opening private activity.</p>
          <Link className="button secondary" to="/account">
            Open account security
          </Link>
        </section>
      )}
      {status === 'error' && (
        <section className="panel" role="alert">
          <p>Activity could not be confirmed. Your inbox may be out of date.</p>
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
          <MessageCircle size={19} aria-hidden="true" />
          <p>No story activity yet.</p>
        </section>
      )}
      {status === 'ready' && !!items.length && (
        <ul className="activity-list" aria-label="Story activity">
          {items.map((notice) => (
            <CommentRow
              key={notice.id}
              notice={notice}
              busy={busyId === notice.id}
              onOpen={() => void openNotice(notice)}
            />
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
          {loadingMore ? 'Loading…' : 'Load more'}
        </button>
      )}
    </section>
  )
}
