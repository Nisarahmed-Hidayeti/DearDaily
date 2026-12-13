import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/** Keep client navigation predictable for keyboard and screen-reader users. */
export default function RouteFocus() {
  const { pathname, state } = useLocation()
  useEffect(() => {
    const returnState = state as { restoreJournalScroll?: number } | null
    if (typeof returnState?.restoreJournalScroll !== 'number')
      window.scrollTo(0, 0)
    const main = document.getElementById('main')
    main?.focus({ preventScroll: true })
  }, [pathname, state])
  return null
}
