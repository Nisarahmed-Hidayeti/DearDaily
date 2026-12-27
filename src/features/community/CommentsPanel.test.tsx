import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../auth/AuthProvider', () => ({ useAuth: vi.fn() }))

const storyId = '20000000-0000-4000-8000-000000000001'
const threadId = '30000000-0000-4000-8000-000000000001'
const identityEpoch = '40000000-0000-4000-8000-000000000001'
const confirmedComment = {
  id: '50000000-0000-4000-8000-000000000002',
  parent_id: null,
  body: 'A careful thought',
  created_at: '2026-12-19T10:01:00Z',
  author: { kind: 'named' as const, display_name: 'Reader Name', username: 'reader_name', avatar: 'moon' },
  reply_count: 0,
}

function clientFor(
  account: { id: string; is_anonymous: boolean } | null,
  rpcOverrides: Record<string, (...args: unknown[]) => unknown> = {},
) {
  const rpc = vi.fn(async (name: string, args?: Record<string, unknown>) => {
    if (rpcOverrides[name]) return rpcOverrides[name](args)
    if (name === 'dd_comments_rollout_enabled')
      return { data: true, error: null }
    if (name === 'dd_owner_comment_settings')
      return {
        data: { is_owner: false },
        error: null,
      }
    if (name === 'dd_current_public_identity')
      return {
        data: {
          display_name: 'Reader Name',
          username: 'reader_name',
          avatar: 'moon',
          identity_epoch: identityEpoch,
        },
        error: null,
      }
    if (name === 'dd_get_comment_roots')
      return {
        data: {
          available: true,
          thread_id: threadId,
          mode: 'both',
          total_count: 1,
          roots: [
            {
              id: '50000000-0000-4000-8000-000000000001',
              parent_id: null,
              body: '<script>plain text only</script>',
              created_at: '2026-12-19T10:00:00Z',
              author: { kind: 'anonymous', label: 'Anonymous' },
              reply_count: 0,
            },
          ],
          has_more: false,
          next_cursor: null,
        },
        error: null,
      }
    if (name === 'dd_comment_viewer_state')
      return { data: { items: [] }, error: null }
    if (name === 'dd_post_comment')
      return { data: { confirmed: true, available: true, comment: confirmedComment }, error: null }
    if (name === 'dd_reconcile_comment_request')
      return { data: { confirmed: false }, error: null }
    return { data: null, error: null }
  })
  return {
    client: {
      rpc,
      auth: {
        mfa: {
          getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({
            data: { currentLevel: 'aal1', nextLevel: 'aal1' },
            error: null,
          }),
          listFactors: vi.fn().mockResolvedValue({
            data: { totp: [], phone: [], webauthn: [], recovery_code: [] },
            error: null,
          }),
        },
      },
    },
    rpc,
    session: account
      ? { user: { id: account.id, is_anonymous: account.is_anonymous } }
      : null,
  }
}

async function mountPanel(
  account: { id: string; is_anonymous: boolean } | null,
  initialEntry = '/',
  rpcOverrides: Record<string, (...args: unknown[]) => unknown> = {},
) {
  vi.stubEnv('VITE_ENABLE_COMMUNITY', 'true')
  vi.stubEnv('VITE_ENABLE_COMMENTS', 'true')
  vi.resetModules()
  const { useAuth } = await import('../auth/AuthProvider')
  const fixture = clientFor(account, rpcOverrides)
  vi.mocked(useAuth).mockReturnValue({
    client: fixture.client,
    session: fixture.session,
  } as never)
  const { default: CommentsPanel } = await import('./CommentsPanel')
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <CommentsPanel storyId={storyId} />
    </MemoryRouter>,
  )
  return fixture
}

