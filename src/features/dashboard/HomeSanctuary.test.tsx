import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { findOnThisDay, HomeSanctuary } from './HomeSanctuary'

afterEach(() => {
  vi.useRealTimers()
})

it('finds the most recent previous-year entry for the local calendar date', () => {
  expect(
    findOnThisDay(
      [
        {
          id: 'older',
          title: 'Older memory',
          entry_date: '2022-12-27',
          updated_at: '2022-12-27T12:00:00.000Z',
        },
        {
          id: 'newer',
          title: 'Newer memory',
          entry_date: '2025-12-27',
          updated_at: '2025-12-27T12:00:00.000Z',
        },
        {
          id: 'today',
          title: 'Today',
          entry_date: '2026-12-27',
        },
        {
          id: 'other-day',
          title: 'Different day',
          entry_date: '2025-12-26',
        },
      ],
      '2026-12-27',
    )?.id,
  ).toBe('newer')
})

it('handles leap-day memories and returns no match when there is no prior same day', () => {
  expect(
    findOnThisDay(
      [
        { id: 'leap', title: 'Leap day', entry_date: '2024-02-29' },
        { id: 'nearby', title: 'Nearby day', entry_date: '2023-02-28' },
      ],
      '2028-02-29',
    )?.id,
  ).toBe('leap')
  expect(findOnThisDay([], '2026-12-27')).toBeNull()
})

it('shows one memory card without private body text or a duplicate write hero', () => {
  render(
    <MemoryRouter>
      <HomeSanctuary
        onThisDay={{
          id: 'memory-1',
          title: 'A private memory',
          entry_date: '2025-12-27',
        }}
        recentEntries={[
          {
            id: 'recent-1',
            title: 'Recent title',
            entry_date: '2026-12-26',
          },
        ]}
        activeDates={['2026-12-26']}
      />
    </MemoryRouter>,
  )
  expect(
    screen.getByRole('link', { name: 'Revisit A private memory, 2025' }),
  ).toHaveAttribute('href', '/app/write/memory-1')
  expect(screen.queryByRole('link', { name: /Continue writing|Write today/ })).not.toBeInTheDocument()
  expect(screen.queryByText(/private body|secret text/i)).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Recent title/ })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'View My Journal' })).toHaveAttribute(
    'href',
    '/app/journal',
  )
})

it('uses the prompt in the same card when no past memory exists', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 27, 12))
  render(
    <MemoryRouter>
      <HomeSanctuary onThisDay={null} />
    </MemoryRouter>,
  )
  const promptLink = screen.getByRole('link', { name: /Write from today's prompt/ })
  const target = new URL(promptLink.getAttribute('href')!, 'https://deardaily.test')
  expect(target.pathname).toBe('/app/write')
  expect(target.searchParams.get('prompt')).toBe('What can you let be unfinished for now?')
  expect(screen.getByText('What can you let be unfinished for now?')).toBeInTheDocument()
})
it('keeps the My Journal route available with no recent entries', () => {
  render(
    <MemoryRouter>
      <HomeSanctuary recentEntries={[]} />
    </MemoryRouter>,
  )
  expect(screen.getByRole('link', { name: 'Open My Journal' })).toHaveAttribute(
    'href',
    '/app/journal',
  )
})

