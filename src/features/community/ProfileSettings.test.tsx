import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { vi, it, expect } from 'vitest'
import ProfileSettings from './ProfileSettings'

const profile = {
  username: 'qa_writer', display_name: 'QA Writer', bio: '', avatar: 'leaf',
  visible: false, joined_month: null,
}
const mocks = vi.hoisted(() => ({
  myProfile: vi.fn(), saveProfile: vi.fn(), storyPage: vi.fn(),
}))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ client: {}, session: null }),
}))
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
  render(<ProfileSettings />)
  expect(await screen.findByTestId('preview-count')).toHaveTextContent('0')
  fireEvent.click(screen.getByRole('checkbox', { name: 'Make my profile public' }))
  fireEvent.click(screen.getByRole('button', { name: 'Review profile changes' }))
  fireEvent.click(screen.getByRole('button', { name: 'Apply profile changes' }))
  await waitFor(() => expect(screen.getByTestId('preview-count')).toHaveTextContent('1'))
  expect(mocks.saveProfile).toHaveBeenCalledOnce()
})
