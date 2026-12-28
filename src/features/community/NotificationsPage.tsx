import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, ChevronRight, Heart } from 'lucide-react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { PageHeading } from '../../components/Shared'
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

export default function NotificationsPage({
  embedded = false,
}: {
  embedded?: boolean
}) {
  const { client, session } = useAuth()
  const permanent = Boolean(session && !session.user.is_anonymous)
  const accountKey = permanent ? session!.user.id : 'guest'
  if (!permanent) return <Navigate replace to="/" />
  if (!commentsFeatureEnabled || !client) {
    return (
      <main className="page activity-page">
        <PageHeading eyebrow="Your activity" title="Activity" />
        <p role="status">Activity is unavailable right now.</p>
      </main>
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

function NotificationsForAccount({
  client,
  embedded,
}: {
  embedded: boolean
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

  async function setRead(notice: ActivityNotice) {
    if (busyId) return
    setBusyId(notice.id)
    try {
      await markActivityRead(client, notice.id)
      setItems((current) =>
        current.map((item) =>
          item.id === notice.id
            ? { ...item, read_at: item.read_at ?? new Date().toISOString() }
            : item,
        ),
      )
      setUnread((current) =>
        current === null
          ? current
          : Math.max(0, current - (notice.read_at ? 0 : 1)),
      )
    } catch {
      setStatus('error')
    } finally {
      setBusyId(null)
    }
  }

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

  const Container = embedded ? 'section' : 'main'
  return (
    <Container className="page activity-page">
      <div className="activity-page-top">
        {embedded ? (
          <Link to="/app/notifications">
            Open full page <ChevronRight size={16} aria-hidden="true" />
          </Link>
        ) : (
          <Link to="/" aria-label="Back to Home">
            <ArrowLeft size={18} aria-hidden="true" /> Home
          </Link>
        )}
      </div>
      {!embedded && (
        <PageHeading eyebrow="Your published stories" title="Activity" />
      )}
      {unread !== null && unread > 0 && (
        <p className="activity-unread-summary">
          <Heart size={15} aria-hidden="true" /> {unread} unread
        </p>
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
          <Heart size={24} aria-hidden="true" />
          <p>No story activity yet.</p>
        </section>
      )}
      {status === 'ready' && !!items.length && (
        <div className="activity-feed" aria-label="Story activity">
          {items.map((notice) => (
            <article
              className={`activity-card${notice.read_at ? '' : ' is-unread'}`}
              key={notice.id}
            >
              <div className="activity-card-head">
                <span className="activity-story-label">
                  On <strong>{notice.story_title}</strong>
                </span>
                {!notice.read_at && (
                  <span className="activity-unread-dot" aria-label="Unread" />
                )}
              </div>
              <p className="activity-comment">“{notice.body}”</p>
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
                {!notice.read_at && (
                  <button
                    type="button"
                    className="text-link"
                    disabled={busyId === notice.id}
                    onClick={() => void setRead(notice)}
                  >
                    Mark read
                  </button>
                )}
                <button
                  type="button"
                  className="button secondary"
                  disabled={busyId === notice.id}
                  onClick={() => void openNotice(notice)}
                >
                  Open conversation{' '}
                  <ChevronRight size={15} aria-hidden="true" />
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
    </Container>
  )
}
