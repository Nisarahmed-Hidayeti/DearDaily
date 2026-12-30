import { useRef, type TouchEvent } from 'react'
import { parseLocalDate } from '../../lib/dates'
import { shiftDay } from '../journal/writingStreak'

export type WritingCalendarState = 'ready' | 'loading' | 'error'

export function weekStart(today: string, offset = 0) {
  const weekday = (parseLocalDate(today).getDay() + 6) % 7
  return shiftDay(today, offset * 7 - weekday)
}

export function datesForWeek(today: string, offset: number) {
  const start = weekStart(today, offset)
  return Array.from({ length: 7 }, (_, index) => {
    const key = shiftDay(start, index)
    return { key, date: parseLocalDate(key) }
  })
}

export function useWeekSwipe(offset: number, change: (next: number) => void) {
  const start = useRef<{ x: number; y: number } | null>(null)
  return {
    onTouchStart(event: TouchEvent) {
      const touch = event.touches[0]
      start.current =
        event.touches.length === 1
          ? { x: touch.clientX, y: touch.clientY }
          : null
    },
    onTouchCancel() {
      start.current = null
    },
    onTouchEnd(event: TouchEvent) {
      const origin = start.current
      start.current = null
      const end = event.changedTouches[0]
      if (!origin || !end) return
      const dx = end.clientX - origin.x
      if (Math.abs(dx) < 48 || Math.abs(dx) <= Math.abs(end.clientY - origin.y))
        return
      const next = offset + (dx > 0 ? -1 : 1)
      if (next <= 0) change(next)
    },
  }
}
