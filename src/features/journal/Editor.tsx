import { useOffline } from '../offline/OfflineProvider'
import { lazy, Suspense } from 'react'
import { WorkspaceLoading } from '../../components/Shared'
import { CloudUnavailable } from './CloudUnavailable'
import { useAuth } from '../auth/AuthProvider'
import { RequireAccount } from '../auth/AuthGuards'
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
    return (
      <WorkspaceLoading view="write">
        Opening your offline journal…
      </WorkspaceLoading>
    )
  if (offline?.localMode && offline.device)
    return <OfflineEditor key={offline.device.account} />
  if (loading)
    return (
      <WorkspaceLoading view="write">Restoring your account…</WorkspaceLoading>
    )
  if (session && !journalEnabled) return <CloudUnavailable />
  if (session)
    return (
      <RequireAccount>
        <Suspense
          fallback={
            <WorkspaceLoading view="write">
              Opening your private writer…
            </WorkspaceLoading>
          }
        >
          <CloudEditor />
        </Suspense>
      </RequireAccount>
    )
  return <DemoEditor />
}
