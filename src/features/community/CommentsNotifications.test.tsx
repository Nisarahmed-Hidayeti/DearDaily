import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../auth/AuthProvider', () => ({ useAuth: vi.fn() }))

const notice = {
  id: '80000000-0000-4000-8000-000000000001',
  story_id: '90000000-0000-4000-8000-000000000001',
  story_title: 'Synthetic public story',
  created_at: '2026-12-19T09:30:00.000Z',
  read_at: null,
}

async function mountNotifications(isAnonymous = false) {
  vi.stubEnv('VITE_ENABLE_COMMUNITY', 'true')
  vi.stubEnv('VITE_ENABLE_COMMENTS', 'true')
  vi.resetModules()
  const { useAuth } = await import('../auth/AuthProvider')
  const rpc = vi.fn(async (name: string) => {
    if (name === 'dd_my_comment_notifications') return { data: [notice], error: null }
    if (name === 'dd_mark_comment_notification_read') return { data: null, error: null }
    return { data: null, error: null }
  })
  vi.mocked(useAuth).mockReturnValue({
    client: { rpc },
    session: { user: { id: 'synthetic-writer', is_anonymous: isAnonymous } },
  } as never)
  const { default: CommentsNotifications } = await import('./CommentsNotifications')
  render(<MemoryRouter><CommentsNotifications /></MemoryRouter>)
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
    const trigger = await screen.findByRole('button', { name: 'Comments (1)' })
    await user.click(trigger)
    expect(await screen.findByText(/Synthetic public story/)).toBeVisible()
    expect(screen.queryByText(/comment body|writer name/i)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mark read' }))
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('dd_mark_comment_notification_read', {
      p_notification_id: notice.id,
    }))
    expect(await screen.findByRole('status')).toHaveTextContent('Marked as read.')
    expect(screen.queryByRole('button', { name: 'Mark read' })).not.toBeInTheDocument()
  })

  it('does not expose notifications to temporary accounts', async () => {
    await mountNotifications(true)
    expect(screen.queryByRole('button', { name: /Comments/ })).not.toBeInTheDocument()
  })
})
