import { SearchProvider } from './features/search/WorkspaceSearch'
import { AndroidAuthLinks } from './features/auth/AndroidAuthLinks'
import type { SupabaseClient } from '@supabase/supabase-js'
import { AppearanceProvider } from './features/appearance/AppearanceProvider'
import { LoadingState } from './components/Shared'
const RichWritingSecurityCheck = import.meta.env.DEV
  ? lazy(() => import('./features/auth/RichWritingSecurityCheck'))
  : null
const CommunityPreview = import.meta.env.DEV
  ? lazy(() => import('./features/community/CommunityPreview'))
  : null
const CommunitySecurityCheck = import.meta.env.DEV
  ? lazy(() => import('./features/auth/CommunitySecurityCheck'))
  : null
import { communityEnabled } from './features/community/communityApi'
const PublicProfile = lazy(() => import('./features/community/PublicProfile'))
const ProfileSettings = lazy(
  () => import('./features/community/ProfileSettings'),
)
const PublishedManager = lazy(
  () => import('./features/community/PublishedManager'),
)
const Moderation = lazy(() => import('./features/community/Moderation'))
const AccountPrivacy = lazy(() => import('./features/community/AccountPrivacy'))
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  Navigate,
  useLocation,
} from 'react-router-dom'
import { lazy, Suspense } from 'react'
const VoiceSecurityCheck = import.meta.env.DEV
  ? lazy(() => import('./features/auth/VoiceSecurityCheck'))
  : null
const ProfilePhotoWorkshop = import.meta.env.DEV
  ? lazy(() => import('./features/profile-images/ProfilePhotoWorkshop'))
  : null
const EditorWorkshop = import.meta.env.DEV
  ? lazy(() => import('./features/rich-editor/EditorPreview'))
  : null
const OwnerSecurityCheck = import.meta.env.DEV
  ? lazy(() => import('./features/auth/OwnerSecurityCheck'))
  : null
const RegistrationSecurityCheck = import.meta.env.DEV
  ? lazy(() => import('./features/auth/RegistrationSecurityCheck'))
  : null
const LegalPage = lazy(() => import('./features/legal/LegalPage'))
import Dashboard from './features/dashboard/Dashboard'
const Editor = lazy(() => import('./features/journal/Editor'))
const Explore = lazy(() => import('./features/explore/Explore'))
const StoryDetail = lazy(() =>
  import('./features/explore/Explore').then((module) => ({
    default: module.StoryDetail,
  })),
)
const PublishedStory = lazy(() =>
  import('./features/explore/Explore').then((module) => ({
    default: module.PublishedStory,
  })),
)
const DemoExplore = lazy(() => import('./features/explore/DemoExplore'))
import Shell from './app/Shell'
import RouteFocus from './app/RouteFocus'
import Settings from './features/settings/Settings'
import { OfflineProvider } from './features/offline/OfflineProvider'
import { AuthProvider, AuthStatus, useAuth } from './features/auth/AuthProvider'
import {
  AuthPage,
  AuthCallback,
  RequireAccount,
  RequirePrivateAssurance,
} from './features/auth/AuthPages'
const Account = lazy(() => import('./features/auth/Account'))
const OwnerAdmin = lazy(() => import('./features/admin/OwnerAdmin'))
const SecurityCheck = import.meta.env.DEV
  ? lazy(() => import('./features/auth/SecurityCheck'))
  : null
const JournalSecurityCheck = import.meta.env.DEV
  ? lazy(() => import('./features/auth/JournalSecurityCheck'))
  : null
