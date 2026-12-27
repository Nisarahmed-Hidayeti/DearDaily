import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import CloudDashboard from './CloudDashboard'
import {
  readHomeOnThisDayEntry,
  readJournalOverview,
  readJournalPage,
  readRecentHomeEntries,
} from '../journal/journalApi'

const authState = vi.hoisted(() => ({
  userId: 'fixture' as string | null,
  client: {
    from: () => ({
      select: () => ({
        in: async () => ({ data: [], error: null }),
      }),
    }),
  },
}))

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    client: authState.client,
    session: authState.userId ? { user: { id: authState.userId } } : null,
  }),
}))
vi.mock('../community/CommentsNotifications', () => ({
  default: () => <button type="button" aria-label="Activity" />,
}))
vi.mock('../journal/journalApi', async (original) => ({
  ...(await original<typeof import('../journal/journalApi')>()),
  readJournalPage: vi.fn(),
  readJournalOverview: vi.fn(),
  readRecentHomeEntries: vi.fn(),
  readHomeOnThisDayEntry: vi.fn(),
}))

beforeEach(() => {
  authState.userId = 'fixture'
  vi.clearAllMocks()
  vi.mocked(readJournalOverview).mockResolvedValue({
    total: 1,
    words: 2,
    activity: { '2026-12-01': 1 },
  })
  vi.mocked(readRecentHomeEntries).mockResolvedValue([
    {
      id: 'fixture',
      title: 'Synthetic entry',
      entry_date: '2026-12-01',
      updated_at: '2026-12-01T12:00:00.000Z',
    },
  ])
  vi.mocked(readHomeOnThisDayEntry).mockResolvedValue(null)
})

