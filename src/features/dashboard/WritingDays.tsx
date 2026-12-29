import { useId, useRef, type TouchEvent } from 'react'
import { ArrowLeft, ArrowRight, Check, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { parseLocalDate } from '../../lib/dates'
import { localDay } from '../journal/journalApi'
import './home.css'

export type WritingCalendarState = 'ready' | 'loading' | 'error'

function datesForWeek(today: string, offset: number) {
  const start = parseLocalDate(today)
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) + offset * 7)
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    return {
      date,
      key: [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0'),
      ].join('-'),
    }
  })
}

function weekLabel(today: string, offset: number, start: Date, end: Date) {
  if (offset === 0) return 'This week'
  if (offset === -1) return 'Last week'
  if (offset < -1 && offset >= -4) return `${Math.abs(offset)} weeks ago`

  const currentYear = parseLocalDate(today).getFullYear()
  const sameYear = start.getFullYear() === end.getFullYear()
  const sameMonth = sameYear && start.getMonth() === end.getMonth()
  const date = (value: Date, includeMonth: boolean) =>
    new Intl.DateTimeFormat(undefined, {
      ...(includeMonth ? { month: 'short' as const } : {}),
      day: 'numeric',
    }).format(value)

  if (sameMonth) return `${date(start, true)}–${date(end, false)}`
  if (sameYear) return `${date(start, true)}–${date(end, true)}`
  const first = `${date(start, true)}, ${start.getFullYear()}`
  const last = `${date(end, true)}, ${end.getFullYear()}`
  if (start.getFullYear() === currentYear && end.getFullYear() === currentYear)
    return `${date(start, true)}–${date(end, true)}`
  return `${first}–${last}`
}

export function calculateWritingStreak(activeDates: Iterable<string>, today = localDay()) {
  const days = new Set(activeDates)
  const end = parseLocalDate(today)
  if (!days.has(today)) end.setDate(end.getDate() - 1)
  let streak = 0
  while (days.has(localDay(end))) {
    streak++
    end.setDate(end.getDate() - 1)
  }
  return streak
}

export function WritingDays({
  activeDates = [],
  streak = 0,
  calendarState = 'ready',
  weekOffset = 0,
  onWeekChange,
}: {
  activeDates?: string[]
  streak?: number
  calendarState?: WritingCalendarState
  weekOffset?: number
  onWeekChange?: (offset: number) => void
}) {
  const id = useId()
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const today = localDay()
  const days = datesForWeek(today, weekOffset)
  const written = new Set(activeDates)
  const start = days[0].date
  const end = days[6].date
  const label = weekLabel(today, weekOffset, start, end)
  const todayWritten = written.has(today)

  function changeWeek(next: number) {
    if (next > 0) return
    onWeekChange?.(next)
  }

  function onTouchEnd(event: TouchEvent<HTMLOListElement>) {
    const startTouch = touchStart.current
    touchStart.current = null
    if (!startTouch || event.changedTouches.length === 0) return
    const deltaX = event.changedTouches[0].clientX - startTouch.x
    const deltaY = event.changedTouches[0].clientY - startTouch.y
    if (Math.abs(deltaX) < 48 || Math.abs(deltaX) <= Math.abs(deltaY)) return
    changeWeek(weekOffset + (deltaX > 0 ? -1 : 1))
  }

  const streakLabel =
    streak === 0
      ? 'No current writing streak'
      : `${streak} day${streak === 1 ? '' : 's'} in a row${todayWritten ? ', written today' : ', today is still open'}`

  return (
    <section
      className="home-week-panel writing-days"
      role="region"
      aria-labelledby={`writing-days-${id}`}
    >
      <div className="home-section-heading writing-days-heading">
        <h2 id={`writing-days-${id}`}>Writing days</h2>
        <span
          className={`writing-streak${streak ? ' is-active' : ''}`}
          role="img"
          aria-label={streakLabel}
          title={streakLabel}
        >
          <Sparkles size={16} aria-hidden="true" />
          <span key={streak} className="streak-count">
            {streak}
          </span>
        </span>
      </div>
      <nav className="home-week-nav" aria-label="Change week">
        <button
          type="button"
          aria-label="Previous week"
          onClick={() => changeWeek(weekOffset - 1)}
        >
          <ArrowLeft size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="writing-week-label"
          aria-label={weekOffset === 0 ? 'This week' : 'Return to this week'}
          disabled={weekOffset === 0}
          onClick={() => changeWeek(0)}
        >
          {label}
        </button>
        <button
          type="button"
          aria-label="Next week"
          disabled={weekOffset >= 0}
          onClick={() => changeWeek(weekOffset + 1)}
        >
          <ArrowRight size={16} aria-hidden="true" />
        </button>
      </nav>
      <ol
        className="home-week-days"
        aria-busy={calendarState === 'loading'}
        aria-label={`${label}, Monday through Sunday`}
        onTouchStart={(event) => {
          touchStart.current = {
            x: event.touches[0]?.clientX ?? 0,
            y: event.touches[0]?.clientY ?? 0,
          }
        }}
        onTouchEnd={onTouchEnd}
      >
        {days.map(({ date, key }) => {
          const active = written.has(key)
          const currentDay = key === today
          const dayLabel = new Intl.DateTimeFormat(undefined, {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
          }).format(date)
          const dayName = new Intl.DateTimeFormat(undefined, {
            weekday: 'short',
          }).format(date)
          return (
            <li key={key}>
              {active ? (
                <Link
                  aria-current={currentDay ? 'date' : undefined}
                  className={`home-week-day is-written${currentDay ? ' is-today' : ''}`}
                  to={`/app/journal?date=${key}`}
                  aria-label={`${dayLabel}, open saved entries${currentDay ? ', today' : ''}`}
                >
                  <span aria-hidden="true">{dayName}</span>
                  <strong>{date.getDate()}</strong>
                  <span className="day-check" aria-hidden="true">
                    <Check size={15} strokeWidth={3.4} />
                  </span>
                </Link>
              ) : (
                <span
                  aria-current={currentDay ? 'date' : undefined}
                  className={`home-week-day${currentDay ? ' is-today' : ''}`}
                  aria-label={`${dayLabel}${currentDay ? ', today' : ''}`}
                >
                  <span aria-hidden="true">{dayName}</span>
                  <strong>{date.getDate()}</strong>
                  <span className="day-check" aria-hidden="true" />
                </span>
              )}
            </li>
          )
        })}
      </ol>
      {calendarState !== 'ready' && (
        <small role="status">
          {calendarState === 'loading'
            ? 'Checking writing days…'
            : 'Some writing days may be missing.'}
        </small>
      )}
    </section>
  )
}
