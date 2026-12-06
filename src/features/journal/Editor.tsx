import { useOffline } from '../offline/OfflineProvider'
import { lazy, Suspense } from 'react'
import { LoadingState } from '../../components/Shared'
import { CloudUnavailable } from './CloudUnavailable'
import { useAuth } from '../auth/AuthProvider'
import { RequireAccount } from '../auth/AuthPages'
import { journalEnabled } from './journalApi'
import DemoEditor from './DemoEditor'
const OfflineEditor = lazy(() =>
  import('../offline/OfflinePages').then((module) => ({
    default: module.OfflineEditor,
  })),
)
const CloudEditor = lazy(() => import('./CloudEditor'))
export default function Editor() {
  const { session, loading } = useAuth()
  const offline = useOffline()
  if (offline?.localMode && !offline.ready)
    return <LoadingState>Opening your offline journal…</LoadingState>
  if (offline?.localMode && offline.device)
    return <OfflineEditor key={offline.device.account} />
  if (loading) return <LoadingState>Restoring your account…</LoadingState>
  if (session && !journalEnabled) return <CloudUnavailable />
  if (session)
    return (
      <RequireAccount>
        <Suspense
          fallback={<LoadingState>Opening your private writer…</LoadingState>}
        >
          <CloudEditor />
        </Suspense>
      </RequireAccount>
    )
  return <DemoEditor />
}
