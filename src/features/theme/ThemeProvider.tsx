import { defaultTheme } from './themes'
import { SystemBars, SystemBarsStyle } from '@capacitor/core'
import { isAndroidApp } from '../../lib/supabase/nativeStorage'
import { flushSync } from 'react-dom'
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import {
  localThemePreference,
  readAccountTheme,
  writeAccountTheme,
} from './themePreference'
import type { ThemePreferenceStore } from './themePreference'
import type { ThemeId } from './themes'
import { useAuth } from '../auth/AuthProvider'
import { loadCloudTheme, saveCloudTheme } from './cloudTheme'

interface ThemeContextValue {
  theme: ThemeId
  selectTheme: (theme: ThemeId) => void
  storageAvailable: boolean
  syncStatus: 'guest' | 'loading' | 'synced' | 'saving' | 'error'
  retrySync: () => void
  themeDisabled: boolean
}
const ThemeContext = createContext<ThemeContextValue | null>(null)

export function ThemeProvider({
  children,
  store = localThemePreference,
}: {
  children: ReactNode
  store?: ThemePreferenceStore
}) {
  const { client, session, loading: authLoading } = useAuth()
  const userId = session?.user.id
  const [syncStatus, setSyncStatus] = useState<ThemeContextValue['syncStatus']>(
    userId ? (client ? 'loading' : 'error') : 'guest',
  )
  const [refresh, setRefresh] = useState(0)
  const busy = useRef(false)
  const active = useRef(true)
  const [initialTheme] = useState(() =>
    userId ? readAccountTheme(userId, defaultTheme) : store.read(),
  )
  const [theme, setTheme] = useState<ThemeId>(() => initialTheme)
  const [storageAvailable, setStorageAvailable] = useState(true)

  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  useEffect(() => {
    if (!userId) return
    if (!client) return
    let cancelled = false
    const load = async () => {
      if (busy.current) return
      busy.current = true
      try {
        const cloud = await loadCloudTheme(client, userId, defaultTheme)
        if (!cancelled) {
          writeAccountTheme(userId, cloud)
          setTheme(cloud)
          setSyncStatus('synced')
        }
      } catch {
        if (!cancelled) setSyncStatus('error')
      } finally {
        if (!cancelled) busy.current = false
      }
    }
    const onFocus = () => {
      if (document.visibilityState === 'visible') void load()
    }
    void load()
    // Reads on focus + while visible pick up changes made on another device.
    const timer = window.setInterval(onFocus, 30_000)
    window.addEventListener('focus', onFocus)
    return () => {
      cancelled = true
      busy.current = false
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [client, userId, refresh])

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
    const color = getComputedStyle(document.documentElement)
      .getPropertyValue('--bg')
      .trim()
    if (isAndroidApp) {
      void SystemBars.setStyle({
        style: SystemBarsStyle.Dark,
      }).catch(() => {})
    }
    if (color)
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', color)
  }, [theme])

  async function selectTheme(next: ThemeId) {
    if (
      authLoading ||
      busy.current ||
      (userId && (syncStatus === 'loading' || syncStatus === 'saving'))
    )
      return
    let saved = true
    if (userId) {
      if (!client || syncStatus === 'error') {
        // Keep the interaction useful offline, while leaving the last confirmed
        // account preference untouched until a successful sync is available.
        setTheme(next)
        return
      }
      busy.current = true
      setSyncStatus('saving')
      try {
        await saveCloudTheme(client, userId, next)
        if (!active.current) return
        writeAccountTheme(userId, next)
        setSyncStatus('synced')
      } catch {
        if (active.current) setSyncStatus('error')
        return
      } finally {
        busy.current = false
      }
    } else {
      saved = store.write(next)
    }
    const update = () => {
      setTheme(next)
      setStorageAvailable(saved)
    }
    if (
      next !== theme &&
      document.startViewTransition &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      document.startViewTransition(() => flushSync(update))
    } else {
      update()
    }
  }

  return (
    <ThemeContext.Provider
      value={{
        theme,
        selectTheme,
        storageAvailable,
        syncStatus,
        retrySync: () => {
          setSyncStatus('loading')
          setRefresh((n) => n + 1)
        },
        themeDisabled:
          authLoading || syncStatus === 'loading' || syncStatus === 'saving',
      }}
    >
      {children}
    </ThemeContext.Provider>
  )
}
export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme must be used within ThemeProvider')
  return context
}
