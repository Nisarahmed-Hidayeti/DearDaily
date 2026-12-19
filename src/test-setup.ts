import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'

// Unit/component tests must never initialize the configured hosted client.
// Auth integration tests inject their own SDK mocks explicitly.
vi.stubEnv('VITE_SUPABASE_URL', '')
vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '')
vi.stubEnv('VITE_ALLOW_SIGNUP', 'false')
vi.stubEnv('VITE_ENABLE_JOURNALS', 'false')
vi.stubEnv('VITE_ENABLE_PROFILE_IMAGES', 'false')

if (typeof window !== 'undefined') {
  let lockQueue = Promise.resolve()
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
    lockQueue = Promise.resolve()
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        request: (
          _name: string,
          _options: unknown,
          callback: () => unknown,
        ) => {
          const pending = lockQueue.then(callback)
          lockQueue = pending.then(
            () => undefined,
            () => undefined,
          )
          return pending
        },
      },
    })
  })
  afterEach(cleanup)
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
  }
  window.scrollTo = () => {}
}
afterEach(() => vi.restoreAllMocks())
vi.stubEnv('VITE_ENABLE_COMMUNITY', 'false')

vi.stubEnv('VITE_ENABLE_RICH_EDITOR', 'false')
