import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, vi, it, expect } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import ProfileSettings from './ProfileSettings'

const profile = {
  username: 'qa_writer', display_name: 'QA Writer', bio: '', avatar: 'leaf',
  visible: false, joined_month: null,
}
const mocks = vi.hoisted(() => ({
  myProfile: vi.fn(), saveProfile: vi.fn(), storyPage: vi.fn(), defaults: vi.fn(),
}))
vi.mock('../auth/AuthProvider', () => {
  const client = { rpc: mocks.defaults }
  return { useAuth: () => ({ client, session: null }) }
})
vi.mock('../auth/Account', () => ({ default: () => null }))
vi.mock('./communityApi', async (original) => ({
  ...(await original()), avatars: { leaf: '❧' },
  myProfile: mocks.myProfile, saveProfile: mocks.saveProfile,
  storyPage: mocks.storyPage,
}))
vi.mock('./PublicProfile', () => ({
  PublicProfileSurface: ({ storyCount }: { storyCount: number }) =>
    <output data-testid="preview-count">{storyCount}</output>,
}))
vi.mock('../profile-images/ProfileImage', () => ({ usePublicImages: () => ({}) }))
vi.mock('../profile-images/api', () => ({ profileImagesEnabled: false }))
vi.mock('./liveRhythm', () => ({ liveRhythmEnabled: false }))
vi.mock('./PublicRhythmControl', () => ({ default: () => null }))
vi.mock('./PublicStreakControl', () => ({ default: () => null }))
vi.mock('./WritingVisibilityControl', () => ({ default: () => null }))

beforeEach(() => {
  mocks.myProfile.mockReset()
  mocks.saveProfile.mockReset()
  mocks.storyPage.mockReset()
  mocks.defaults.mockResolvedValue({ data: false, error: null })
})

it('refreshes the story preview after profile visibility is confirmed', async () => {
  let saved = false
  mocks.myProfile.mockResolvedValue(profile)
  mocks.saveProfile.mockImplementation(async () => {
    saved = true
    return { ...profile, visible: true }
  })
  mocks.storyPage.mockImplementation(async () => ({
    stories: saved ? [{}] : [], count: saved ? 1 : 0, more: false,
  }))
  render(<MemoryRouter><ProfileSettings /></MemoryRouter>)
  await screen.findByDisplayValue('qa_writer')
  expect(mocks.storyPage).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
  expect(await screen.findByTestId('preview-count')).toHaveTextContent('0')
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Make my profile public' }))
  fireEvent.click(screen.getByRole('button', { name: 'Review profile changes' }))
  fireEvent.click(screen.getByRole('button', { name: 'Apply profile changes' }))
  await screen.findByText('Profile updated.')
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
  await waitFor(() => expect(screen.getByTestId('preview-count')).toHaveTextContent('1'))
  expect(mocks.saveProfile).toHaveBeenCalledOnce()
})

it('checks public visibility for a new account and clearly reviews its sharing defaults', async () => {
  mocks.myProfile.mockResolvedValue(null)
  mocks.defaults.mockResolvedValue({ data: true, error: null })
  mocks.saveProfile.mockImplementation(async (_client, next) => next)
  render(<MemoryRouter><ProfileSettings /></MemoryRouter>)

  const visibility = await screen.findByRole('checkbox', {
    name: 'Make my profile public',
  })
  expect(visibility).toBeChecked()
  fireEvent.change(screen.getByLabelText('Username'), {
    target: { value: 'new_writer' },
  })
  fireEvent.change(screen.getByLabelText('Public display name'), {
    target: { value: 'New writer' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Review profile changes' }))
  const review = screen.getByRole('dialog', { name: 'Apply profile changes?' })
  expect(mocks.saveProfile).not.toHaveBeenCalled()
  expect(review).toHaveTextContent('Profile photos you add will be public by default')
  expect(review).toHaveTextContent('Banners you add will be public by default')
  expect(review).toHaveTextContent('Writing activity stays hidden until its separate confirmation')
  expect(review).toHaveTextContent('Journal entries, titles, moods and text stay private')
  expect(review).toHaveTextContent('Stories are not published by this setting')
  fireEvent.click(screen.getByRole('button', { name: 'Apply profile changes' }))
  await waitFor(() => expect(mocks.saveProfile).toHaveBeenCalledOnce())
  expect(mocks.saveProfile.mock.calls[0][1].visible).toBe(true)
})

it('keeps a saved profile visibility choice even if the account has the new-account marker', async () => {
  mocks.myProfile.mockResolvedValue(profile)
  mocks.defaults.mockResolvedValue({ data: true, error: null })
  mocks.saveProfile.mockResolvedValue(profile)
  render(<MemoryRouter><ProfileSettings /></MemoryRouter>)
  expect(await screen.findByRole('checkbox', { name: 'Make my profile public' }))
    .not.toBeChecked()
})

it('previews a new handle without fetching another writer’s stories or saving', async () => {
  mocks.myProfile.mockResolvedValue(null)
  render(<MemoryRouter><ProfileSettings /></MemoryRouter>)
  await waitFor(() => expect(screen.getByLabelText('Username')).toBeEnabled())
  fireEvent.change(screen.getByLabelText('Username'), {
    target: { value: '@Another_Writer' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
  expect(await screen.findByTestId('preview-count')).toHaveTextContent('0')
  expect(mocks.storyPage).not.toHaveBeenCalled()
  expect(mocks.saveProfile).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  expect(screen.getByLabelText('Username')).toHaveValue('another_writer')
})
