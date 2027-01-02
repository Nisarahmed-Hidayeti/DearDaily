import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import Dashboard from './Dashboard'
import { readSavedDates } from '../journal/readSavedDates'
import CloudDashboard from './CloudDashboard'
import {
  readHomeMemoryCandidates,
  readHomePublishedStories,
  readJournalPage,
  localDay,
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

vi.mock('../journal/readSavedDates', () => ({ readSavedDates: vi.fn() }))
vi.mock('../offline/OfflineProvider', () => ({ useOffline: () => null }))
vi.mock('../auth/AuthGuards', () => ({
  RequireAccount: ({ children }: { children: React.ReactNode }) => children,
}))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    client: authState.client,
    session: authState.userId
      ? { user: { id: authState.userId, is_anonymous: false } }
      : null,
  }),
}))
vi.mock('../community/CommentsNotifications', () => ({
  default: () => <a href="/app/notifications" aria-label="Activity" />,
}))
vi.mock('../journal/journalApi', async (original) => ({
  ...(await original<typeof import('../journal/journalApi')>()),
  journalEnabled: true,
  readJournalPage: vi.fn(),
  readRecentHomeEntries: vi.fn(),
  readHomeMemoryCandidates: vi.fn(),
  readHomePublishedStories: vi.fn(),
}))

beforeEach(() => {
  authState.userId = 'fixture'
  authState.client = {
    from: () => ({
      select: () => ({
        in: async () => ({ data: [], error: null }),
      }),
    }),
  }
  vi.clearAllMocks()
  vi.mocked(readSavedDates).mockResolvedValue(['2026-12-01'])
  vi.mocked(readRecentHomeEntries).mockResolvedValue([
    {
      id: 'fixture',
      title: 'Synthetic entry',
      entry_date: '2026-12-01',
      updated_at: '2026-12-01T12:00:00.000Z',
    },
  ])
  vi.mocked(readHomeMemoryCandidates).mockResolvedValue([])
  vi.mocked(readHomePublishedStories).mockResolvedValue([])
})

it('keeps Home focused on memory, prompt, recent titles and no journal filters/body text', async () => {
  render(
    <MemoryRouter>
      <CloudDashboard />
    </MemoryRouter>,
  )
  expect(
    await screen.findByRole('link', { name: /Write this reflection/ }),
  ).toBeInTheDocument()
  expect(
    await screen.findByRole('link', { name: /Synthetic entry/ }),
  ).toHaveAttribute('href', '/app/write/fixture')
  expect(screen.queryByText('A test page.')).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: 'Filters and sorting' }),
  ).not.toBeInTheDocument()
  expect(readJournalPage).not.toHaveBeenCalled()
  expect(readRecentHomeEntries).toHaveBeenCalled()
  expect(readHomeMemoryCandidates).toHaveBeenCalledWith(
    authState.client,
    expect.any(String),
    expect.any(String),
  )
})

it('shows a private past memory and a published stories section when present', async () => {
  vi.mocked(readHomeMemoryCandidates).mockResolvedValue([
    {
      id: 'memory',
      title: 'Synthetic memory',
      entry_date: '2025-12-01',
      updated_at: '2025-12-01T12:00:00.000Z',
    },
  ])
  vi.mocked(readHomePublishedStories).mockResolvedValue([
    {
      id: 'story',
      title: 'Synthetic story',
      entry_date: '2026-12-01',
      published_at: '2026-12-01T12:00:00.000Z',
      updated_at: '2026-12-01T12:00:00.000Z',
    },
  ])
  render(
    <MemoryRouter>
      <CloudDashboard />
    </MemoryRouter>,
  )
  expect(
    await screen.findByRole('link', { name: /Synthetic memory/ }),
  ).toHaveAttribute('href', '/app/write/memory')
  expect(
    await screen.findByRole('link', { name: /Synthetic story/ }),
  ).toHaveAttribute('href', '/explore/published/story')
  expect(
    screen.queryByRole('link', { name: /Write this reflection/ }),
  ).not.toBeInTheDocument()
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
        mood: null,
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
  expect(
    await screen.findByRole('heading', { name: 'My Journal' }),
  ).toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: 'Filters and sorting' }),
  ).toBeInTheDocument()
  expect(
    await screen.findByRole('link', { name: /^Synthetic entry$/ }),
  ).toHaveAttribute('href', '/app/write/fixture')
  await waitFor(() =>
    expect(document.querySelector('.private-entry-badge')).toHaveTextContent(
      'Private',
    ),
  )
  expect(readHomeMemoryCandidates).not.toHaveBeenCalled()
})