describe('published story comments', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllEnvs()
  })

  it('shows public comments as text and does not offer temporary accounts a composer', async () => {
    await mountPanel({ id: 'temporary-user', is_anonymous: true })
    expect(await screen.findByText('<script>plain text only</script>')).toBeVisible()
    expect(document.querySelectorAll('script')).toHaveLength(0)
    expect(screen.queryByLabelText('Write a comment')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Sign in/ })).toHaveAttribute(
      'href',
      `/auth/sign-in?next=${encodeURIComponent(`/explore/published/${storyId}`)}`,
    )
  })

  it('posts with an explicit identity mode and preserves the account profile epoch', async () => {
    const fixture = await mountPanel({ id: 'permanent-user', is_anonymous: false })
    const user = userEvent.setup()
    const composer = await screen.findByLabelText('Write a comment')
    await user.type(composer, 'A careful thought')
    await user.click(screen.getByRole('radio', { name: 'Reader Name' }))
    await user.click(screen.getByRole('button', { name: 'Post' }))
    await waitFor(() =>
      expect(fixture.rpc).toHaveBeenCalledWith(
        'dd_post_comment',
        expect.objectContaining({
          p_story_id: storyId,
          p_thread_id: threadId,
          p_body: 'A careful thought',
          p_mode: 'named',
          p_identity_epoch: identityEpoch,
          p_request_id: expect.any(String),
        }),
      ),
    )
    await waitFor(() => expect(composer).toHaveValue(''))
    expect(screen.getByRole('radio', { name: 'Anonymous' })).toBeChecked()
  })

  it('opens the exact activity comment with its story title and safe attribution', async () => {
    const commentId = '50000000-0000-4000-8000-000000000042'
    const fixture = await mountPanel(
      { id: 'permanent-user', is_anonymous: false },
      `/explore/published/${storyId}?comment=${commentId}`,
      {
        dd_my_comment_notification_target: () => ({
          data: {
            story_id: storyId,
            comment_id: commentId,
            parent_id: null,
            story_title: 'A public story title',
            body: 'The selected activity comment',
            author: { kind: 'anonymous', label: 'Anonymous' },
            created_at: '2026-12-27T10:15:00.000Z',
          },
          error: null,
        }),
      },
    )
    expect(
      await screen.findByRole('article', {
        name: 'Comment on A public story title',
      }),
    ).toBeInTheDocument()
    expect(screen.getByText('“The selected activity comment”')).toBeVisible()
    expect(screen.getByText(/Anonymous ·/)).toBeVisible()
    expect(fixture.rpc).toHaveBeenCalledWith(
      'dd_my_comment_notification_target',
      { p_comment_id: commentId },
    )
  })

  it('requires a fresh affirmative choice before posting to a named-only story', async () => {
    vi.stubEnv('VITE_ENABLE_COMMUNITY', 'true')
    vi.stubEnv('VITE_ENABLE_COMMENTS', 'true')
    vi.resetModules()
    const { useAuth } = await import('../auth/AuthProvider')
    const fixture = clientFor(
      { id: 'permanent-user', is_anonymous: false },
      {
        dd_get_comment_roots: () => ({
          data: {
            available: true,
            thread_id: threadId,
            mode: 'named',
            total_count: 0,
            roots: [],
            has_more: false,
            next_cursor: null,
          },
          error: null,
        }),
      },
    )
    vi.mocked(useAuth).mockReturnValue({
      client: fixture.client,
      session: fixture.session,
    } as never)
    const { default: CommentsPanel } = await import('./CommentsPanel')
    render(<MemoryRouter><CommentsPanel storyId={storyId} /></MemoryRouter>)
    const composer = await screen.findByLabelText('Write a comment')
    await userEvent.type(composer, 'I choose to post with my profile')
    const named = screen.getByRole('radio', { name: 'Reader Name' })
    expect(named).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Post' })).toBeDisabled()
    await userEvent.click(named)
    expect(named).toBeChecked()
    expect(screen.getByRole('button', { name: 'Post' })).toBeEnabled()
  })

  it('keeps the draft when a post cannot be reconciled', async () => {
    vi.stubEnv('VITE_ENABLE_COMMUNITY', 'true')
    vi.stubEnv('VITE_ENABLE_COMMENTS', 'true')
    vi.resetModules()
    const { useAuth } = await import('../auth/AuthProvider')
    const fixture = clientFor(
      { id: 'permanent-user', is_anonymous: false },
      {
        dd_post_comment: () => ({
          data: null,
          error: { code: '08006' },
        }),
        dd_reconcile_comment_request: () => ({ data: null, error: new Error() }),
      },
    )
    vi.mocked(useAuth).mockReturnValue({
      client: fixture.client,
      session: fixture.session,
    } as never)
    const { default: CommentsPanel } = await import('./CommentsPanel')
    render(<MemoryRouter><CommentsPanel storyId={storyId} /></MemoryRouter>)
    const user = userEvent.setup()
    const composer = await screen.findByLabelText('Write a comment')
    await user.type(composer, 'Keep this draft')
    await user.click(screen.getByRole('button', { name: 'Post' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Your writing is still here')
    expect(composer).toHaveValue('Keep this draft')
  })
})