import { ThemeProvider } from './features/theme/ThemeProvider'
export function AppRoutes({ client }: { client?: SupabaseClient } = {}) {
  return (
    <AuthProvider client={client}>
      <AndroidAuthLinks />
      <SearchProvider>
        <OfflineProvider>
          <ThemedRoutes />
        </OfflineProvider>
      </SearchProvider>
    </AuthProvider>
  )
}
function ThemedRoutes() {
  const { session } = useAuth()
  return (
    <ThemeProvider key={session?.user.id ?? 'guest'}>
      <AppearanceProvider key={session?.user.id ?? 'guest'}>
        <RouteFocus />
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <AuthStatus />
        <Suspense fallback={<LoadingState>Opening your space…</LoadingState>}>
          <Routes>
            <Route path="/app" element={<LegacyHome />} />
            <Route path="/privacy" element={<LegalPage kind="privacy" />} />
            <Route path="/terms" element={<LegalPage kind="terms" />} />
            {(
              [
                'sign-in',
                'sign-up',
                'forgot-password',
                'reset-password',
              ] as const
            ).map((mode) => (
              <Route
                key={mode}
                path={'/auth/' + mode}
                element={<AuthPage key={mode} mode={mode} />}
              />
            ))}
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route element={<Shell />}>
              <Route
                path="/account/owner"
                element={
                  <RequireAccount>
                    <OwnerAdmin />
                  </RequireAccount>
                }
              />
              {import.meta.env.DEV && VoiceSecurityCheck && (
                <Route
                  path="/dev/profile-image-check"
                  element={
                    <Suspense
                      fallback={
                        <LoadingState>Preparing image checks…</LoadingState>
                      }
                    >
                      <VoiceSecurityCheck />
                    </Suspense>
                  }
                />
              )}
              {import.meta.env.DEV && VoiceSecurityCheck && (
                <Route
                  path="/dev/voice-check"
                  element={
                    <Suspense
                      fallback={
                        <LoadingState>Preparing audio checks…</LoadingState>
                      }
                    >
                      <VoiceSecurityCheck />
                    </Suspense>
                  }
                />
              )}
              {import.meta.env.DEV && ProfilePhotoWorkshop && (
                <Route
                  path="/dev/profile-photo-workshop"
                  element={
                    <Suspense
                      fallback={
                        <LoadingState>Preparing photo preview…</LoadingState>
                      }
                    >
                      <ProfilePhotoWorkshop />
                    </Suspense>
                  }
                />
              )}
              {import.meta.env.DEV && EditorWorkshop && (
                <Route
                  path="/dev/editor-workshop"
                  element={
                    <Suspense
                      fallback={
                        <LoadingState>
                          Preparing your writing space…
                        </LoadingState>
                      }
                    >
                      <EditorWorkshop />
                    </Suspense>
                  }
                />
              )}
              {import.meta.env.DEV && SecurityCheck && (
                <Route path="/dev/security-check" element={<SecurityCheck />} />
              )}
              {import.meta.env.DEV && OwnerSecurityCheck && (
                <Route
                  path="/dev/owner-check"
                  element={
                    <Suspense
                      fallback={
                        <LoadingState>
                          Preparing owner verification…
                        </LoadingState>
                      }
                    >
                      <OwnerSecurityCheck />
                    </Suspense>
                  }
                />
              )}
              {import.meta.env.DEV && RegistrationSecurityCheck && (
                <Route
                  path="/dev/registration-check"
                  element={
                    <Suspense
                      fallback={
                        <LoadingState>Preparing verification…</LoadingState>
                      }
                    >
                      <RegistrationSecurityCheck />
                    </Suspense>
                  }
                />
              )}
              {import.meta.env.DEV && JournalSecurityCheck && (
                <Route
                  path="/dev/journal-check"
                  element={<JournalSecurityCheck />}
                />
              )}
              {import.meta.env.DEV && CommunityPreview && (
                <Route
                  path="/dev/community-preview"
                  element={<CommunityPreview />}
                />
              )}
              {import.meta.env.DEV && CommunitySecurityCheck && (
                <Route
                  path="/dev/community-check"
                  element={<CommunitySecurityCheck />}
                />
              )}
              {communityEnabled && (
                <>
                  <Route path="/u/:username" element={<PublicProfile />} />
                  <Route
                    path="/account/public-profile"
                    element={
                      <RequirePrivateAssurance>
                        <RequireAccount>
                          <ProfileSettings />
                        </RequireAccount>
                      </RequirePrivateAssurance>
                    }
                  />
                  <Route
                    path="/app/published"
                    element={
                      <RequirePrivateAssurance>
                        <RequireAccount>
                          <PublishedManager />
                        </RequireAccount>
                      </RequirePrivateAssurance>
                    }
                  />
                  <Route
                    path="/moderation"
                    element={
                      <RequirePrivateAssurance>
                        <RequireAccount>
                          <Moderation />
                        </RequireAccount>
                      </RequirePrivateAssurance>
                    }
                  />
                  <Route
                    path="/account/privacy"
                    element={
                      <RequirePrivateAssurance>
                        <RequireAccount>
                          <AccountPrivacy />
                        </RequireAccount>
                      </RequirePrivateAssurance>
                    }
                  />
                </>
              )}
              {import.meta.env.DEV && RichWritingSecurityCheck && (
                <>
                  <Route
                    path="/dev/rich-check"
                    element={<RichWritingSecurityCheck />}
                  />
                  <Route
                    path="/dev/renaissance-check"
                    element={<RichWritingSecurityCheck />}
                  />
                </>
              )}
              <Route
                index
                element={
                  <RequirePrivateAssurance>
                    <Dashboard />
                  </RequirePrivateAssurance>
                }
              />
              <Route
                path="/app/journal"
                element={
                  <RequirePrivateAssurance>
                    <Dashboard library />
                  </RequirePrivateAssurance>
                }
              />
              <Route
                path="/account"
                element={
                  <RequirePrivateAssurance>
                    <RequireAccount>
                      {communityEnabled ? (
                        <ProfileSettings key={session?.user.id} />
                      ) : (
                        <Account key={session?.user.id} />
                      )}
                    </RequireAccount>
                  </RequirePrivateAssurance>
                }
              />
              <Route
                path="/app/write"
                element={
                  <RequirePrivateAssurance>
                    <Editor />
                  </RequirePrivateAssurance>
                }
              />
              <Route
                path="/app/write/:id"
                element={
                  <RequirePrivateAssurance>
                    <Editor />
                  </RequirePrivateAssurance>
                }
              />
              <Route
                path="/app/settings"
                element={
                  <RequirePrivateAssurance>
                    <Settings />
                  </RequirePrivateAssurance>
                }
              />
              <Route
                path="/app/entries/:id"
                element={
                  <RequirePrivateAssurance>
                    <StoryDetail personal />
                  </RequirePrivateAssurance>
                }
              />
              <Route path="/explore" element={<Explore />} />
              <Route path="/explore/samples" element={<DemoExplore />} />
              <Route
                path="/explore/published/:id"
                element={<PublishedStory />}
              />
              <Route path="/explore/:id" element={<PublishedStory />} />
              <Route path="/explore/samples/:id" element={<StoryDetail />} />
              <Route
                path="*"
                element={
                  <div className="page not-found">
                    <p className="eyebrow">404 / An unwritten page</p>
                    <h1>A little off the beaten path.</h1>
                    <p>Let’s find your way back to a fresh page.</p>
                    <Link className="button" to="/">
                      Back home
                    </Link>
                  </div>
                }
              />
            </Route>
          </Routes>
        </Suspense>
      </AppearanceProvider>
    </ThemeProvider>
  )
}
function LegacyHome() {
  const { search, hash } = useLocation()
  return <Navigate replace to={{ pathname: '/', search, hash }} />
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}
