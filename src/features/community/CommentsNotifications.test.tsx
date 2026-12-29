import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../auth/AuthProvider', () => ({ useAuth: vi.fn() }))

async function mountActivityHeart({
  anonymous = false,
  assurance = { currentLevel: 'aal2', nextLevel: 'aal2' },
  verifiedFactor = false,
  count = 2,
}: {
  anonymous?: boolean
  assurance?: { currentLevel: string; nextLevel: string }
  verifiedFactor?: boolean
  count?: number
} = {}) {
  vi.stubEnv('VITE_ENABLE_COMMUNITY', 'true')
  vi.stubEnv('VITE_ENABLE_COMMENTS', 'true')
  vi.resetModules()
  const { useAuth } = await import('../auth/AuthProvider')
  const rpc = vi.fn(async (name: string) => ({
    data: name === 'dd_comment_notifications_unread_count' ? count : null,
    error: null,
  }))
  vi.mocked(useAuth).mockReturnValue({
    client: {
      rpc,
      auth: {
        mfa: {
          getAuthenticatorAssuranceLevel: vi
            .fn()
            .mockResolvedValue({ data: assurance, error: null }),
          listFactors: vi.fn().mockResolvedValue({
            data: {
              totp: verifiedFactor
                ? [{ id: 'synthetic-totp', status: 'verified' }]
                : [],
              phone: [],
              webauthn: [],
              recovery_code: [],
            },
            error: null,
          }),
        },
      },
    },
    session: { user: { id: 'synthetic-writer', is_anonymous: anonymous } },
  } as never)
  const { default: CommentsNotifications } =
    await import('./CommentsNotifications')
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<CommentsNotifications />} />
        <Route path="/app/notifications" element={<h1>Full inbox</h1>} />
      </Routes>
    </MemoryRouter>,
  )
  return rpc
}

describe('Home Activity entry point', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => {
    cleanup()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('quietly checks unread activity and opens the full inbox', async () => {
    const rpc = await mountActivityHeart()
    const link = await screen.findByRole('link', { name: 'Activity, 2 unread' })
    expect(link).toHaveAttribute('href', '/app/notifications')
    expect(link.querySelector('.home-activity-unread')).toBeInTheDocument()
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('dd_comment_notifications_unread_count'),
    )
    expect(
      screen.queryByText(/comment|story title|anonymous/i),
    ).not.toBeInTheDocument()
  })

  it('opens a desktop side panel with a working full-page link and close button', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(min-width: 960px)',
    }))
    await mountActivityHeart()
    const heart = await screen.findByRole('link', {
      name: /Activity, 2 unread/,
    })
    fireEvent.click(heart)
    expect(await screen.findByRole('dialog', { name: 'Activity' })).toHaveClass(
      'home-inbox',
    )
    expect(
      await screen.findByRole('link', { name: 'Open full page' }),
    ).toHaveAttribute('href', '/app/notifications')
    expect(screen.getByRole('region', { name: 'Writing days' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(heart)
    fireEvent.click(await screen.findByRole('link', { name: 'Open full page' }))
    expect(
      await screen.findByRole('heading', { name: 'Full inbox' }),
    ).toBeVisible()
  })

  it('opens the dedicated Activity route directly on small screens', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    await mountActivityHeart()
    fireEvent.click(
      await screen.findByRole('link', { name: /Activity, 2 unread/ }),
    )
    expect(
      await screen.findByRole('heading', { name: 'Full inbox' }),
    ).toBeVisible()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows no unread dot when the count is zero', async () => {
    await mountActivityHeart({ count: 0 })
    const link = await screen.findByRole('link', { name: 'Activity' })
    expect(link).toHaveAttribute('href', '/app/notifications')
    expect(link.querySelector('.home-activity-unread')).not.toBeInTheDocument()
  })

  it('does not query or expose account activity for a guest workspace', async () => {
    const rpc = await mountActivityHeart({ anonymous: true })
    expect(
      screen.queryByRole('link', { name: /Activity/ }),
    ).not.toBeInTheDocument()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('keeps the route available but makes no unread request before MFA step-up', async () => {
    const rpc = await mountActivityHeart({
      assurance: { currentLevel: 'aal1', nextLevel: 'aal2' },
      verifiedFactor: true,
    })
    expect(
      await screen.findByRole('link', { name: 'Activity' }),
    ).toHaveAttribute('href', '/app/notifications')
    expect(rpc).not.toHaveBeenCalled()
  })
})
