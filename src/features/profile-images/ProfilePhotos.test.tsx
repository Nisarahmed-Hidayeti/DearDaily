import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { ProfilePhotos } from './ProfilePhotos'
const mocks = vi.hoisted(() => ({
  client: {
    rpc: vi.fn().mockResolvedValue({ data: true, error: null }),
    functions: {
      invoke: vi.fn().mockResolvedValue({
        data: { cleaned: true, pending: 0 },
        error: null,
      }),
    },
  },
  own: vi.fn(),
  save: vi.fn(),
  upload: vi.fn(),
}))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    client: mocks.client,
    session: { user: { id: 'account-a' } },
  }),
}))
vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  profileImagesEnabled: true,
  ownImages: mocks.own,
  saveImages: mocks.save,
  uploadProfileImage: mocks.upload,
}))
vi.mock('./ProfileImage', () => ({
  ProfileImage: ({
    fallback,
    asset,
  }: {
    fallback: React.ReactNode
    asset?: string
  }) => (
    <span data-testid="image-preview" data-asset={asset}>
      {fallback}
    </span>
  ),
}))
vi.mock('./ImageCropDialog', () => ({
  ImageCropDialog: ({
    onUse,
    onClose,
    publicByDefault,
  }: {
    onUse: (b: Blob) => Promise<void>
    onClose: () => void
    publicByDefault?: boolean
  }) => (
    <div role="dialog" aria-label="Crop fixture">
      {publicByDefault && <p>Public sharing is on by default.</p>}
      <button
        onClick={() =>
          void onUse(new Blob(['prepared'], { type: 'image/webp' }))
        }
      >
        Use crop fixture
      </button>
      <button onClick={onClose}>Cancel crop</button>
    </div>
  ),
}))
const avatar = '95000000-0000-4000-8000-000000000001',
  banner = '95000000-0000-4000-8000-000000000002'
