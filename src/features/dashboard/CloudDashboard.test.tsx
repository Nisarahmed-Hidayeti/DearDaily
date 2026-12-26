import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import CloudDashboard from './CloudDashboard'
import { readJournalOverview, readJournalPage } from '../journal/journalApi'

vi.mock('../auth/AuthProvider', () => {
  const auth = {
    client: {
      from: () => ({
        select: () => ({
          in: async () => ({ data: [], error: null }),
        }),
      }),
    },
    session: { user: { id: 'fixture' } },
  }
  return { useAuth: () => auth }
})
vi.mock('../journal/journalApi', async (original) => ({
  ...(await original<typeof import('../journal/journalApi')>()),
  readJournalPage: vi.fn(),
  readJournalOverview: vi.fn(),
}))

it.each([false, true])(
  'uses Gallery with a saved List preference (library: %s)',
  async (library) => {
    localStorage.setItem('deardaily.library-view', 'list')
    vi.mocked(readJournalOverview).mockRejectedValue(new Error('Unavailable'))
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
        <CloudDashboard library={library} />
      </MemoryRouter>,
    )
    if (library) {
      expect(
        screen.getByRole('heading', { name: 'My Journal' }),
      ).toBeInTheDocument()
      const heading = screen.getByRole('heading', { name: 'My Journal' })
      expect(
        heading.closest('.page-heading')?.querySelector('.journal-new-entry'),
      ).not.toBeNull()
      expect(
        heading
          .closest('.page-heading')
          ?.querySelector('[aria-label="Filters and sorting"]'),
      ).not.toBeNull()
    } else {
      expect(screen.queryByRole('heading', { name: 'My Journal' })).toBeNull()
    }
    const card = await screen.findByRole('link', { name: /Synthetic entry/ })
    expect(card.closest('.journal-gallery')).not.toBeNull()
    expect(card.querySelector('.library-cover')).not.toBeNull()
    expect(
      screen.queryByRole('group', { name: 'Journal view' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Pin Synthetic entry' }),
    ).toBeInTheDocument()
  },
)

it('defaults My Journal to Newest without marking its filters as active', async () => {
  localStorage.removeItem('deardaily.journal-sort')
  vi.mocked(readJournalOverview).mockRejectedValue(new Error('Unavailable'))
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
  vi.mocked(readJournalOverview).mockRejectedValue(new Error('Unavailable'))
  vi.mocked(readJournalPage).mockResolvedValue({ rows: [], next: null })
  render(
    <MemoryRouter>
      <CloudDashboard library />
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Filters and sorting' }))
  expect(await screen.findByLabelText('Sort by')).toHaveValue('random')
})
