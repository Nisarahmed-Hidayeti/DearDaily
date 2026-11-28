import { act, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { PublishedStory } from './Explore'
import { readStories } from '../journal/journalApi'
import { storyPage } from '../community/communityApi'

const auth = vi.hoisted(() => ({ client: {}, session: null }))
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => auth }))
vi.mock('../journal/journalApi', async (original) => ({
  ...(await original<typeof import('../journal/journalApi')>()),
  readStories: vi.fn(),
}))
vi.mock('../community/communityApi', async (original) => ({
  ...(await original<typeof import('../community/communityApi')>()),
  communityEnabled: true,
  storyPage: vi.fn(),
}))
vi.mock('../community/PublicAuthor', () => ({ PublicAuthor: () => null }))
vi.mock('../community/ReportStory', () => ({ default: () => null }))

it('keeps the story readable after related requests fail and rechecks visibility on focus', async () => {
  const story = {
    id: 'fixture',
    title: 'Public fixture',
    body: 'Synthetic content',
    public_username: 'synthetic',
    published_at: '2026-11-29T00:00:00Z',
  }
  vi.mocked(readStories)
    .mockResolvedValueOnce([story])
    .mockResolvedValueOnce([])
  vi.mocked(storyPage).mockRejectedValueOnce(new Error('offline'))
  render(
    <MemoryRouter initialEntries={['/explore/fixture']}>
      <Routes>
        <Route path="/explore/:id" element={<PublishedStory />} />
      </Routes>
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { name: 'Public fixture' })
  await waitFor(() => expect(storyPage).toHaveBeenCalledOnce())
  expect(screen.queryByRole('alert')).toBeNull()
  expect(readStories).toHaveBeenCalledOnce()

  await act(async () => window.dispatchEvent(new Event('focus')))
  expect(screen.queryByRole('heading', { name: 'Public fixture' })).toBeNull()
  expect(readStories).toHaveBeenCalledTimes(2)
})
