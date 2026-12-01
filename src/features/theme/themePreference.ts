import { defaultTheme, isThemeId } from './themes'
import type { ThemeId } from './themes'

export const themeStorageKey = 'deardaily.theme'

function accountThemeKey(userId: string) {
  return `${themeStorageKey}.account.${userId}`
}

/** A non-sensitive, per-account cache avoids showing the guest palette while cloud settings load. */
export function readAccountTheme(userId: string, fallback: ThemeId): ThemeId {
  try {
    const saved = window.localStorage.getItem(accountThemeKey(userId))
    return isThemeId(saved) ? saved : fallback
  } catch {
    return fallback
  }
}

/** Cache only a server-confirmed account preference. */
export function writeAccountTheme(userId: string, theme: ThemeId): boolean {
  try {
    window.localStorage.setItem(accountThemeKey(userId), theme)
    return true
  } catch {
    return false
  }
}

/** Theme-only boundary. A future account sync can consume validated IDs here. */
export interface ThemePreferenceStore {
  read(): ThemeId
  write(theme: ThemeId): boolean
}

export const localThemePreference: ThemePreferenceStore = {
  read() {
    try {
      const saved = window.localStorage.getItem(themeStorageKey)
      return isThemeId(saved) ? saved : defaultTheme
    } catch {
      return defaultTheme
    }
  },
  write(theme) {
    try {
      window.localStorage.setItem(themeStorageKey, theme)
      return true
    } catch {
      // Blocked storage must never prevent choosing a theme for this session.
      return false
    }
  },
}
