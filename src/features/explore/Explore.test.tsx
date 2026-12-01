import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import Explore from './Explore'
import { searchPublicProfiles, storyPage } from '../community/communityApi'

vi.mock('../auth/AuthProvider', () => {
  const auth = { client: {}, session: null }
  return { useAuth: () => auth }
})
vi.mock('../journal/journalApi', async (original) => ({
  ...(await original<typeof import('../journal/journalApi')>()),
  journalEnabled: true,
}))
vi.mock('../community/communityApi', async (original) => ({
  ...(await original<typeof import('../community/communityApi')>()),
  communityEnabled: true,
  storyPage: vi.fn(),
  searchPublicProfiles: vi.fn(),
}))

it('shows people only for a matching search and keeps the story filters', async () => {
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
  expect(
    screen.getByLabelText('Sort public stories by date'),
  ).toBeInTheDocument()
  expect(searchPublicProfiles).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Work' }))
  await waitFor(() =>
    expect(storyPage).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ category: 'Work' }),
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
    expect(storyPage).toHaveBeenCalledWith(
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
