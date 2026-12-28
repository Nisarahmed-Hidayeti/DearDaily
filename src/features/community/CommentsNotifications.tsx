import { Modal } from '../../components/Shared'
import { lazy, Suspense, useRef, useCallback, useEffect, useState } from 'react'
import { Heart } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { commentsFeatureEnabled } from './commentsApi'
import './comments.css'

const ActivityPanel = lazy(() => import('./NotificationsPage'))

export async function mayReadPrivateActivity(
  client: NonNullable<ReturnType<typeof useAuth>['client']>,
) {
  const assurance = await client.auth.mfa.getAuthenticatorAssuranceLevel()
  if (assurance.error || !assurance.data) return false
  if (
    assurance.data.currentLevel === 'aal2' ||
    assurance.data.currentLevel === 'aal3'
  )
    return true
  if (assurance.data.currentLevel !== 'aal1') return false
  const factors = await client.auth.mfa.listFactors()
  if (factors.error) return false
  return ![
    ...factors.data.totp,
    ...factors.data.phone,
    ...factors.data.webauthn,
    ...factors.data.recovery_code,
  ].some((factor) => factor.status === 'verified')
}

export default function CommentsNotifications() {
  const { client, session } = useAuth()
  const permanent = Boolean(session && !session.user.is_anonymous)
  const accountKey = permanent ? session!.user.id : 'guest'
  return (
    <ActivityHeart key={accountKey} client={client} permanent={permanent} />
  )
}

function ActivityHeart({
  client,
  permanent,
}: {
  client: ReturnType<typeof useAuth>['client']
  permanent: boolean
}) {
  const [open, setOpen] = useState(false)
  const checking = useRef(false)
  const [unread, setUnread] = useState<number | null>(null)
  const refresh = useCallback(async () => {
    if (!client || !permanent || !commentsFeatureEnabled || !navigator.onLine)
      return
    if (checking.current) return
    checking.current = true
    try {
      if (!(await mayReadPrivateActivity(client))) {
        setUnread(null)
        return
      }
      const { data, error } = await client.rpc(
        'dd_comment_notifications_unread_count',
      )
      if (
        error ||
        typeof data !== 'number' ||
        !Number.isInteger(data) ||
        data < 0
      )
        return
      setUnread(data)
    } catch {
      // The indicator is intentionally quiet. A transient failure keeps its last
      // confirmed value and the full inbox reports any request failure.
    } finally {
      checking.current = false
    }
  }, [client, permanent])

  useEffect(() => {
    if (!permanent || !client || !commentsFeatureEnabled) return
    let active = true
    const run = () => {
      if (active) void refresh()
    }
    const focus = () => {
      if (document.visibilityState === 'visible') run()
    }
    const interval = window.setInterval(focus, 60_000)
    document.addEventListener('visibilitychange', focus)
    window.addEventListener('focus', focus)
    window.addEventListener('online', focus)
    run()
    return () => {
      active = false
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', focus)
      window.removeEventListener('focus', focus)
      window.removeEventListener('online', focus)
    }
  }, [client, permanent, refresh])

  if (!commentsFeatureEnabled || !permanent || !client) return null
  const hasUnread = unread !== null && unread > 0
  return (
    <>
      <Link
        className="home-activity-trigger"
        onClick={(event) => {
          if (
            event.button !== 0 ||
            event.altKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.metaKey ||
            !window.matchMedia?.('(min-width: 960px)').matches
          )
            return
          event.preventDefault()
          setOpen(true)
        }}
        to="/app/notifications"
        aria-label={hasUnread ? `Activity, ${unread} unread` : 'Activity'}
        title="Activity"
        onFocus={() => void refresh()}
      >
        <Heart size={20} aria-hidden="true" />
        {hasUnread && (
          <span className="home-activity-unread" aria-hidden="true" />
        )}
      </Link>
      {open && (
        <Modal
          title="Activity"
          className="home-inbox"
          onClose={() => {
            setOpen(false)
            void refresh()
          }}
        >
          <Suspense fallback={<p role="status">Checking activity…</p>}>
            <ActivityPanel embedded />
          </Suspense>
        </Modal>
      )}
    </>
  )
}
