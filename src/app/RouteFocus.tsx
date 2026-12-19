import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/** Keep client navigation predictable for keyboard and screen-reader users. */
export default function RouteFocus() {
  const { pathname, state } = useLocation()
  useEffect(() => {
    if (pathname.startsWith('/app/')) {
      const title =
        pathname === '/app' || pathname === '/app/'
          ? 'Your private space | DearDaily'
          : pathname.startsWith('/app/write')
            ? 'Private writing | DearDaily'
            : pathname.startsWith('/app/journal')
              ? 'Your journal | DearDaily'
              : pathname.startsWith('/app/explore')
                ? 'Explore stories | DearDaily'
                : pathname.startsWith('/app/settings')
                  ? 'Settings | DearDaily'
                  : pathname.startsWith('/app/account')
                    ? 'Account | DearDaily'
                    : 'Your private space | DearDaily'
      document.title = title
    }
    const returnState = state as { restoreJournalScroll?: number } | null
    if (typeof returnState?.restoreJournalScroll !== 'number')
      window.scrollTo(0, 0)
    const main = document.getElementById('main')
    main?.focus({ preventScroll: true })
  }, [pathname, state])
  return null
}
