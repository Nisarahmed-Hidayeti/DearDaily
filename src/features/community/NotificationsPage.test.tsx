import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../auth/AuthProvider', () => ({ useAuth: vi.fn() }))

const notice = {
  id: '80000000-0000-4000-8000-000000000001',
  story_id: '90000000-0000-4000-8000-000000000001',
  story_title: 'Synthetic story title',
  comment_id: 'a0000000-0000-4000-8000-000000000001',
  parent_id: null,
  body: 'A synthetic public comment.',
  author: { kind: 'anonymous' as const, label: 'Anonymous' },
  created_at: '2026-12-27T10:15:00.000Z',
  notification_created_at: '2026-12-27T10:15:00.000Z',
  read_at: null,
}

function LocationProbe() {
  const location = useLocation()
  return (
    <output data-testid="location">
      {location.pathname}
      {location.search}
      {location.hash}
    </output>
  )
}

async function mountPage({
  anonymous = false,
  aal = 'aal2',
  verifiedFactor = false,
  page = { items: [notice], has_more: false, next_cursor: null },
  count = 1,
  socialPage = { items: [], has_more: false, next_cursor: null },
  followingPage = { items: [], has_more: false, next_cursor: null },
}: {
  anonymous?: boolean
  aal?: string
  verifiedFactor?: boolean
  page?: unknown
  count?: number
  socialPage?: unknown
  followingPage?: unknown
} = {}) {
  vi.stubEnv('VITE_ENABLE_COMMUNITY', 'true')
  vi.stubEnv('VITE_ENABLE_COMMENTS', 'true')
  vi.resetModules()
  const { useAuth } = await import('../auth/AuthProvider')
  const rpc = vi.fn(async (name: string) => {
    if (name === 'dd_my_comment_notification_page')
      return { data: page, error: null }
    if (name === 'dd_comment_notifications_unread_count')
      return { data: count, error: null }
    if (name === 'dd_my_social_notification_page')
      return { data: socialPage, error: null }
    if (name === 'dd_activity_unread_count') return { data: count, error: null }
    if (name === 'dd_my_following_page')
      return { data: followingPage, error: null }
    if (name === 'dd_writer_follow') return { data: false, error: null }
    return { data: null, error: null }
  })
  vi.mocked(useAuth).mockReturnValue({
    client: {
      rpc,
      auth: {
        mfa: {
          getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({
            data: {
              currentLevel: aal,
              nextLevel: aal === 'aal1' ? 'aal2' : aal,
            },
            error: null,
          }),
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
    session: { user: { id: 'synthetic-owner', is_anonymous: anonymous } },
  } as never)
  const { default: NotificationsPage } = await import('./NotificationsPage')
  render(
    <MemoryRouter initialEntries={['/app/notifications']}>
      <Routes>
        <Route path="/app/notifications" element={<NotificationsPage />} />
        <Route path="/" element={<p>Home route</p>} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
  )
  return rpc
}

describe('full Activity inbox', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => {
    cleanup()
    vi.unstubAllEnvs()
  })

  it('shows story, comment, attribution, time, and opens the exact conversation', async () => {
    const rpc = await mountPage()
    expect(
      await screen.findByRole('heading', { name: 'Activity' }),
    ).toBeVisible()
    expect(await screen.findByText('Synthetic story title')).toBeVisible()
    expect(screen.getByText(/A synthetic public comment\./)).toBeVisible()
    expect(screen.getByText('Anonymous')).toBeVisible()
    expect(
      document.querySelector('time[datetime="2026-12-27T10:15:00.000Z"]'),
    ).toBeVisible()
    await userEvent.click(
      screen.getByRole('button', {
        name: 'View comment on Synthetic story title',
      }),
    )
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        `/explore/published/${notice.story_id}?comment=${notice.comment_id}#comments`,
      ),
    )
    expect(rpc).toHaveBeenCalledWith('dd_mark_comment_notification_read', {
      p_notification_id: notice.id,
    })
  })

  it('does not send a redundant read request for an already-read item', async () => {
    const rpc = await mountPage({
      page: {
        items: [{ ...notice, read_at: '2026-12-28T09:00:00.000Z' }],
        has_more: false,
        next_cursor: null,
      },
      count: 0,
    })
    await userEvent.click(
      await screen.findByRole('button', {
        name: 'View comment on Synthetic story title',
      }),
    )
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        `/explore/published/${notice.story_id}?comment=${notice.comment_id}#comments`,
      ),
    )
    expect(rpc).not.toHaveBeenCalledWith('dd_mark_comment_notification_read', {
      p_notification_id: notice.id,
    })
  })

  it('shows empty, error, and MFA states without exposing the feed', async () => {
    await mountPage({
      page: { items: [], has_more: false, next_cursor: null },
      count: 0,
    })
    expect(await screen.findByText('No story activity yet.')).toBeVisible()
    cleanup()
    vi.resetModules()
    const { useAuth } = await import('../auth/AuthProvider')
    vi.mocked(useAuth).mockReturnValue({
      client: {
        rpc: vi.fn(async () => ({ data: null, error: { code: 'XX000' } })),
        auth: {
          mfa: {
            getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({
              data: { currentLevel: 'aal2', nextLevel: 'aal2' },
              error: null,
            }),
            listFactors: vi.fn(),
          },
        },
      },
      session: { user: { id: 'synthetic-owner', is_anonymous: false } },
    } as never)
    const { default: NotificationsPage } = await import('./NotificationsPage')
    render(
      <MemoryRouter initialEntries={['/app/notifications']}>
        <NotificationsPage />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Activity could not be confirmed',
    )
  })

  it('opens a like activity, marks only that item read, and keeps the two views', async () => {
    const like = {
      id: '80000000-0000-4000-8000-000000000002',
      kind: 'like',
      story_id: notice.story_id,
      story_title: 'Liked story',
      comment_id: null,
      parent_id: null,
      body: null,
      author: {
        kind: 'named',
        display_name: 'Reader One',
        username: 'reader_one',
        avatar: 'moon',
      },
      created_at: '2026-12-27T10:20:00.000Z',
      notification_created_at: '2026-12-27T10:20:00.000Z',
      read_at: null,
    }
    const rpc = await mountPage({
      page: { items: [], has_more: false, next_cursor: null },
      socialPage: { items: [like], has_more: false, next_cursor: null },
      count: 1,
    })
    expect(await screen.findByText('Liked your story.')).toBeVisible()
    expect(screen.getByRole('tab', { name: 'Following' })).toBeVisible()
    await userEvent.click(
      screen.getByRole('button', { name: 'View story Liked story' }),
    )
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        `/explore/published/${notice.story_id}`,
      ),
    )
    expect(rpc).toHaveBeenCalledWith('dd_mark_social_notification_read', {
      p_notification_id: like.id,
    })
    expect(
      screen.queryByRole('button', { name: /mark all as read/i }),
    ).not.toBeInTheDocument()
  })

  it('loads a private paginated following list and removes a writer only after confirmed unfollow', async () => {
    const writer = {
      username: 'writer_one',
      display_name: 'Writer One',
      avatar: 'moon',
    }
    const rpc = await mountPage({
      page: { items: [], has_more: false, next_cursor: null },
      count: 0,
      followingPage: {
        items: [writer],
        has_more: true,
        next_cursor: {
          display_name: writer.display_name,
          username: writer.username,
        },
      },
    })
    await userEvent.click(await screen.findByRole('tab', { name: 'Following' }))
    expect(
      await screen.findByRole('link', { name: /Writer One/ }),
    ).toHaveAttribute('href', '/u/writer_one')
    expect(rpc).toHaveBeenCalledWith('dd_my_following_page', {
      p_after_display_name: null,
      p_after_username: null,
      p_limit: 20,
    })
    expect(
      screen.getByRole('button', { name: 'Unfollow @writer_one' }),
    ).toBeVisible()
    await userEvent.click(
      screen.getByRole('button', { name: 'Load more writers' }),
    )
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('dd_my_following_page', {
        p_after_display_name: writer.display_name,
        p_after_username: writer.username,
        p_limit: 20,
      }),
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Unfollow @writer_one' }),
    )
    await waitFor(() =>
      expect(
        screen.queryByRole('link', { name: /Writer One/ }),
      ).not.toBeInTheDocument(),
    )
    expect(rpc).toHaveBeenCalledWith('dd_writer_follow', {
      handle: writer.username,
      enabled: false,
    })
    expect(rpc).not.toHaveBeenCalledWith(
      'dd_mark_comment_notification_read',
      expect.anything(),
    )
    expect(rpc).not.toHaveBeenCalledWith(
      'dd_mark_social_notification_read',
      expect.anything(),
    )
  })

  it('shows the guest activity empty state and asks a verified MFA account to step up', async () => {
    await mountPage({ anonymous: true })
    expect(await screen.findByText('No story activity yet.')).toBeVisible()
    cleanup()
    await mountPage({ aal: 'aal1', verifiedFactor: true })
    expect(
      await screen.findByRole('heading', { name: 'Verify your sign-in' }),
    ).toBeVisible()
  })
})
