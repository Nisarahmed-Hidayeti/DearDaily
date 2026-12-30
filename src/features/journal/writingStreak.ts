import { parseLocalDate } from '../../lib/dates'
import { localDay } from './journalApi'

export function shiftDay(key: string, offset: number) {
  const date = parseLocalDate(key)
  date.setDate(date.getDate() + offset)
  return localDay(date)
}

// An unfinished today is never a miss. A single blank day bridges two
// writing days, but never earns a day of its own.
export function calculateWritingStreak(
  activeDates: Iterable<string>,
  today = localDay(),
) {
  const days = new Set(activeDates)
  let count = 0
  let missed = 0
  let day = days.has(today) ? today : shiftDay(today, -1)
  while (missed < 2) {
    if (days.has(day)) {
      count++
      missed = 0
    } else {
      missed++
    }
    day = shiftDay(day, -1)
  }
  return count
}

export function isFrozenDay(
  days: ReadonlySet<string>,
  day: string,
  today: string,
) {
  if (day >= today || days.has(day) || !days.has(shiftDay(day, -1)))
    return false
  const next = shiftDay(day, 1)
  return next === today || days.has(next)
}

export function streakStatus(days: ReadonlySet<string>, today: string) {
  const covered = isFrozenDay(days, shiftDay(today, -1), today)
  if (days.has(today)) return covered ? 'resumed' : 'written'
  return covered ? 'frozen' : 'idle'
}
