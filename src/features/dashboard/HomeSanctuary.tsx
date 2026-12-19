import { ArrowRight, CalendarDays, PenLine } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatLocalDate, parseLocalDate } from '../../lib/dates'
import { localDay } from '../journal/journalApi'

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
  body: string
  updated_at?: string
}

export function HomeSanctuary({
  memories,
  total,
  words,
  activeDates,
}: {
  memories: HomeMemory[]
  total?: number
  words?: number
  activeDates?: string[]
}) {
  const today = localDay()
  const now = new Date()
  const hour = now.getHours()
  const greeting =
    hour < 12
      ? 'Good morning.'
      : hour < 18
        ? 'Good afternoon.'
        : 'Good evening.'
  const latest = [...memories].sort((a, b) =>
    (b.updated_at ?? b.entry_date).localeCompare(
      a.updated_at ?? a.entry_date,
    ),
  )[0]
  const weekStart = parseLocalDate(today)
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7))
  const written = new Set(
    activeDates ?? memories.map((memory) => memory.entry_date),
  )
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekStart)
    date.setDate(weekStart.getDate() + index)
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    return { date, key, active: written.has(key), current: key === today }
  })
  const todayLabel = formatLocalDate(now)

  return (
    <section className="home-sanctuary" aria-label="Your journal home">
      <div className="home-welcome">
        <p className="eyebrow">YOUR SPACE · {todayLabel.toUpperCase()}</p>
        <h1>{latest ? greeting : 'DearDaily — Your personal journal'}</h1>
        <p className="home-subtitle">
          {latest
            ? 'Your thoughts are here when you want to return.'
            : 'Life happens once. Remember it forever.'}
        </p>
        <div className="home-actions">
          <Link
            className="button"
            to={latest ? `/app/write/${latest.id}` : '/app/write'}
          >
            <PenLine size={17} />
            {latest ? 'Continue writing' : 'Write today'}
            <ArrowRight size={16} />
          </Link>
          {latest && (
            <Link className="home-secondary-link" to="/app/write">
              Start a new page
            </Link>
          )}
        </div>
        {total !== undefined && words !== undefined && (
          <p className="home-whisper">
            {total} {total === 1 ? 'page' : 'pages'} · {words.toLocaleString()}{' '}
            {words === 1 ? 'word' : 'words'} saved
          </p>
        )}
      </div>

      <aside className="home-reflection" aria-label="Daily reflection">
        <span className="home-reflection-mark" aria-hidden="true">
          ✳
        </span>
        <p className="eyebrow">A MOMENT TO REFLECT</p>
        <h2>{promptFor(today)}</h2>
        <Link
          to={`/app/write?prompt=${encodeURIComponent(promptFor(today))}`}
        >
          Begin with this <ArrowRight size={15} />
        </Link>
      </aside>

      <section className="home-week" aria-label="This week in your journal">
        <div className="home-week-heading">
          <span className="home-week-icon">
            <CalendarDays size={17} />
          </span>
          <div>
            <h2>This week</h2>
            <p>
              {days.filter((day) => day.active).length
                ? `${days.filter((day) => day.active).length} ${days.filter((day) => day.active).length === 1 ? 'day' : 'days'} with a saved page`
                : 'A fresh week, open to begin.'}
            </p>
          </div>
        </div>
        <div
          className="home-week-days"
          role="list"
          aria-label="Writing days this week"
        >
          {days.map(({ date, key, active, current }) => (
            <span
              className={`home-week-day${active ? ' is-written' : ''}${current ? ' is-today' : ''}`}
              key={key}
              role="listitem"
              aria-label={`${new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(date)}${active ? ', page saved' : ''}${current ? ', today' : ''}`}
            >
              <span>
                {new Intl.DateTimeFormat(undefined, {
                  weekday: 'short',
                }).format(date)}
              </span>
              <i aria-hidden="true">{date.getDate()}</i>
              <b aria-hidden="true">{active ? '✓' : ''}</b>
            </span>
          ))}
        </div>
      </section>
    </section>
  )
}