it('keeps Home focused on the prompt and recent titles, without journal filters or body text', async () => {
  render(
    <MemoryRouter>
      <CloudDashboard />
    </MemoryRouter>,
  )

  expect(await screen.findByRole('link', { name: /Write from today's prompt/ })).toBeInTheDocument()
  const recent = await screen.findByRole('link', { name: /Synthetic entry/ })
  expect(recent).toHaveAttribute('href', '/app/write/fixture')
  expect(screen.queryByText('A test page.')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Filters and sorting' })).not.toBeInTheDocument()
  expect(readJournalPage).not.toHaveBeenCalled()
  expect(readRecentHomeEntries).toHaveBeenCalled()
  expect(readHomeOnThisDayEntry).toHaveBeenCalled()
})

it('shows a past private memory instead of the prompt when one is available', async () => {
  vi.mocked(readHomeOnThisDayEntry).mockResolvedValue({
    id: 'memory',
    title: 'Synthetic memory',
    entry_date: '2025-12-01',
    updated_at: '2025-12-01T12:00:00.000Z',
  })
  render(
    <MemoryRouter>
      <CloudDashboard />
    </MemoryRouter>,
  )
  expect(await screen.findByRole('link', { name: 'Revisit Synthetic memory, 2025' })).toHaveAttribute(
    'href',
    '/app/write/memory',
  )
  expect(screen.queryByRole('link', { name: /Write from today's prompt/ })).not.toBeInTheDocument()
})

it('keeps the gallery and filters in My Journal', async () => {
  vi.mocked(readJournalPage).mockResolvedValue({
    rows: [
      {
        id: 'fixture',
        title: 'Synthetic entry',
        body: 'A test page.',
        entry_date: '2026-12-01',
        updated_at: '2026-12-01T12:00:00.000Z',
        status: 'saved',
        tags: [],
        mood: 'Calm',
        writing_document: null,
      },
    ],
    next: null,
  })
  render(
    <MemoryRouter>
      <CloudDashboard library />
    </MemoryRouter>,
  )
  expect(await screen.findByRole('heading', { name: 'My Journal' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Filters and sorting' })).toBeInTheDocument()
  expect(await screen.findByRole('link', { name: /Synthetic entry/ })).toHaveAttribute(
    'href',
    '/app/write/fixture',
  )
})

it('defaults My Journal to Newest without marking its filters as active', async () => {
  localStorage.removeItem('deardaily.journal-sort')
  vi.mocked(readJournalPage).mockResolvedValue({ rows: [], next: null })
  render(
    <MemoryRouter>
      <CloudDashboard library />
    </MemoryRouter>,
  )
  const trigger = screen.getByRole('button', { name: 'Filters and sorting' })
  expect(trigger.querySelector('[aria-label="Journal options active"]')).toBeNull()
  fireEvent.click(trigger)
  expect(await screen.findByLabelText('Sort by')).toHaveValue('newest')
})

it('preserves an explicitly saved Random preference in My Journal', async () => {
  localStorage.setItem('deardaily.journal-sort', 'random')
  vi.mocked(readJournalPage).mockResolvedValue({ rows: [], next: null })
  render(
    <MemoryRouter>
      <CloudDashboard library />
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Filters and sorting' }))
  expect(await screen.findByLabelText('Sort by')).toHaveValue('random')
})
it('shows no more than three recent Home titles', async () => {
  vi.mocked(readRecentHomeEntries).mockResolvedValue([
    { id: 'one', title: 'One', entry_date: '2026-12-04', updated_at: '2026-12-04' },
    { id: 'two', title: 'Two', entry_date: '2026-12-03', updated_at: '2026-12-03' },
    { id: 'three', title: 'Three', entry_date: '2026-12-02', updated_at: '2026-12-02' },
    { id: 'four', title: 'Four', entry_date: '2026-12-01', updated_at: '2026-12-01' },
  ])
  render(
    <MemoryRouter>
      <CloudDashboard />
    </MemoryRouter>,
  )
  expect(await screen.findByRole('link', { name: /One/ })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Three/ })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Four/ })).not.toBeInTheDocument()
})

it('drops an old account memory immediately when the active account changes', async () => {
  vi.mocked(readHomeOnThisDayEntry).mockImplementation((_client, userId) =>
    Promise.resolve(
      userId === 'fixture'
        ? {
            id: 'private-old-account',
            title: 'Old account memory',
            entry_date: '2025-12-01',
            updated_at: '2025-12-01T12:00:00.000Z',
          }
        : null,
    ),
  )
  const view = render(
    <MemoryRouter>
      <CloudDashboard />
    </MemoryRouter>,
  )
  expect(await screen.findByRole('link', { name: 'Revisit Old account memory, 2025' })).toBeInTheDocument()
  authState.userId = 'second-account'
  view.rerender(
    <MemoryRouter>
      <CloudDashboard />
    </MemoryRouter>,
  )
  expect(screen.queryByText('Old account memory')).not.toBeInTheDocument()
  expect(await screen.findByRole('link', { name: /Write from today's prompt/ })).toBeInTheDocument()
})

it('clears account memory from Home when signing out', async () => {
  vi.mocked(readHomeOnThisDayEntry).mockResolvedValue({
    id: 'private-account-memory',
    title: 'Private account memory',
    entry_date: '2025-12-01',
  })
  const view = render(
    <MemoryRouter>
      <CloudDashboard />
    </MemoryRouter>,
  )
  expect(
    await screen.findByRole('link', {
      name: 'Revisit Private account memory, 2025',
    }),
  ).toBeInTheDocument()

  authState.userId = null
  view.rerender(
    <MemoryRouter>
      <CloudDashboard />
    </MemoryRouter>,
  )
  expect(screen.queryByText('Private account memory')).not.toBeInTheDocument()
  expect(
    await screen.findByRole('link', { name: /Write from today's prompt/ }),
  ).toBeInTheDocument()
})

it('places Activity on Home and not in My Journal', async () => {
  const home = render(
    <MemoryRouter>
      <CloudDashboard />
    </MemoryRouter>,
  )
  expect(await screen.findByRole('button', { name: 'Activity' })).toBeInTheDocument()
  home.unmount()

  render(
    <MemoryRouter>
      <CloudDashboard library />
    </MemoryRouter>,
  )
  expect(screen.queryByRole('button', { name: 'Activity' })).not.toBeInTheDocument()
})

