import { QuickDraftProvider } from '../features/dashboard/HomeWriting'
import { OwnProfileAvatar } from '../features/profile-images/ProfileImage'
import { useRef, useState, useEffect, Suspense } from 'react'
import { communityEnabled } from '../features/community/communityApi'
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom'
import {
  House,
  BookOpen,
  PenLine,
  Compass,
  ChevronUp,
  Settings,
  UserRound,
  LogOut,
} from 'lucide-react'
import {
  LoadingState,
  Logo,
  Modal,
  WorkspaceLoading,
  type WorkspaceLoadingView,
} from '../components/Shared'
import { useAuth } from '../features/auth/AuthProvider'
import type { ThemeId } from '../features/theme/themes'
import { ExploreLoading } from '../features/explore/ExploreLoading'
import './workspace.css'
const navigation = [
  { to: '/', label: 'Home', icon: House },
  { to: '/app/journal', label: 'My Journal', icon: BookOpen },
  { to: '/app/write', label: 'Write', icon: PenLine },
  { to: '/explore', label: 'Explore', icon: Compass },
]
export default function Shell() {
  const { session, signOut } = useAuth()
  const { pathname } = useLocation()
  const writing =
    pathname === '/app/write' ||
    pathname.startsWith('/app/write/') ||
    pathname === '/dev/editor-workshop'
  const loadingView: WorkspaceLoadingView | null =
    pathname === '/' || pathname === '/app'
      ? 'home'
      : pathname === '/app/journal'
        ? 'journal'
        : pathname.startsWith('/app/write')
          ? 'write'
          : pathname.startsWith('/explore')
            ? 'explore'
            : null
  const routeLoading = pathname.startsWith('/explore') ? (
    <ExploreLoading />
  ) : loadingView ? (
    <WorkspaceLoading view={loadingView}>
      {loadingView === 'home'
        ? 'Opening your home…'
        : loadingView === 'journal'
          ? 'Opening your journal…'
          : loadingView === 'write'
            ? 'Preparing your writing space…'
            : 'Opening Explore…'}
    </WorkspaceLoading>
  ) : (
    <LoadingState>Opening your space…</LoadingState>
  )
  const [previewTheme, setPreviewTheme] = useState<ThemeId>()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const account = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (account.current && !account.current.contains(event.target as Node))
        account.current.open = false
    }
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
    }
  }, [])
  const closeMenus = () => {
    setMobileOpen(false)
    if (account.current) account.current.open = false
  }
  const primaryLinks = (
    <nav aria-label="Primary navigation">
      {navigation.map(({ to, label, icon: Icon }) => (
        <NavLink
          end={to !== '/app/write'}
          to={to}
          key={to}
          aria-label={label}
          title={label}
          onClick={closeMenus}
        >
          <Icon size={24} aria-hidden="true" />
          <span className="nav-label">{label}</span>
        </NavLink>
      ))}
      {session && (
        <NavLink
          to="/account"
          aria-label="Account"
          title="Account"
          onClick={closeMenus}
        >
          <UserRound size={24} aria-hidden="true" />
          <span className="nav-label">Account</span>
        </NavLink>
      )}
    </nav>
  )
  const accountLinks = (
    <nav aria-label="Account controls">
      <Link to={session ? '/account' : '/auth/sign-in'} onClick={closeMenus}>
        <UserRound size={17} aria-hidden="true" />
        {session
          ? communityEnabled
            ? 'Your account'
            : 'Account information'
          : 'Sign in'}
      </Link>
      <Link to="/app/settings" onClick={closeMenus}>
        <Settings size={17} />
        Settings & appearance
      </Link>
      {session && communityEnabled && (
        <Link to="/app/published" onClick={closeMenus}>
          <BookOpen size={17} />
          My published stories
        </Link>
      )}
      {session && (
        <button
          disabled={signingOut}
          onClick={async () => {
            // Match the editor navigation guard before clearing its session.
            if (
              document.querySelector('[data-unsaved-writing="true"]') &&
              !window.confirm(
                'Some writing changes are not confirmed. Export a copy before signing out. Sign out and leave these changes?',
              )
            )
              return
            setSigningOut(true)
            try {
              if (await signOut()) closeMenus()
            } finally {
              setSigningOut(false)
            }
          }}
        >
          <LogOut size={17} />
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      )}
    </nav>
  )
  return (
    <div
      className="app-shell studio-shell"
      data-writing={writing}
      data-theme={
        import.meta.env.DEV && pathname === '/dev/editor-workshop'
          ? previewTheme
          : undefined
      }
    >
      <aside className="studio-sidebar" aria-label="Workspace sidebar">
        <div className="studio-brand">
          <Logo />
        </div>
        {primaryLinks}
        <details
          className="studio-account"
          ref={account}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && account.current?.open) {
              e.preventDefault()
              account.current.open = false
              account.current.querySelector('summary')?.focus()
            }
          }}
        >
          <summary aria-label="Open account menu" data-tooltip="Your account">
            <span className="avatar" aria-hidden="true">
              <OwnProfileAvatar fallback={<UserRound size={17} />} />
            </span>
            <span className="account-caption">
              {session ? 'Your space' : 'DearDaily'}
              <small>
                {session ? 'Private by default' : 'Preview workspace'}
              </small>
            </span>
            <ChevronUp size={14} className="account-chevron" />
          </summary>
          <div className="studio-account-menu">{accountLinks}</div>
        </details>
      </aside>
      <div className="studio-main">
        {pathname !== '/account' && pathname !== '/account/public-profile' && !pathname.startsWith('/u/') && (
          <header
            className={`studio-mobile-header${pathname === '/' ? ' is-home' : ''}${pathname === '/app/journal' ? ' is-journal' : ''}${pathname === '/explore' ? ' is-explore' : ''}${pathname === '/app/notifications' ? ' is-activity' : ''}${writing ? ' is-writing' : ''}`}
          >
            {pathname !== '/explore' && <Logo />}
            {writing && (
              <Link to="/app/journal" className="studio-writing-breadcrumb">
                Journal <span>/</span> <span>Private page</span>
              </Link>
            )}
          </header>
        )}
        <main id="main" tabIndex={-1}>
          <QuickDraftProvider key={session?.user.id ?? 'guest'}>
            <Suspense fallback={routeLoading}>
              <Outlet
                context={import.meta.env.DEV ? { setPreviewTheme } : undefined}
              />
            </Suspense>
          </QuickDraftProvider>
        </main>
      </div>
      <nav className="studio-mobile-tabs" aria-label="Mobile navigation">
        {navigation.map(({ to, label, icon: Icon }) => (
          <NavLink
            end={to !== '/app/write'}
            to={to}
            key={to}
            className="studio-mobile-tab"
            aria-label={label}
            onClick={closeMenus}
          >
            <Icon size={24} aria-hidden="true" />
            <span>{label === 'My Journal' ? 'Journal' : label}</span>
          </NavLink>
        ))}
        {session ? (
          <NavLink
            to="/account"
            className="studio-mobile-tab"
            onClick={closeMenus}
          >
            <span className="mobile-tab-avatar" aria-hidden="true">
              <OwnProfileAvatar fallback={<UserRound size={19} />} />
            </span>
            <span>Account</span>
          </NavLink>
        ) : (
          <button
            className="studio-mobile-tab"
            aria-label="Open account controls"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
          >
            <span className="mobile-tab-avatar" aria-hidden="true">
              <UserRound size={19} />
            </span>
            <span>Account</span>
          </button>
        )}
      </nav>
      {mobileOpen && (
        <Modal
          title="Your workspace"
          className="studio-account-sheet"
          closeOnBackdrop
          onClose={() => setMobileOpen(false)}
        >
          <div className="studio-mobile-menu">
            <div className="mobile-account-links">{accountLinks}</div>
          </div>
        </Modal>
      )}
    </div>
  )
}
