import { useId } from 'react'
import { ArrowLeft, ArrowRight, Check, Sparkles, Snowflake } from 'lucide-react'
import { Link } from 'react-router-dom'
import { parseLocalDate } from '../../lib/dates'
import { localDay } from '../journal/journalApi'
import { isFrozenDay, streakStatus } from '../journal/writingStreak'
import {
  datesForWeek,
  useWeekSwipe,
  type WritingCalendarState,
} from './writingWeek'
import './home.css'
import './streak.css'

export type { WritingCalendarState } from './writingWeek'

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

export { calculateWritingStreak } from '../journal/writingStreak'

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
  const swipe = useWeekSwipe(weekOffset, changeWeek)
  const today = localDay()
  const days = datesForWeek(today, weekOffset)
  const written = new Set(activeDates)
  const start = days[0].date
  const end = days[6].date
  const label = weekLabel(today, weekOffset, start, end)
  const todayWritten = written.has(today)
  const frozen = streakStatus(written, today) === 'frozen'
  const StreakIcon = frozen ? Snowflake : Sparkles

  function changeWeek(next: number) {
    if (next > 0) return
    onWeekChange?.(next)
  }

  const streakLabel =
    streak === 0
      ? 'No current writing streak'
      : `${streak} day${streak === 1 ? '' : 's'} of writing${todayWritten ? ', written today' : frozen ? ', yesterday protected' : ', today is still open'}`

  return (
    <section
      className="home-week-panel writing-days"
      role="region"
      aria-labelledby={`writing-days-${id}`}
    >
      <div className="home-section-heading writing-days-heading">
        <h2 id={`writing-days-${id}`}>Writing days</h2>
        <span
          className={`writing-streak${todayWritten ? ' is-active' : frozen ? ' is-frozen' : ''}`}
          role="img"
          aria-label={streakLabel}
          title={streakLabel}
        >
          <StreakIcon size={16} aria-hidden="true" />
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
        {...swipe}
      >
        {days.map(({ date, key }) => {
          const active = written.has(key)
          const covered = isFrozenDay(written, key, today)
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
              <Link
                aria-current={currentDay ? 'date' : undefined}
                className={`home-week-day${active ? ' is-written' : covered ? ' is-frozen' : ''}${currentDay ? ' is-today' : ''}`}
                to={`/app/journal?date=${key}`}
                aria-label={`${dayLabel}, ${active ? 'open saved entries' : 'open journal'}${covered ? ', streak protected' : ''}${currentDay ? ', today' : ''}`}
              >
                <span aria-hidden="true">{dayName}</span>
                <strong>{date.getDate()}</strong>
                <span className="day-check" aria-hidden="true">
                  {active ? (
                    <Check size={15} strokeWidth={3.4} />
                  ) : covered ? (
                    <Snowflake size={15} />
                  ) : null}
                </span>
              </Link>
            </li>
          )
        })}
      </ol>
      {frozen && weekOffset === 0 && calendarState === 'ready' && (
        <small>Yesterday is covered. Write today to keep your streak.</small>
      )}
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
