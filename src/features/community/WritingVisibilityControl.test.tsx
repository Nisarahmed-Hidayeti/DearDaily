import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, it, expect, vi } from 'vitest'
import WritingVisibilityControl from './WritingVisibilityControl'
import type { PublicProfile } from './communityApi'
const rpc = vi.hoisted(() => vi.fn())
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ client: { rpc } }),
}))
const profile = {
  username: 'writer',
  display_name: 'Writer',
  bio: '',
  avatar: 'leaf',
  visible: true,
  joined_month: null,
} as PublicProfile
beforeEach(() => rpc.mockReset())
it('has no separate refresh option and confirms ongoing sharing before showing a streak', async () => {
  rpc.mockResolvedValue({
    data: { public_streak: 2, public_rhythm: null },
    error: null,
  })
  render(<WritingVisibilityControl saved initial={profile} />)
  expect(screen.queryByRole('checkbox', { name: /Automatic/ })).toBeNull()
  await userEvent.click(
    screen.getByRole('checkbox', { name: /Writing streak/ }),
  )
  expect(rpc).not.toHaveBeenCalled()
  expect(screen.getByRole('dialog')).toHaveTextContent('updates as you write')
  await userEvent.click(screen.getByRole('button', { name: 'Confirm sharing' }))
  expect(rpc).toHaveBeenCalledWith('set_public_writing_visibility', {
    show_streak: true,
    show_calendar: false,
    zone: expect.any(String),
  })
  expect(
    await screen.findByRole('checkbox', { name: /Writing streak/ }),
  ).toBeChecked()
  expect(screen.queryByRole('button', { name: /Refresh/ })).toBeNull()
})
it('prechecks both writing visibility defaults for a new account but waits for confirmation', async () => {
  rpc.mockImplementation(async (name: string) => ({
    data:
      name === 'set_my_new_account_writing_defaults'
        ? true
        : {
            public_streak: 0,
            public_rhythm: { start: '2026-12-01', days: [] },
          },
    error: null,
  }))
  render(
    <WritingVisibilityControl
      saved
      initial={profile}
      defaultOn
      defaultValues={{ streak: true, calendar: true }}
    />,
  )
  expect(screen.getByRole('checkbox', { name: /Writing streak/ })).toBeChecked()
  expect(
    screen.getByRole('checkbox', { name: /Writing calendar/ }),
  ).toBeChecked()
  expect(rpc).not.toHaveBeenCalled()

  await userEvent.click(
    screen.getByRole('button', { name: 'Confirm updated sharing' }),
  )
  expect(screen.getByRole('dialog')).toHaveTextContent(
    'Journal entries, titles, moods and text stay private',
  )
  await userEvent.click(screen.getByRole('button', { name: 'Confirm sharing' }))
  expect(rpc).toHaveBeenCalledWith('set_my_new_account_writing_defaults', {
    show_streak: true,
    show_calendar: true,
  })
  expect(rpc).toHaveBeenCalledWith('set_public_writing_visibility', {
    show_streak: true,
    show_calendar: true,
    zone: expect.any(String),
  })
})
it('lets a new account turn off both writing defaults without publishing either', async () => {
  const user = userEvent.setup()
  rpc.mockResolvedValue({ data: true, error: null })
  render(
    <WritingVisibilityControl
      saved
      initial={profile}
      defaultOn
      defaultValues={{ streak: true, calendar: true }}
    />,
  )
  await user.click(screen.getByRole('checkbox', { name: /Writing streak/ }))
  await user.click(screen.getByRole('checkbox', { name: /Writing calendar/ }))
  expect(
    screen.getByRole('checkbox', { name: /Writing streak/ }),
  ).not.toBeChecked()
  expect(
    screen.getByRole('checkbox', { name: /Writing calendar/ }),
  ).not.toBeChecked()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(
    screen.queryByRole('button', { name: 'Confirm updated sharing' }),
  ).toBeNull()
  expect(rpc).toHaveBeenCalledTimes(2)
  expect(rpc).toHaveBeenNthCalledWith(
    1,
    'set_my_new_account_writing_defaults',
    { show_streak: false, show_calendar: true },
  )
  expect(rpc).toHaveBeenNthCalledWith(
    2,
    'set_my_new_account_writing_defaults',
    { show_streak: false, show_calendar: false },
  )
})
it('lets a new account adjust private writing defaults before its first profile review', async () => {
  const user = userEvent.setup()
  rpc.mockResolvedValue({ data: true, error: null })
  render(
    <WritingVisibilityControl
      saved={false}
      initial={profile}
      defaultOn
      defaultValues={{ streak: true, calendar: true }}
    />,
  )
  const streak = screen.getByRole('checkbox', { name: /Writing streak/ })
  expect(streak).toBeEnabled()
  await user.click(streak)
  expect(streak).not.toBeChecked()
  expect(rpc).toHaveBeenCalledWith('set_my_new_account_writing_defaults', {
    show_streak: false,
    show_calendar: true,
  })
  expect(rpc).not.toHaveBeenCalledWith(
    'set_public_writing_visibility',
    expect.anything(),
  )
})
it('retains hidden choices and does not claim failure succeeded', async () => {
  rpc.mockResolvedValue({ data: null, error: new Error('denied') })
  render(
    <WritingVisibilityControl
      saved
      initial={{ ...profile, public_streak: 3, public_activity_live: true }}
    />,
  )
  await userEvent.click(
    screen.getByRole('checkbox', { name: /Writing streak/ }),
  )
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save')
  expect(screen.getByRole('checkbox', { name: /Writing streak/ })).toBeChecked()
})
it('requires one confirmation to upgrade existing snapshots rather than silently expanding disclosure', async () => {
  render(
    <WritingVisibilityControl
      saved
      initial={{ ...profile, public_streak: 2 }}
    />,
  )
  await userEvent.click(
    screen.getByRole('button', { name: 'Confirm updated sharing' }),
  )
  expect(rpc).not.toHaveBeenCalled()
  expect(screen.getByRole('dialog')).toHaveTextContent('updates as you write')
})

it('describes both automatic disclosures, the calendar window, and the local time zone', async () => {
  render(
    <WritingVisibilityControl
      saved
      initial={{
        ...profile,
        public_streak: 4,
        public_rhythm: { start: '2026-10-05', days: ['2026-12-19'] },
        public_activity_live: false,
      }}
    />,
  )
  await userEvent.click(
    screen.getByRole('button', { name: 'Confirm updated sharing' }),
  )
  const dialog = screen.getByRole('dialog')
  expect(dialog).toHaveTextContent('writing streak')
  expect(dialog).toHaveTextContent('11 weeks before this Monday through today')
  expect(dialog).toHaveTextContent('Monday-to-Sunday weeks')
  expect(dialog).toHaveTextContent(/time zone \(.+\)/)
  expect(dialog).toHaveTextContent(
    'backdated saved entry in that range is included',
  )
  expect(dialog).toHaveTextContent(
    'Journal entries, titles, moods and text stay private',
  )
})