const empty = {
  avatar_asset: null,
  banner_asset: null,
  share_avatar: false,
  share_banner: false,
  banner_position: 50,
  version: 0,
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.client.rpc.mockResolvedValue({ data: true, error: null })
  mocks.own.mockResolvedValue(empty)
  mocks.upload.mockResolvedValue(avatar)
  mocks.save.mockImplementation(async (_c, v) => ({
    ...v,
    version: v.version + 1,
  }))
})
it('automatically saves a newly cropped photo privately before deliberate sharing', async () => {
  const user = userEvent.setup()
  render(<ProfilePhotos fallback="☾" publicVisible />)
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Change photo' })).toBeEnabled(),
  )
  await user.upload(
    screen.getByLabelText('Upload profile photo'),
    new File(['fixture'], 'photo.png', { type: 'image/png' }),
  )
  await user.click(screen.getByRole('button', { name: 'Use crop fixture' }))
  const consent = await screen.findByRole('checkbox', {
    name: /Show my photo publicly/,
  })
  expect(consent).not.toBeChecked()
  await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1))
  expect(mocks.save.mock.calls[0][1]).toMatchObject({
    avatar_asset: avatar,
    share_avatar: false,
    version: 0,
  })
  await user.click(consent)
  await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(2))
  expect(mocks.save.mock.calls[1][1]).toMatchObject({
    avatar_asset: avatar,
    share_avatar: true,
    banner_asset: null,
    version: 1,
  })
  expect(screen.queryByRole('button', { name: 'Save photos' })).toBeNull()
})
it('defaults a new account photo to public and discloses that before use', async () => {
  const user = userEvent.setup()
  render(
    <ProfilePhotos fallback="☾" publicVisible shareByDefault />,
  )
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Change photo' })).toBeEnabled(),
  )
  await user.upload(
    screen.getByLabelText('Upload profile photo'),
    new File(['fixture'], 'photo.png', { type: 'image/png' }),
  )
  expect(await screen.findByText('Public sharing is on by default.')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Use crop fixture' }))
  expect(
    await screen.findByRole('checkbox', { name: /Show my photo publicly/ }),
  ).toBeChecked()
  await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce())
  expect(mocks.save.mock.calls[0][1]).toMatchObject({
    avatar_asset: avatar,
    share_avatar: true,
  })
})
it('shows both new-account photo defaults before images exist and saves opt-outs', async () => {
  const user = userEvent.setup()
  render(<ProfilePhotos fallback="☾" publicVisible shareByDefault />)
  const photo = await screen.findByRole('checkbox', {
    name: 'Show my photo publicly',
  })
  const bannerChoice = screen.getByRole('checkbox', {
    name: 'Show my banner publicly',
  })
  expect(photo).toBeChecked()
  expect(bannerChoice).toBeChecked()
  expect(photo).toBeEnabled()
  expect(bannerChoice).toBeEnabled()
  await user.click(photo)
  expect(mocks.client.rpc).toHaveBeenCalledWith(
    'set_my_new_account_photo_defaults',
    { show_avatar: false, show_banner: true },
  )
  expect(photo).not.toBeChecked()
  expect(mocks.save).not.toHaveBeenCalled()
  await user.click(bannerChoice)
  expect(mocks.client.rpc).toHaveBeenLastCalledWith(
    'set_my_new_account_photo_defaults',
    { show_avatar: false, show_banner: false },
  )
  expect(bannerChoice).not.toBeChecked()
})
it('preserves the photo default across upload before profile confirmation', async () => {
  mocks.save.mockImplementation(async (_client, value) => {
    const savedValue = { ...value, version: value.version + 1 }
    mocks.own.mockResolvedValue(savedValue)
    return savedValue
  })
  const user = userEvent.setup()
  const { rerender } = render(
    <ProfilePhotos fallback="☾" publicVisible={false} shareByDefault />,
  )
  await user.upload(
    screen.getByLabelText('Upload profile photo'),
    new File(['fixture'], 'photo.png', { type: 'image/png' }),
  )
  expect(await screen.findByText('Public sharing is on by default.')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Use crop fixture' }))
  await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce())
  expect(mocks.save.mock.calls[0][1]).toMatchObject({
    avatar_asset: avatar,
    share_avatar: false,
  })

  rerender(<ProfilePhotos fallback="☾" publicVisible shareByDefault />)
  await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(2))
  expect(mocks.save.mock.calls[1][1]).toMatchObject({
    avatar_asset: avatar,
    share_avatar: true,
  })
})
it('lets a new account turn off photo sharing before confirming profile visibility', async () => {
  const user = userEvent.setup()
  render(<ProfilePhotos fallback="☾" publicVisible={false} shareByDefault />)
  const photo = await screen.findByRole('checkbox', {
    name: 'Show my photo publicly',
  })
  expect(photo).toBeChecked()
  expect(photo).toBeEnabled()
  await user.click(photo)
  expect(mocks.client.rpc).toHaveBeenCalledWith(
    'set_my_new_account_photo_defaults',
    { show_avatar: false, show_banner: true },
  )
  expect(photo).not.toBeChecked()
  expect(mocks.save).not.toHaveBeenCalled()
})
it('cannot share private photos while the public profile is hidden', async () => {
  mocks.own.mockResolvedValue({ ...empty, avatar_asset: avatar })
  const user = userEvent.setup()
  render(<ProfilePhotos fallback="❧" publicVisible={false} />)
  expect(
    await screen.findByRole('checkbox', { name: /Show my photo publicly/ }),
  ).toBeDisabled()
  await user.click(
    screen.getByRole('button', { name: 'Remove photo · use icon' }),
  )
  await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1))
  expect(mocks.save.mock.calls[0][1]).toMatchObject({
    avatar_asset: null,
    share_avatar: false,
  })
})
it('clears photo-sharing consent and autosaves it when the profile becomes private', async () => {
  const initial = {
    ...empty,
    avatar_asset: avatar,
    banner_asset: banner,
    share_avatar: true,
    version: 3,
  }
  mocks.own
    .mockResolvedValueOnce(initial)
    .mockResolvedValueOnce({ ...initial, share_avatar: false, version: 4 })
  const { rerender } = render(<ProfilePhotos fallback="☾" publicVisible />)
  expect(
    await screen.findByRole('checkbox', { name: /Show my photo publicly/ }),
  ).toBeChecked()
  fireEvent.change(screen.getByRole('slider', { name: 'Banner position' }), {
    target: { value: '75' },
  })

  rerender(<ProfilePhotos fallback="☾" publicVisible={false} />)

  expect(
    await screen.findByRole('checkbox', { name: /Show my photo publicly/ }),
  ).not.toBeChecked()
  await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1))
  expect(mocks.save.mock.calls[0][1]).toMatchObject({
    avatar_asset: avatar,
    share_avatar: false,
    banner_position: 75,
    version: 4,
  })
  expect(mocks.own).toHaveBeenCalledTimes(2)
})
it('preserves local edits and blocks autosave when another tab changed the same photo setting', async () => {
  const initial = {
    ...empty,
    avatar_asset: avatar,
    banner_asset: banner,
    share_avatar: true,
    version: 3,
  }
  mocks.own
    .mockResolvedValueOnce(initial)
    .mockResolvedValueOnce({ ...initial, banner_position: 60, version: 4 })
  const { rerender } = render(<ProfilePhotos fallback="☾" publicVisible />)
  const slider = await screen.findByRole('slider', { name: 'Banner position' })
  fireEvent.change(slider, { target: { value: '75' } })

  rerender(<ProfilePhotos fallback="☾" publicVisible={false} />)

  expect(await screen.findByText(/changed in another tab/i)).toBeVisible()
  expect(screen.getByRole('slider', { name: 'Banner position' })).toHaveValue(
    '75',
  )
  expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  expect(mocks.save).not.toHaveBeenCalled()
})
it('routes a dropped banner through cropping and leaves it private before saving', async () => {
  mocks.upload.mockResolvedValue(banner)
  const user = userEvent.setup()
  const { container } = render(<ProfilePhotos fallback="☾" publicVisible />)
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Add banner' })).toBeEnabled(),
  )
  fireEvent.drop(container.querySelector('.profile-banner-editor')!, {
    dataTransfer: {
      files: [new File(['fixture'], 'banner.jpg', { type: 'image/jpeg' })],
    },
  })
  await user.click(
    await screen.findByRole('button', { name: 'Use crop fixture' }),
  )
  expect(mocks.upload).toHaveBeenCalledWith(
    mocks.client,
    'banner',
    expect.any(Blob),
  )
  expect(
    await screen.findByRole('checkbox', {
      name: 'Show my banner publicly',
    }),
  ).not.toBeChecked()
  await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1))
  expect(mocks.save.mock.calls[0][1]).toMatchObject({
    banner_asset: banner,
    share_banner: false,
  })
})
it('defaults a new account banner to public when the profile is public', async () => {
  mocks.upload.mockResolvedValue(banner)
  const user = userEvent.setup()
  const { container } = render(
    <ProfilePhotos fallback="☾" publicVisible shareByDefault />,
  )
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Add banner' })).toBeEnabled(),
  )
  fireEvent.drop(container.querySelector('.profile-banner-editor')!, {
    dataTransfer: {
      files: [new File(['fixture'], 'banner.jpg', { type: 'image/jpeg' })],
    },
  })
  expect(await screen.findByText('Public sharing is on by default.')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Use crop fixture' }))
  expect(
    await screen.findByRole('checkbox', { name: 'Show my banner publicly' }),
  ).toBeChecked()
  await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce())
  expect(mocks.save.mock.calls[0][1]).toMatchObject({
    banner_asset: banner,
    share_banner: true,
  })
})
it('persists banner positioning and restores a preset without deleting journal content', async () => {
  mocks.own.mockResolvedValue({ ...empty, banner_asset: banner, version: 4 })
  const user = userEvent.setup()
  render(
    <ProfilePhotos
      fallback="☾"
      preset="/covers/forest-light.jpg"
      publicVisible
    />,
  )
  const position = await screen.findByRole('slider', {
    name: 'Banner position',
  })
  fireEvent.change(position, { target: { value: '75' } })
  await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1))
  expect(mocks.save.mock.calls[0][1].banner_position).not.toBe(50)
  await user.click(screen.getByRole('button', { name: 'Restore preset' }))
  await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(2))
  expect(mocks.save.mock.calls[1][1]).toMatchObject({
    banner_asset: null,
    share_banner: false,
  })
})
it('keeps failed changes visible and offers retry only when automatic sync fails', async () => {
  mocks.own.mockResolvedValue({ ...empty, avatar_asset: avatar })
  mocks.save.mockRejectedValue(Error('Reload before retrying.'))
  const user = userEvent.setup()
  render(<ProfilePhotos fallback="☾" publicVisible />)
  await user.click(
    await screen.findByRole('checkbox', { name: /Show my photo publicly/ }),
  )
  await screen.findByText('Reload before retrying.')
  expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  expect(
    screen.getByRole('checkbox', { name: /Show my photo publicly/ }),
  ).toBeChecked()
})