it('does not mark a published entry as private on its cover', async () => {
  authState.client = {
    from: () => ({
      select: () => ({
        in: async () => ({
          data: [{ id: 'fixture' }] as never[],
          error: null,
        }),
      }),
    }),
  }
  vi.mocked(readJournalPage).mockResolvedValue({
    rows: [
      {
        id: 'fixture',
        title: 'Published entry',
        body: 'A public copy exists.',
        entry_date: '2026-12-01',
        updated_at: '2026-12-01T12:00:00.000Z',
        status: 'saved',
        tags: [],
        mood: null,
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
  expect(
    await screen.findByRole('link', { name: /^Published entry$/ }),
  ).toBeInTheDocument()
  await screen.findByText('Published')
  expect(document.querySelector('.private-entry-badge')).toBeNull()
})

it('defaults My Journal to Newest and preserves a saved Random preference', async () => {
  localStorage.removeItem('deardaily.journal-sort')
  vi.mocked(readJournalPage).mockResolvedValue({ rows: [], next: null })
  const view = render(
    <MemoryRouter>
      <CloudDashboard library />
    </MemoryRouter>,
  )
  const trigger = screen.getByRole('button', { name: 'Filters and sorting' })
  expect(
    trigger.querySelector('[aria-label="Journal options active"]'),
  ).toBeNull()
  fireEvent.click(trigger)
  expect(await screen.findByLabelText('Sort by')).toHaveValue('newest')
  view.unmount()
  localStorage.setItem('deardaily.journal-sort', 'random')
  render(
    <MemoryRouter>
      <CloudDashboard library />
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Filters and sorting' }))
  expect(await screen.findByLabelText('Sort by')).toHaveValue('random')
})

it('shows at most three recent entries', async () => {
  vi.mocked(readRecentHomeEntries).mockResolvedValue([
    {
      id: 'one',
      title: 'One',
      entry_date: '2026-12-04',
      updated_at: '2026-12-04',
    },
    {
      id: 'two',
      title: 'Two',
      entry_date: '2026-12-03',
      updated_at: '2026-12-03',
    },
    {
      id: 'three',
      title: 'Three',
      entry_date: '2026-12-02',
      updated_at: '2026-12-02',
    },
    {
      id: 'four',
      title: 'Four',
      entry_date: '2026-12-01',
      updated_at: '2026-12-01',
    },
  ])
  render(
    <MemoryRouter>
      <CloudDashboard />
    </MemoryRouter>,
  )
  expect(await screen.findByRole('link', { name: /One/ })).toBeInTheDocument()
  expect(
    screen
      .getByRole('region', { name: /Recent pages/ })
      .querySelector('a[href="/app/write/three"]'),
  ).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Four/ })).not.toBeInTheDocument()
})

it('does not show stale memory when the signed-in account changes or signs out', async () => {
  const firstClient = authState.client
  vi.mocked(readHomeMemoryCandidates).mockImplementation(async (client) => [
    {
      id: 'memory',
      title:
        (client as unknown) === firstClient
          ? 'Current account memory'
          : 'Other account memory',
      entry_date: '2025-12-01',
    },
  ])
  const view = render(
    <MemoryRouter>
      <CloudDashboard />
    </MemoryRouter>,
  )
  expect(
    await screen.findByRole('link', { name: /Current account memory/ }),
  ).toBeInTheDocument()
  authState.userId = 'second-account'
  authState.client = {
    from: () => ({
      select: () => ({
        in: async () => ({ data: [], error: null }),
      }),
    }),
  }
  view.rerender(
    <MemoryRouter>
      <CloudDashboard />
    </MemoryRouter>,
  )
  expect(screen.queryByText('Current account memory')).not.toBeInTheDocument()
  expect(
    await screen.findByRole('link', { name: /Other account memory/ }),
  ).toBeInTheDocument()
  authState.userId = null
  view.rerender(
    <MemoryRouter>
      <CloudDashboard />
    </MemoryRouter>,
  )
  expect(screen.queryByText(/account memory/)).not.toBeInTheDocument()
})

it('puts Activity on Home only and sends it to the full inbox', async () => {
  const home = render(
    <MemoryRouter>
      <CloudDashboard />
    </MemoryRouter>,
  )
  expect(await screen.findByRole('link', { name: 'Activity' })).toHaveAttribute(
    'href',
    '/app/notifications',
  )
  home.unmount()
  render(
    <MemoryRouter>
      <CloudDashboard library />
    </MemoryRouter>,
  )
  expect(
    screen.queryByRole('link', { name: 'Activity' }),
  ).not.toBeInTheDocument()
})

it('opens the selected day on a client-side switch from Home to the signed-in journal', async () => {
  const today = localDay()
  vi.mocked(readSavedDates).mockResolvedValue([today])
  vi.mocked(readJournalPage).mockResolvedValue({ rows: [], next: null })
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/app/journal" element={<Dashboard library />} />
      </Routes>
    </MemoryRouter>,
  )
  fireEvent.click(
    await screen.findByRole('link', { name: /open saved entries, today/ }),
  )
  await screen.findByText('No matching pages.')
  expect(readJournalPage).toHaveBeenCalledWith(
    authState.client,
    expect.objectContaining({ date: today, order: 'newest' }),
  )
})
