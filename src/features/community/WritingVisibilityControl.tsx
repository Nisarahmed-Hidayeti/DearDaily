import { useState } from 'react'
import { Modal } from '../../components/Shared'
import { useAuth } from '../auth/AuthProvider'
import type { PublicProfile } from './communityApi'
import { rhythmActivity } from './publicRhythm'
export default function WritingVisibilityControl({
  saved,
  initial,
  defaultOn = false,
}: {
  saved: boolean
  initial: PublicProfile
  defaultOn?: boolean
}) {
  const { client } = useAuth()
  const timeZone =
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const useDefaults =
    defaultOn &&
    !initial.public_activity_live &&
    initial.public_streak == null &&
    !rhythmActivity(initial.public_rhythm)
  const [streak, setStreak] = useState(
      initial.public_streak != null || useDefaults,
    ),
    [calendar, setCalendar] = useState(
      !!rhythmActivity(initial.public_rhythm) || useDefaults,
    ),
    [live, setLive] = useState(!!initial.public_activity_live),
    [pending, setPending] = useState<{
      streak: boolean
      calendar: boolean
    } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  async function apply(next: { streak: boolean; calendar: boolean }) {
    if (!client || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await client.rpc('set_public_writing_visibility', {
        show_streak: next.streak,
        show_calendar: next.calendar,
        zone: timeZone,
      })
      if (
        result.error ||
        !result.data ||
        (next.streak
          ? !Number.isInteger(result.data.public_streak) ||
            result.data.public_streak < 0
          : result.data.public_streak !== null) ||
        (next.calendar
          ? !rhythmActivity(result.data.public_rhythm)
          : result.data.public_rhythm !== null)
      )
        throw Error()
      setStreak(next.streak)
      setCalendar(next.calendar)
      setLive(true)
      setPending(null)
    } catch {
      setError('Could not save your sharing choice. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="writing-visibility">
      <p className="tiny muted">Updates automatically.</p>
      <label className="row">
        <span>
          <strong>Writing streak</strong>
          <small>Show your current day count.</small>
        </span>
        <input
          type="checkbox"
          checked={streak}
          disabled={!saved || busy}
          onChange={(e) => {
            const next = { streak: e.target.checked, calendar }
            if (e.target.checked || (!live && calendar)) setPending(next)
            else void apply(next)
          }}
        />
      </label>
      <label className="row">
        <span>
          <strong>Writing calendar</strong>
          <small>Show writing days; your entries stay private.</small>
        </span>
        <input
          type="checkbox"
          checked={calendar}
          disabled={!saved || busy}
          onChange={(e) => {
            const next = { streak, calendar: e.target.checked }
            if (e.target.checked || (!live && streak)) setPending(next)
            else void apply(next)
          }}
        />
      </label>
      {!live && (streak || calendar) && (
        <button
          className="text-button"
          disabled={!saved || busy}
          onClick={() => setPending({ streak, calendar })}
        >
          Confirm updated sharing
        </button>
      )}
      {error && !pending && <p role="alert">{error}</p>}
      {pending && (
        <Modal
          title="Confirm rhythm sharing"
          onClose={() => {
            if (!busy) setPending(null)
          }}
        >
          <p>
            {pending.streak && pending.calendar
              ? 'Your public profile will show your current consecutive-day writing streak and the dates you saved writing from 11 weeks before this Monday through today, grouped into Monday-to-Sunday weeks.'
              : pending.calendar
                ? 'Your public profile will show the dates you saved writing from 11 weeks before this Monday through today, grouped into Monday-to-Sunday weeks.'
                : 'Your public profile will show your current streak of consecutive dates with a saved entry.'}{' '}
            Dates follow your time zone ({timeZone}); a backdated saved entry
            in that range is included. This updates as you write. Journal
            entries, titles, moods and text stay private. You can turn off
            either sharing choice at any time.
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="row">
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => setPending(null)}
            >
              Cancel
            </button>
            <button
              className="button"
              disabled={busy}
              onClick={() => void apply(pending)}
            >
              Confirm sharing
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
