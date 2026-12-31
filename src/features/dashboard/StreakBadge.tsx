import { useEffect, useState } from 'react'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Feather,
  Snowflake,
  Sparkles,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Modal } from '../../components/Shared'
import { formatLocalDate } from '../../lib/dates'
import { isFrozenDay, streakStatus } from '../journal/writingStreak'
import {
  datesForWeek,
  useWeekSwipe,
  type WritingCalendarState,
} from './writingWeek'
import './streak.css'

type Status = ReturnType<typeof streakStatus>
const lastAnimation = new Map<string, string>()

function StreakMark({ status, count }: { status: Status; count: number }) {
  const earned = status === 'written' || status === 'resumed'
  return (
    <span className="streak-mark" aria-hidden="true">
      <span className="streak-star">
        {status === 'resumed' && <Snowflake className="streak-thaw" />}
        {status === 'frozen' ? <Snowflake /> : <Sparkles />}
        {status !== 'idle' && <i className="streak-glints" />}
      </span>
      <span className="streak-roll">
        {earned && <span className="streak-before">{count - 1}</span>}
        <span>{count}</span>
      </span>
    </span>
  )
}

function StreakTrigger({
  status,
  count,
  today,
  workspace,
  onOpen,
}: {
  status: Status
  count: number
  today: string
  workspace: string
  onOpen: () => void
}) {
  const event = today + status
  const [play] = useState(
    () => status !== 'idle' && lastAnimation.get(workspace) !== event,
  )
  useEffect(() => {
    if (play) lastAnimation.set(workspace, event)
  }, [event, play, workspace])
  const label =
    count === 0
      ? 'No current writing streak'
      : `${count} day writing streak, ${status === 'frozen' ? 'yesterday protected, write today' : status === 'idle' ? 'today is still open' : 'written today'}`
  return (
    <button
      type="button"
      className="streak-trigger"
      data-streak={status}
      data-play={play}
      aria-label={label}
      aria-haspopup="dialog"
      title={label}
      onClick={onOpen}
    >
      <StreakMark status={status} count={count} />
    </button>
  )
}

export function StreakBadge({
  activeDates,
  today,
  count,
  workspace,
  weekOffset,
  onWeekChange,
  calendarState = 'ready',
}: {
  activeDates: string[]
  today: string
  count: number
  workspace: string
  weekOffset: number
  onWeekChange: (offset: number) => void
  calendarState?: WritingCalendarState
}) {
  const [open, setOpen] = useState(false)
  const swipe = useWeekSwipe(weekOffset, onWeekChange)
  const days = new Set(activeDates)
  const status = streakStatus(days, today)
  const earned = days.has(today)
  const message = {
    idle: count ? 'Today is still open' : 'Start your streak',
    frozen: 'Yesterday is covered',
    written: 'You wrote today',
    resumed: 'Your streak continues',
  }[status]
  const week = datesForWeek(today, weekOffset)
  const range = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).formatRange(week[0].date, week[6].date)
  return (
    <>
      <StreakTrigger
        key={workspace + today + status}
        status={status}
        count={count}
        today={today}
        workspace={workspace}
        onOpen={() => setOpen(true)}
      />
      {open && (
        <Modal
          title="Writing streak"
          className="streak-sheet"
          onClose={() => setOpen(false)}
        >
          <div className="streak-story" data-streak={status} data-play="true">
            <div className="streak-hero">
              <StreakMark status={status} count={count} />
              <span>
                <span className="sr-only">{count} </span>writing{' '}
                {count === 1 ? 'day' : 'days'}
              </span>
            </div>
            <div className="streak-calendar" {...swipe}>
              <nav className="streak-pager" aria-label="Streak weeks">
                <button
                  type="button"
                  aria-label="Previous week"
                  onClick={() => onWeekChange(weekOffset - 1)}
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={weekOffset === 0}
                  aria-label={
                    weekOffset === 0 ? 'This week' : 'Return to this week'
                  }
                  onClick={() => onWeekChange(0)}
                >
                  <span aria-live="polite">{range}</span>
                </button>
                <button
                  type="button"
                  aria-label="Next week"
                  disabled={weekOffset >= 0}
                  onClick={() => onWeekChange(weekOffset + 1)}
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </nav>
              <ol
                aria-label={range}
                aria-busy={calendarState === 'loading'}
                className="streak-trail"
              >
                {week.map(({ key, date }) => {
                  const written = days.has(key)
                  const frozen = isFrozenDay(days, key, today)
                  const state = written
                    ? 'written'
                    : frozen
                      ? 'protected'
                      : 'empty'
                  const detail = written
                    ? ', written'
                    : frozen
                      ? ', streak protected'
                      : ''
                  return (
                    <li key={key} data-day={state}>
                      <Link
                        to={`/app/journal?date=${key}`}
                        aria-current={key === today ? 'date' : undefined}
                        aria-label={`Open journal for ${formatLocalDate(date)}${detail}${key === today ? ', today' : ''}`}
                        onClick={() => setOpen(false)}
                      >
                        <span aria-hidden="true">
                          {key === today
                            ? 'Today'
                            : date.toLocaleDateString(undefined, {
                                weekday: 'short',
                              })}
                        </span>
                        <i aria-hidden="true">
                          {date.getDate()}
                          {written ? (
                            <Check strokeWidth={3} />
                          ) : frozen ? (
                            <Snowflake />
                          ) : null}
                        </i>
                      </Link>
                    </li>
                  )
                })}
              </ol>
              {calendarState === 'loading' && (
                <small role="status">Checking writing days…</small>
              )}
              {calendarState === 'error' && (
                <small role="status">Some writing days may be missing.</small>
              )}
            </div>
            <h3>{message}</h3>
            <p>
              {status === 'frozen'
                ? 'Write today to keep your streak. If you miss today too, it resets at midnight.'
                : 'One missed day holds your count. Two missed days in a row reset it.'}
            </p>
            {!earned && (
              <Link
                className="streak-write"
                to="/app/write"
                onClick={() => setOpen(false)}
              >
                <Feather size={17} aria-hidden="true" /> Write today
              </Link>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}
