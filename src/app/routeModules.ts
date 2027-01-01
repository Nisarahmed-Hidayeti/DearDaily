import { richEditorEnabled } from '../features/rich-editor/config'

// Share the actual lazy route imports with navigation intent so a click can
// reuse code already requested by the pointer or keyboard. No data is fetched.
export const loadExplore = () => import('../features/explore/Explore')
export const loadPublishedStory = () =>
  import('../features/explore/PublishedStory')
export const loadRichWriter = () => import('../features/rich-editor/RichWriter')
export const loadEditor = () => {
  // Start the dependent editor code concurrently with the route module.
  if (richEditorEnabled) void loadRichWriter().catch(() => {})
  return import('../features/journal/Editor')
}
export const loadAccount = () => import('../features/auth/Account')
export const loadAuthPages = () => import('../features/auth/AuthPages')
export const loadNotifications = () =>
  import('../features/community/NotificationsPage')

// On a direct auth URL, the form is already the requested page. Start that
// chunk while the rest of the app boots so it is ready before route render.
if (typeof window !== 'undefined' && window.location.pathname.startsWith('/auth/'))
  void loadAuthPages().catch(() => {})

const requested = new Set<string>()
export function preloadRouteCode(path: string) {
  if (document.visibilityState === 'hidden') return
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string }
    }
  ).connection
  if (
    connection?.saveData ||
    /^(slow-)?2g$/.test(connection?.effectiveType ?? '')
  )
    return
  const route =
    path === '/explore'
      ? 'explore'
      : path.startsWith('/explore/published/')
        ? 'story'
        : path === '/app/write' || path.startsWith('/app/write/')
          ? 'write'
          : path === '/account'
            ? 'account'
            : path === '/app/notifications'
              ? 'activity'
              : path.startsWith('/auth/')
                ? 'auth'
                  : null
  if (!route || requested.has(route)) return
  requested.add(route)
  const load = {
    explore: loadExplore,
    story: loadPublishedStory,
    write: loadEditor,
    account: loadAccount,
    activity: loadNotifications,
    auth: loadAuthPages,
  }[route]
  void load().catch(() => {
    requested.delete(route)
  })
}
