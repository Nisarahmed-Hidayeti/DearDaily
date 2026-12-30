import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { calculateWritingStreak, WritingDays } from './WritingDays'

afterEach(() => {
  vi.useRealTimers()
})

it('counts saved local days and leaves an unfinished today open', () => {
  expect(
    calculateWritingStreak(
      ['2026-12-28', '2026-12-27', '2026-12-26'],
      '2026-12-28',
    ),
  ).toBe(3)
  expect(
    calculateWritingStreak(['2026-12-27', '2026-12-26'], '2026-12-28'),
  ).toBe(2)
  expect(
    calculateWritingStreak(['2026-12-27', '2026-12-25'], '2026-12-28'),
  ).toBe(2)
  expect(calculateWritingStreak([], '2026-12-28')).toBe(0)
})

it('uses a short week label and provides a quick return to the current week', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 28, 12))
  const onWeekChange = vi.fn()
  render(
    <MemoryRouter>
      <WritingDays
        activeDates={['2026-12-21']}
        streak={2}
        weekOffset={-1}
        onWeekChange={onWeekChange}
      />
    </MemoryRouter>,
  )
  expect(screen.getByText('Last week')).toBeVisible()
  expect(screen.getByLabelText('2 days of writing, today is still open')).toBeVisible()
  expect(
    screen.getByRole('link', { name: /Monday, December 21, open saved entries/ }),
  ).toHaveAttribute('href', '/app/journal?date=2026-12-21')
  fireEvent.click(screen.getByRole('button', { name: 'Return to this week' }))
  expect(onWeekChange).toHaveBeenCalledWith(0)
})

it('keeps navigation available by button and does not move into the future', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 28, 12))
  const onWeekChange = vi.fn()
  render(
    <MemoryRouter>
      <WritingDays onWeekChange={onWeekChange} />
    </MemoryRouter>,
  )
  expect(screen.getByRole('button', { name: 'This week' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Next week' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Previous week' }))
  expect(onWeekChange).toHaveBeenCalledWith(-1)
})
