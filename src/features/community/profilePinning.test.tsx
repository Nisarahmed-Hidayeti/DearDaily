import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { it, expect, vi } from 'vitest'
import PublicProfile from './PublicProfile'
import { navigateToNotFound } from '../../app/navigateToNotFound'

const auth = vi.hoisted(() => ({ useAuth: vi.fn(), storyPage: vi.fn() }))
vi.mock('../auth/AuthProvider', () => ({ useAuth: auth.useAuth }))
vi.mock('./liveRhythm', () => ({ liveRhythmEnabled: false }))
vi.mock('../profile-images/ProfileImage', () => ({
  ProfileImage: () => null,
  usePublicImages: () => null,
}))
vi.mock('./communityApi', async (original) => ({
  ...(await original<typeof import('./communityApi')>()),
  communityEnabled: true,
  storyPage: auth.storyPage,
}))
vi.mock('../../app/navigateToNotFound', () => ({ navigateToNotFound: vi.fn() }))

const profile = {
  username: 'writer_test',
  display_name: 'Test writer',
  bio: '',
  avatar: 'leaf',
  visible: true,
  joined_month: null,
}
const story = {
  id: 'synthetic',
  title: 'Disposable story',
  public_username: profile.username,
  published_at: '2026-11-30T00:00:00Z',
}
function openProfile(owner: boolean) {
  let pinned = !owner
  const rpc = vi.fn(async (action, args) => {
    if (action === 'my_public_profile')
      return {
        data: owner ? profile : { ...profile, username: 'other_writer' },
      }
    if (action === 'set_profile_story_pin') pinned = args.pinned
    if (action === 'dd_writer_follow') return { data: false, error: null }
    return { error: null }
  })
  auth.storyPage.mockImplementation(async () => ({
    stories: [{ ...story, pinned_at: pinned ? story.published_at : null }],
    count: 1,
    more: false,
  }))
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: async () => ({ data: profile }),
  }
  auth.useAuth.mockReturnValue({
    client: { from: () => query, rpc },
    session: { user: { id: owner ? 'owner' : 'visitor' } },
  })
  render(
    <MemoryRouter initialEntries={['/u/writer_test']}>
      <Routes>
        <Route path="/u/:username" element={<PublicProfile />} />
      </Routes>
    </MemoryRouter>,
  )
  return rpc
}

it('lets the confirmed owner pin and unpin directly on their story card', async () => {
  const rpc = openProfile(true)
  const card = within(await screen.findByRole('article', { hidden: true }))
  fireEvent.click(
    await card.findByRole('button', {
      name: 'Pin Disposable story',
      hidden: true,
    }),
  )
  expect(rpc).toHaveBeenCalledWith('set_profile_story_pin', {
    target: story.id,
    pinned: true,
  })
  fireEvent.click(
    await card.findByRole('button', {
      name: 'Unpin Disposable story',
      hidden: true,
    }),
  )
  expect(rpc).toHaveBeenCalledWith('set_profile_story_pin', {
    target: story.id,
    pinned: false,
  })
  expect(
    await card.findByRole('button', {
      name: 'Pin Disposable story',
      hidden: true,
    }),
  ).toBeInTheDocument()
})

it('shows a read-only pin to signed-in visitors', async () => {
  const rpc = openProfile(false)
  expect(
    await screen.findByRole('img', { name: 'Pinned story', hidden: true }),
  ).toBeInTheDocument()
  expect(
    screen.queryByRole('button', {
      name: /pin Disposable story/i,
      hidden: true,
    }),
  ).toBeNull()
  await vi.waitFor(() =>
    expect(rpc).toHaveBeenCalledWith('dd_writer_follow', {
      handle: profile.username,
      enabled: null,
    }),
  )
  expect(rpc.mock.calls.map(([action]) => action)).toEqual([
    'my_public_profile',
    'public_profile_theme',
    'public_profile_stats',
    'dd_writer_follow',
  ])
})

it('routes a confirmed missing public profile through the server 404', async () => {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: async () => ({ data: null, error: null }),
  }
  auth.useAuth.mockReturnValue({
    client: { from: () => query, rpc: vi.fn() },
    session: null,
  })
  auth.storyPage.mockResolvedValue({ stories: [], count: 0, more: false })
  render(
    <MemoryRouter initialEntries={['/u/missing_synthetic_writer']}>
      <Routes>
        <Route path="/u/:username" element={<PublicProfile />} />
      </Routes>
    </MemoryRouter>,
  )
  await screen.findByRole('heading', {
    name: 'This public profile is not available.',
  })
  await vi.waitFor(() => expect(navigateToNotFound).toHaveBeenCalledOnce())
})
