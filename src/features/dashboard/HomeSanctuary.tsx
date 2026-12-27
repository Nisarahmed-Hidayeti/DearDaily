import type { ReactNode } from 'react'
import { CalendarDays, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatLocalDate, parseLocalDate } from '../../lib/dates'
import { entryTitle, localDay } from '../journal/journalApi'

const prompts = [
  'What felt quietly good about today?',
  'What would you like to remember from this week?',
  'What is taking up space in your mind right now?',
  'When did you feel most like yourself today?',
  'What small thing are you grateful you noticed?',
  'What can you let be unfinished for now?',
  'What would you tell a friend having your kind of day?',
]

function promptFor(date: string) {
  const day = Number(date.slice(-2))
  return prompts[(day - 1) % prompts.length]
}

export interface HomeMemory {
  id: string
  title: string
  entry_date: string
  updated_at?: string
}

export function findOnThisDay(memories: HomeMemory[], today = localDay()) {
  const monthAndDay = today.slice(5)
  return memories
    .filter(
      (memory) =>
        memory.entry_date < today && memory.entry_date.slice(5) === monthAndDay,
    )
    .sort(
      (a, b) =>
        b.entry_date.localeCompare(a.entry_date) ||
        (b.updated_at ?? '').localeCompare(a.updated_at ?? '') ||
        b.id.localeCompare(a.id),
    )[0] ?? null
}

export function HomeSanctuary({
  onThisDay = null,
  recentEntries = [],
  activeDates = [],
  activity,
}: {
  onThisDay?: HomeMemory | null
  recentEntries?: HomeMemory[]
  activeDates?: string[]
  activity?: ReactNode
}) {
  const today = localDay()
  const todayDate = parseLocalDate(today)
  const monthAndDay = today.slice(5)
  const question = promptFor(today)
  const weekStart = parseLocalDate(today)
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7))
  const written = new Set(activeDates)
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekStart)
    date.setDate(weekStart.getDate() + index)
    const key = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-')
    return { date, key, active: written.has(key), current: key === today }
  })

  return (
    <section className="home-dashboard" aria-label="Journal overview">
      <header className="home-dashboard-top">
        <time dateTime={today}>{formatLocalDate(todayDate)}</time>
        {activity}
      </header>

      <div className={`home-return-card${onThisDay ? '' : ' is-prompt'}`}>
        {onThisDay ? (
          <Link
            className="home-return-link"
            to={'/app/write/' + onThisDay.id}
            aria-label={
              'Revisit ' +
              entryTitle(onThisDay.title, onThisDay.entry_date) +
              ', ' +
              onThisDay.entry_date.slice(0, 4)
            }
          >
            <span className="home-return-label">
              On this day · {onThisDay.entry_date.slice(0, 4)}
            </span>
            <strong>{entryTitle(onThisDay.title, onThisDay.entry_date)}</strong>
            <ChevronRight size={19} aria-hidden="true" />
          </Link>
        ) : (
          <Link
            className="home-return-link"
            to={'/app/write?prompt=' + encodeURIComponent(question)}
            aria-label={"Write from today's prompt: " + question}
          >
            <strong>{question}</strong>
            <ChevronRight size={19} aria-hidden="true" />
          </Link>
        )}
      </div>

      <section className="home-week-compact" aria-label="This week">
        <CalendarDays size={16} aria-hidden="true" />
        <ol className="home-week-days" aria-label="Writing days this week">
          {days.map(({ date, key, active, current }) => (
            <li
              className={`home-week-day${active ? ' is-written' : ''}${current ? ' is-today' : ''}`}
              key={key}
              aria-label={
                new Intl.DateTimeFormat(undefined, {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric',
                }).format(date) +
                (active ? ', page saved' : '') +
                (current ? ', today' : '')
              }
            >
              <span aria-hidden="true">
                {new Intl.DateTimeFormat(undefined, {
                  weekday: 'narrow',
                }).format(date)}
              </span>
              <i aria-hidden="true">{date.getDate()}</i>
              <b aria-hidden="true">{active ? '•' : ''}</b>
            </li>
          ))}
        </ol>
      </section>

      {recentEntries.length > 0 && (
        <section className="home-recent" aria-label="Recent entries">
          <ul>
            {recentEntries.slice(0, 3).map((entry) => (
              <li key={entry.id}>
                <Link to={'/app/write/' + entry.id}>
                  <span>{entryTitle(entry.title, entry.entry_date)}</span>
                  <time dateTime={entry.entry_date}>
                    {formatLocalDate(parseLocalDate(entry.entry_date))}
                  </time>
                </Link>
              </li>
            ))}
          </ul>
          <Link
            className="home-journal-link"
            to="/app/journal"
            aria-label="View My Journal"
            title="View My Journal"
          >
            <ChevronRight size={18} aria-hidden="true" />
          </Link>
        </section>
      )}
    </section>
  )
}
