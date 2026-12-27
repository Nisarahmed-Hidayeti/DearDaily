import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../auth/AuthProvider', () => ({ useAuth: vi.fn() }))

const notice = {
  id: '80000000-0000-4000-8000-000000000001',
  story_id: '90000000-0000-4000-8000-000000000001',
  story_title: 'Synthetic public story',
  created_at: '2026-12-19T09:30:00.000Z',
  read_at: null,
}

async function mountNotifications(
  isAnonymous = false,
  assurance = { currentLevel: 'aal2', nextLevel: 'aal2' },
  verifiedFactor = false,
  notificationResponse:
    | { data: unknown; error: unknown }
    | Promise<{ data: unknown; error: unknown }> = {
    data: [notice],
    error: null,
  },
) {
  vi.stubEnv('VITE_ENABLE_COMMUNITY', 'true')
  vi.stubEnv('VITE_ENABLE_COMMENTS', 'true')
  vi.resetModules()
  const { useAuth } = await import('../auth/AuthProvider')
  const rpc = vi.fn(async (name: string) => {
    if (name === 'dd_my_comment_notifications') return notificationResponse
    if (name === 'dd_mark_comment_notification_read') return { data: null, error: null }
    return { data: null, error: null }
  })
  vi.mocked(useAuth).mockReturnValue({
    client: {
      rpc,
      auth: {
        mfa: {
          getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({
            data: assurance,
            error: null,
          }),
          listFactors: vi.fn().mockResolvedValue({
            data: {
              totp: verifiedFactor ? [{ id: 'synthetic-totp', status: 'verified' }] : [],
              phone: [],
              webauthn: [],
              recovery_code: [],
            },
            error: null,
          }),
        },
      },
    },
    session: { user: { id: 'synthetic-writer', is_anonymous: isAnonymous } },
  } as never)
  const { default: CommentsNotifications } = await import('./CommentsNotifications')
  function LocationProbe() {
    const location = useLocation()
    return <output data-testid="location">{location.pathname}</output>
  }
  render(
    <MemoryRouter>
      <CommentsNotifications />
      <LocationProbe />
    </MemoryRouter>,
  )
  return rpc
}

describe('private story comment notifications', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => {
    cleanup()
    vi.unstubAllEnvs()
  })

  it('shows only generic story metadata and lets the writer mark a notice read', async () => {
    const rpc = await mountNotifications()
    const user = userEvent.setup()
    const trigger = await screen.findByRole('button', { name: 'Activity, 1 unread' })
    await user.click(trigger)
    expect(await screen.findByText(/Synthetic public story/)).toBeVisible()
    expect(screen.queryByText(/comment body|writer name/i)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mark read' }))
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('dd_mark_comment_notification_read', {
      p_notification_id: notice.id,
    }))
    expect(
      await within(screen.getByRole('region', { name: 'Activity' })).findByRole(
        'status',
      ),
    ).toHaveTextContent('Marked as read.')
    expect(screen.queryByRole('button', { name: 'Mark read' })).not.toBeInTheDocument()
  })

  it('does not expose notifications to temporary accounts', async () => {
    await mountNotifications(true)
    expect(screen.queryByRole('button', { name: /Activity/ })).not.toBeInTheDocument()
  })

  it('asks an enrolled account to step up before loading private notifications', async () => {
    const rpc = await mountNotifications(false, {
      currentLevel: 'aal1',
      nextLevel: 'aal2',
    }, true)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Activity' }))
    expect(
      await within(screen.getByRole('region', { name: 'Activity' })).findByRole(
        'status',
      ),
    ).toHaveTextContent('Verify your sign-in to open account notifications.')
    expect(screen.getByRole('link', { name: 'Verify your sign-in' })).toHaveAttribute(
      'href',
      '/',
    )
    expect(rpc).not.toHaveBeenCalledWith('dd_my_comment_notifications', expect.anything())
  })

  it('keeps notifications available when no factor has been verified', async () => {
    await mountNotifications(false, {
      currentLevel: 'aal1',
      nextLevel: 'aal2',
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Activity, 1 unread' }))
    expect(await screen.findByText(/Synthetic public story/)).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Verify your sign-in' })).not.toBeInTheDocument()
  })
  it('shows a compact empty state and a recoverable error', async () => {
    const user = userEvent.setup()
    await mountNotifications(false, undefined, false, { data: [], error: null })
    await user.click(await screen.findByRole('button', { name: 'Activity' }))
    expect(await screen.findByText("You're all caught up.")).toBeVisible()
    cleanup()

    await mountNotifications(false, undefined, false, {
      data: null,
      error: { message: 'synthetic failure' },
    })
    await user.click(await screen.findByRole('button', { name: 'Activity' }))
    expect(
      await screen.findByText('Notifications could not be confirmed. Reconnect to retry.'),
    ).toBeVisible()
  })

  it('marks a notice read before opening its published story', async () => {
    const rpc = await mountNotifications()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Activity, 1 unread' }))
    await user.click(await screen.findByRole('button', { name: 'Open story' }))
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/explore/published/90000000-0000-4000-8000-000000000001',
      ),
    )
    expect(rpc).toHaveBeenCalledWith('dd_mark_comment_notification_read', {
      p_notification_id: notice.id,
    })
  })

  it('shows its loading state while the supported feed is being checked', async () => {
    let resolveResponse!: (value: { data: unknown; error: unknown }) => void
    const pendingResponse = new Promise<{ data: unknown; error: unknown }>((resolve) => {
      resolveResponse = resolve
    })
    const user = userEvent.setup()
    await mountNotifications(false, undefined, false, pendingResponse)
    await user.click(await screen.findByRole('button', { name: 'Activity' }))
    expect(await screen.findByText('Checking notifications…')).toBeVisible()
    resolveResponse({ data: [], error: null })
    expect(await screen.findByText("You're all caught up.")).toBeVisible()
  })

  it('closes with Escape and restores focus to the heart button', async () => {
    await mountNotifications()
    const user = userEvent.setup()
    const trigger = await screen.findByRole('button', { name: 'Activity, 1 unread' })
    await user.click(trigger)
    expect(await screen.findByRole('region', { name: 'Activity' })).toBeVisible()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Activity' })).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })


})
