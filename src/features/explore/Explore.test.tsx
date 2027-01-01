import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import Explore from './Explore'
import {
  discoveryCandidates,
  searchPublicProfiles,
  storiesByIds,
  storyPage,
} from '../community/communityApi'

const auth = vi.hoisted(() => ({
  client: {},
  session: null as null | { user: { id: string; is_anonymous: boolean } },
}))
vi.mock('../auth/AuthProvider', () => {
  return { useAuth: () => auth }
})
vi.mock('../journal/journalApi', async (original) => ({
  ...(await original<typeof import('../journal/journalApi')>()),
  journalEnabled: true,
}))
vi.mock('../community/PublicAuthor', () => ({
  PublicAuthor: () => <span>Writer</span>,
}))

beforeEach(() => {
  auth.session = null
  localStorage.clear()
  sessionStorage.clear()
  vi.clearAllMocks()
})
vi.mock('../community/communityApi', async (original) => ({
  ...(await original<typeof import('../community/communityApi')>()),
  communityEnabled: true,
  discoveryCandidates: vi.fn(),
  storyPage: vi.fn(),
  storiesByIds: vi.fn(),
  searchPublicProfiles: vi.fn(),
}))

it('shows people only for a matching search and keeps the story filters', async () => {
  vi.mocked(discoveryCandidates).mockResolvedValue({
    candidates: [],
    hasMore: false,
  })
  vi.mocked(storiesByIds).mockResolvedValue([])
  vi.mocked(storyPage).mockResolvedValue({ stories: [], more: false, count: 0 })
  vi.mocked(searchPublicProfiles)
    .mockResolvedValueOnce([
      {
        username: 'samplewriter',
        display_name: 'Sample Writer',
        bio: '',
        avatar: 'moon',
        visible: true,
        joined_month: '2026-12',
      },
    ])
    .mockResolvedValueOnce([])
  render(
    <MemoryRouter>
      <Explore />
    </MemoryRouter>,
  )
  expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
  expect(
    screen.getByRole('group', { name: 'Story topics' }),
  ).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'All stories' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Filters and sorting' })[0],
  )
  expect(screen.getByLabelText('Sort by')).toHaveValue('random')
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(searchPublicProfiles).not.toHaveBeenCalled()
  await waitFor(() =>
    expect(
      screen.queryByRole('dialog', { name: 'Filters and sorting' }),
    ).not.toBeInTheDocument(),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Personal' }))
  await waitFor(() =>
    expect(discoveryCandidates).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ category: 'Personal', search: '' }),
    ),
  )

  const search = screen.getByRole('searchbox')
  fireEvent.change(search, { target: { value: 'sample' } })
  expect(
    await screen.findByRole('heading', { name: 'People' }),
  ).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Sample Writer/ })).toHaveAttribute(
    'href',
    '/u/samplewriter',
  )
  await waitFor(() =>
    expect(discoveryCandidates).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ search: 'sample' }),
    ),
  )

  fireEvent.change(search, { target: { value: 'no match' } })
  expect(
    screen.queryByRole('heading', { name: 'People' }),
  ).not.toBeInTheDocument()
  await waitFor(() =>
    expect(searchPublicProfiles).toHaveBeenCalledWith(
      expect.anything(),
      'no match',
    ),
  )
  expect(
    screen.queryByRole('heading', { name: 'People' }),
  ).not.toBeInTheDocument()
})

it('uses chronological cursor sorting when Latest or Oldest is selected', async () => {
  vi.mocked(storyPage)
    .mockResolvedValueOnce({
      stories: [
        {
          id: 'first',
          title: 'First story',
          body: 'Text',
          published_at: '2026-12-01T12:00:00.000Z',
          public_username: null,
          public_category: 'Personal',
          public_tags: [],
        },
      ],
      more: true,
      count: 2,
    })
    .mockResolvedValueOnce({ stories: [], more: false, count: 2 })
    .mockResolvedValueOnce({ stories: [], more: false, count: 0 })
  vi.mocked(discoveryCandidates).mockResolvedValue({
    candidates: [],
    hasMore: false,
  })
  vi.mocked(storiesByIds).mockResolvedValue([])
  render(
    <MemoryRouter>
      <Explore />
    </MemoryRouter>,
  )
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Filters and sorting' })[0],
  )
  fireEvent.change(screen.getByLabelText('Sort by'), {
    target: { value: 'latest' },
  })
  fireEvent.click(
    screen.getByRole('button', { name: 'Apply filters and sort' }),
  )
  await waitFor(() =>
    expect(storyPage).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ oldest: false, after: undefined }),
    ),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Load more stories' }))
  await waitFor(() =>
    expect(storyPage).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        after: {
          id: 'first',
          published_at: '2026-12-01T12:00:00.000Z',
        },
      }),
    ),
  )
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Filters and sorting' })[0],
  )
  fireEvent.change(screen.getByLabelText('Sort by'), {
    target: { value: 'oldest' },
  })
  fireEvent.click(
    screen.getByRole('button', { name: 'Apply filters and sort' }),
  )
  await waitFor(() =>
    expect(storyPage).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ oldest: true, after: undefined }),
    ),
  )
})

it('loads only the authenticated following projection in its feed, newest first', async () => {
  auth.session = { user: { id: 'synthetic-reader', is_anonymous: false } }
  vi.mocked(storyPage).mockResolvedValue({
    stories: [
      {
        id: 'followed-story',
        title: 'From someone I follow',
        body: 'Published writing',
        published_at: '2026-12-31T12:00:00.000Z',
        public_username: 'followed_writer',
        public_category: 'Personal',
        public_tags: [],
      },
    ],
    more: false,
    count: 1,
  })
  render(
    <MemoryRouter initialEntries={['/explore?feed=following']}>
      <Explore />
    </MemoryRouter>,
  )
  expect(
    await screen.findByRole('heading', { name: 'From someone I follow' }),
  ).toBeVisible()
  await waitFor(() =>
    expect(storyPage).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ following: true, after: undefined }),
    ),
  )
  expect(screen.getByRole('button', { name: 'Following' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  auth.session = null
})
