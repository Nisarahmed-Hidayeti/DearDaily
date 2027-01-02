import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import Dashboard from './Dashboard'

const guestState = vi.hoisted(() => ({ drafts: [] as unknown[] }))
const remote = vi.hoisted(() => ({
  recent: vi.fn(),
  memory: vi.fn(),
}))

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ session: null, loading: false }),
}))
vi.mock('../offline/OfflineProvider', () => ({
  useOffline: () => null,
}))
vi.mock('../journal/localDrafts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../journal/localDrafts')>()),
  listDeviceDrafts: () => guestState.drafts,
}))
vi.mock('../journal/journalApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../journal/journalApi')>()),
  localDay: () => '2026-12-27',
  readRecentHomeEntries: remote.recent,
}))

function guestEntry(
  id: string,
  entry_date: string,
  status: 'saved' | 'draft' = 'saved',
) {
  return {
    id,
    title: id,
    body: 'Synthetic private body must stay off Home.',
    mood: 'Calm',
    tags: ['synthetic-private-tag'],
    category: 'Personal',
    entry_date,
    status,
    updated_at: entry_date + 'T12:00:00.000Z',
  }
}

beforeEach(() => {
  guestState.drafts = [
    guestEntry('past-memory', '2025-12-27'),
    guestEntry('today-entry', '2026-12-26'),
    guestEntry('unsaved-same-day', '2024-12-27', 'draft'),
  ]
  vi.clearAllMocks()
})

it('opens the private writing streak calendar from Home without fetching guest data', async () => {
  render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>,
  )

  expect(
    screen
      .getAllByRole('link', { name: /past-memory/ })
      .every((link) => link.getAttribute('href') === '/app/write/past-memory'),
  ).toBe(true)
  expect(screen.getAllByText('today-entry')).toHaveLength(1)
  expect(screen.queryByText('unsaved-same-day')).not.toBeInTheDocument()
  expect(
    screen.queryByText(/Synthetic private body|synthetic-private-tag/),
  ).not.toBeInTheDocument()
  expect(remote.recent).not.toHaveBeenCalled()
  expect(remote.memory).not.toHaveBeenCalled()
  const streak = screen.getByRole('button', {
    name: /No current writing streak|day writing streak/,
  })
  expect(streak).toHaveAttribute('aria-haspopup', 'dialog')
  expect(
    screen.queryByRole('link', { name: 'Activity' }),
  ).not.toBeInTheDocument()

  await userEvent.click(streak)
  const dialog = screen.getByRole('dialog', { name: 'Writing streak' })
  expect(dialog).toHaveTextContent('writing days')
  expect(dialog).toHaveTextContent('One missed day holds your count.')
  expect(
    within(dialog).getByRole('button', { name: 'This week' }),
  ).toBeDisabled()
  expect(
    within(dialog).getByRole('button', { name: 'Previous week' }),
  ).toBeEnabled()
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Previous week' }),
  )
  const returnToCurrentWeek = within(dialog).getByRole('button', {
    name: 'Return to this week',
  })
  expect(returnToCurrentWeek).toBeEnabled()
  await userEvent.click(returnToCurrentWeek)
  expect(
    within(dialog).getByRole('button', { name: 'This week' }),
  ).toBeDisabled()
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Close dialog' }),
  )
  expect(
    screen.queryByRole('dialog', { name: 'Writing streak' }),
  ).not.toBeInTheDocument()
})

it('opens only the selected writing day in the guest journal', () => {
  render(
    <MemoryRouter initialEntries={['/app/journal?date=2026-12-26']}>
      <Dashboard library />
    </MemoryRouter>,
  )
  expect(screen.getByText('today-entry')).toBeInTheDocument()
  expect(document.querySelector('.private-entry-badge')).toHaveTextContent(
    'Private',
  )
  expect(screen.queryByText('past-memory')).not.toBeInTheDocument()
})
