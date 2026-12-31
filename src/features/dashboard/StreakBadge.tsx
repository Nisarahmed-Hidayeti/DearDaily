import { useEffect, useState } from 'react'
import { Snowflake, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { streakStatus } from '../journal/writingStreak'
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

export function StreakBadge({
  activeDates,
  today,
  count,
  workspace,
}: {
  activeDates: string[]
  today: string
  count: number
  workspace: string
}) {
  const status = streakStatus(new Set(activeDates), today)
  const event = today + status
  const [play] = useState(
    () => status !== 'idle' && lastAnimation.get(workspace) !== event,
  )
  useEffect(() => {
    if (play) lastAnimation.set(workspace, event)
  }, [event, play, workspace])
  const streakLabel =
    count === 0
      ? 'No current writing streak'
      : `${count} day writing streak, ${status === 'frozen' ? 'yesterday protected, write today' : status === 'idle' ? 'today is still open' : 'written today'}`

  return (
    <Link
      to="/app/notifications"
      className="streak-trigger"
      data-streak={status}
      data-play={play}
      aria-label={`Open Activity Center. ${streakLabel}`}
      title={`Activity Center · ${streakLabel}`}
    >
      <StreakMark status={status} count={count} />
    </Link>
  )
}
