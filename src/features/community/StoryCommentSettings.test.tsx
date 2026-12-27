import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../auth/AuthProvider', () => ({ useAuth: vi.fn() }))

const storyId = '60000000-0000-4000-8000-000000000001'

async function mountSettings() {
  vi.stubEnv('VITE_ENABLE_COMMUNITY', 'true')
  vi.stubEnv('VITE_ENABLE_COMMENTS', 'true')
  vi.resetModules()
  const { useAuth } = await import('../auth/AuthProvider')
  const rpc = vi.fn(async (name: string, args?: Record<string, unknown>) => {
    if (name === 'dd_owner_comment_settings')
      return {
        data: {
          is_owner: true,
          discussion_id: '70000000-0000-4000-8000-000000000001',
          mode: 'off',
          notifications_enabled: false,
          restorable_discussions: [],
        },
        error: null,
      }
    if (name === 'dd_set_story_comment_settings')
      return {
        data: {
          is_owner: true,
          mode: args?.p_mode,
          notifications_enabled: args?.p_notifications,
        },
        error: null,
      }
    return { data: null, error: null }
  })
  vi.mocked(useAuth).mockReturnValue({
    client: { rpc },
    session: { user: { id: 'synthetic-writer', is_anonymous: false } },
  } as never)
  const { default: StoryCommentSettings } =
    await import('./StoryCommentSettings')
  render(<StoryCommentSettings storyId={storyId} knownOwner />)
  return rpc
}

describe('writer story comment settings', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => {
    cleanup()
    vi.unstubAllEnvs()
  })

  it('starts Off and requires confirmation before reopening comments', async () => {
    const rpc = await mountSettings()
    const user = userEvent.setup()
    await user.click(screen.getByText('Comments on this story'))
    const mode = await screen.findByLabelText('Who can comment')
    expect(mode).toHaveValue('off')
    await user.selectOptions(mode, 'both')
    expect(
      screen.queryByLabelText(/in-app notifications/),
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save choices' }))

    const dialog = await screen.findByRole('dialog', {
      name: 'Reopen this conversation?',
    })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(rpc).not.toHaveBeenCalledWith(
      'dd_set_story_comment_settings',
      expect.anything(),
    )

    await user.click(screen.getByRole('button', { name: 'Save choices' }))
    const confirmation = await screen.findByRole('dialog', {
      name: 'Reopen this conversation?',
    })
    await user.click(
      within(confirmation).getByRole('button', { name: 'Reopen conversation' }),
    )
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('dd_set_story_comment_settings', {
        p_story_id: storyId,
        p_mode: 'both',
        p_notifications: true,
        p_confirm_reopen: true,
      }),
    )
    expect(
      await screen.findByText('Story comment settings saved.'),
    ).toBeVisible()
  })
})
