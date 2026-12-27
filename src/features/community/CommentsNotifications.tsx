import { useCallback, useEffect, useRef, useState } from 'react'
import { Heart } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { commentsFeatureEnabled } from './commentsApi'
import './comments.css'

type Notice = {
  id: string
  story_id: string
  story_title: string
  created_at: string
  read_at: string | null
}

export default function CommentsNotifications({
  onNavigate,
}: {
  onNavigate?: () => void
}) {
  const { session: outerSession } = useAuth()
  const accountKey = outerSession
    ? `${outerSession.user.id}:${outerSession.user.is_anonymous ? 'temporary' : 'permanent'}`
    : 'guest'
  return <CommentsNotificationsForAccount key={accountKey} onNavigate={onNavigate} />
}

function CommentsNotificationsForAccount({
  onNavigate,
}: {
  onNavigate?: () => void
}) {
  const { client, session } = useAuth()
  const navigate = useNavigate()
  const [notices, setNotices] = useState<Notice[]>([])
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(false)
  const [stepUpRequired, setStepUpRequired] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const permanent = Boolean(session && !session.user.is_anonymous)

  const refresh = useCallback(async () => {
    if (!client || !permanent) return
    setLoading(true)
    try {
      const assurance = await client.auth.mfa.getAuthenticatorAssuranceLevel()
      if (assurance.error || !assurance.data) throw Error()
      const factors =
        assurance.data.currentLevel === 'aal1'
          ? await client.auth.mfa.listFactors()
          : null
      if (factors?.error) throw factors.error
      const hasVerifiedFactor = factors?.data
        ? [
            ...factors.data.totp,
            ...factors.data.phone,
            ...factors.data.webauthn,
            ...factors.data.recovery_code,
          ].some((factor) => factor.status === 'verified')
        : false
      if (assurance.data.currentLevel === 'aal1' && hasVerifiedFactor) {
        setNotices([])
        setStepUpRequired(true)
        setStatus('Verify your sign-in to open account notifications.')
        return
      }
      setStepUpRequired(false)
      const { data, error } = await client.rpc('dd_my_comment_notifications', {
        p_limit: 20,
      })
      if (error || !Array.isArray(data)) throw Error()
      setNotices(data as Notice[])
      setStatus('')
    } catch (error) {
      const stepUp =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === '42501'
      setStepUpRequired(stepUp)
      setStatus(
        stepUp
          ? 'Verify your sign-in to open account notifications.'
          : 'Notifications could not be confirmed. Reconnect to retry.',
      )
    } finally {
      setLoading(false)
    }
  }, [client, permanent])

  useEffect(() => {
    if (!commentsFeatureEnabled || !permanent) return
    queueMicrotask(() => void refresh())
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [permanent, refresh])

  const unread = notices.filter((notice) => !notice.read_at).length

  useEffect(() => {
    if (!open || !commentsFeatureEnabled || !permanent) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      triggerRef.current?.focus()
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [open, permanent])

  if (!commentsFeatureEnabled || !permanent || !client) return null

  async function openNotice(notice: Notice) {
    if (!client) return
    setLoading(true)
    setStatus('')
    try {
      const fresh = await client.rpc('dd_my_comment_notifications', { p_limit: 20 })
      if (fresh.error || !Array.isArray(fresh.data)) throw Error()
      setNotices(fresh.data as Notice[])
      const current = (fresh.data as Notice[]).find((item) => item.id === notice.id)
      if (!current) {
        setStatus('That conversation is no longer available.')
        return
      }
      if (!current.read_at) {
        const marked = await client.rpc('dd_mark_comment_notification_read', {
          p_notification_id: current.id,
        })
        if (marked.error) throw Error()
      }
      setNotices((items) => items.map((item) => item.id === current.id
        ? { ...item, read_at: current.read_at ?? new Date().toISOString() }
        : item,
      ))
      setOpen(false)
      onNavigate?.()
      navigate(`/explore/published/${current.story_id}`)
    } catch {
      setStatus('The notification could not be confirmed. Reconnect and retry.')
    } finally {
      setLoading(false)
    }
  }

  async function markNoticeRead(notice: Notice) {
    if (!client || loading) return
    setLoading(true)
    setStatus('')
    try {
      const fresh = await client.rpc('dd_my_comment_notifications', { p_limit: 20 })
      if (fresh.error || !Array.isArray(fresh.data)) throw Error()
      const current = (fresh.data as Notice[]).find((item) => item.id === notice.id)
      if (!current) {
        setNotices((items) => items.filter((item) => item.id !== notice.id))
        setStatus('That conversation is no longer available.')
        return
      }
      if (!current.read_at) {
        const marked = await client.rpc('dd_mark_comment_notification_read', {
          p_notification_id: current.id,
        })
        if (marked.error) throw Error()
      }
      setNotices((items) => items.map((item) => item.id === current.id
        ? { ...item, read_at: current.read_at ?? new Date().toISOString() }
        : item,
      ))
      setStatus('Marked as read.')
    } catch {
      setStatus('The notification could not be confirmed. Reconnect and retry.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="home-activity" ref={rootRef}>
      <button
        ref={triggerRef}
        className="home-activity-trigger"
        type="button"
        aria-label={unread ? 'Activity, ' + unread + ' unread' : 'Activity'}
        title="Activity"
        aria-expanded={open}
        aria-controls="home-activity-list"
        onClick={() => {
          const next = !open
          setOpen(next)
          if (next) void refresh()
        }}
      >
        <Heart size={19} aria-hidden="true" />
        {unread > 0 && <span className="home-activity-unread" aria-hidden="true" />}
      </button>
      {open && (
        <div
          id="home-activity-list"
          className="home-activity-list"
          role="region"
          aria-label="Activity"
        >
          {loading ? (
            <p role="status">Checking notifications…</p>
          ) : status ? (
            <p role="status">{status}</p>
          ) : null}
          {stepUpRequired && (
            <Link to="/">Verify your sign-in</Link>
          )}
          {!loading && !status && notices.length === 0 && (
            <p>You're all caught up.</p>
          )}
          {notices.map((notice) => (
            <div className="comment-notification-item" key={notice.id}>
              <span>
                <strong>{notice.read_at ? '' : 'New · '}{notice.story_title}</strong>
                <time dateTime={notice.created_at}>{new Date(notice.created_at).toLocaleDateString()}</time>
              </span>
              <div className="comment-notification-actions">
                {!notice.read_at && <button type="button" disabled={loading} onClick={() => void markNoticeRead(notice)}>Mark read</button>}
                <button type="button" disabled={loading} onClick={() => void openNotice(notice)}>Open story</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
