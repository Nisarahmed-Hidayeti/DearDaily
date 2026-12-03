import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import PublishedManager from './PublishedManager'

const mocks = vi.hoisted(() => ({
  listOwnStoryIds: vi.fn(),
  myProfile: vi.fn(),
  restoreStoryByline: vi.fn(),
  client: null as unknown,
  session: null as unknown,
}))

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ client: mocks.client, session: mocks.session }),
}))
vi.mock('../journal/journalApi', () => ({
  unpublishStory: vi.fn(),
}))
vi.mock('./communityApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./communityApi')>()),
  listOwnStoryIds: mocks.listOwnStoryIds,
  myProfile: mocks.myProfile,
  restoreStoryByline: mocks.restoreStoryByline,
}))

const stories = [
  {
    id: 'attributed',
    title: 'Attributed story',
    body: 'Public words',
    published_at: '2026-11-30T00:00:00Z',
    public_username: 'writer_test',
    public_category: 'Personal',
    public_tags: [],
  },
  {
    id: 'legacy-anonymous',
    title: 'Legacy anonymous story',
    body: 'Public words',
    published_at: '2026-11-29T00:00:00Z',
    public_username: null,
    public_category: 'Personal',
    public_tags: [],
  },
]

function openManager(visible: boolean) {
  const query = {
    select: vi.fn().mockReturnThis(),
    in: vi.fn().mockResolvedValue({ data: stories, error: null }),
  }
  mocks.client = { from: vi.fn(() => query) }
  mocks.session = { user: { id: 'owner' } }
  mocks.listOwnStoryIds.mockResolvedValue(stories.map((story) => story.id))
  mocks.myProfile.mockResolvedValue({
    username: 'writer_test',
    display_name: 'Test writer',
    bio: '',
    avatar: 'leaf',
    visible,
    joined_month: null,
  })
  mocks.restoreStoryByline.mockResolvedValue('writer_test')
  render(
    <MemoryRouter>
      <PublishedManager />
    </MemoryRouter>,
  )
}

describe('published story byline recovery', () => {
  it('restores only the story explicitly confirmed by the owner', async () => {
    const user = userEvent.setup()
    openManager(true)
    await screen.findByText('Legacy anonymous story')
    await user.click(screen.getByRole('button', { name: 'Restore byline' }))
    expect(mocks.restoreStoryByline).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Confirm byline' }))
    await waitFor(() =>
      expect(mocks.restoreStoryByline).toHaveBeenCalledWith(
        mocks.client,
        'legacy-anonymous',
      ),
    )
    expect(
      screen.queryByRole('button', {
        name: 'Restore bylines to all anonymous stories',
      }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText('Legacy anonymous story').parentElement,
    ).toHaveTextContent('@writer_test')
  })

  it('does not offer byline restoration while the public profile is hidden', async () => {
    openManager(false)
    await screen.findByText('Legacy anonymous story')
    expect(
      screen.queryByRole('button', {
        name: 'Restore bylines to all anonymous stories',
      }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Restore byline' }),
    ).not.toBeInTheDocument()
  })
})
