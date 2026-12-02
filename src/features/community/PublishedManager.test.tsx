import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import PublishedManager from './PublishedManager'

const mocks = vi.hoisted(() => ({
  listOwnStoryIds: vi.fn(),
  myProfile: vi.fn(),
  restoreAllStoryBylines: vi.fn(),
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
  restoreAllStoryBylines: mocks.restoreAllStoryBylines,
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
  mocks.restoreAllStoryBylines.mockResolvedValue({
    username: 'writer_test',
    restored: 1,
  })
  render(
    <MemoryRouter>
      <PublishedManager />
    </MemoryRouter>,
  )
}

describe('published story byline recovery', () => {
  it('requires confirmation before restoring every anonymous public story', async () => {
    const user = userEvent.setup()
    openManager(true)

    await screen.findByText('Legacy anonymous story')
    await user.click(
      screen.getByRole('button', {
        name: 'Restore bylines to all anonymous stories',
      }),
    )
    expect(
      screen.getByText(/current public profile name on every anonymous story/i),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Restore all bylines' }))

    await waitFor(() =>
      expect(mocks.restoreAllStoryBylines).toHaveBeenCalledOnce(),
    )
    expect(
      await screen.findByText('Your name now appears on 1 public story.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Anonymous writer')).not.toBeInTheDocument()
    expect(
      screen.getByText('Legacy anonymous story').parentElement?.parentElement,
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
