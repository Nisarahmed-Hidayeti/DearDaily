import { useEffect, useMemo, useState } from 'react'
import { journalStats } from '../journal/journalStats'
import {
  localDay,
  readJournalOverview,
  readJournalStreak,
} from '../journal/journalApi'
import type { WritingCalendarState } from './WritingDays'
import { parseLocalDate } from '../../lib/dates'

type Overview = Awaited<ReturnType<typeof readJournalOverview>>

function dateWindow(today: string, weekOffset: number) {
  const activityEnd = parseLocalDate(today)
  activityEnd.setDate(activityEnd.getDate() + Math.ceil(weekOffset / 12) * 84)
  const activity = journalStats([], activityEnd).activity
  return { start: activity[0].date, end: activity.at(-1)!.date }
}

export function useCloudWritingDays(
  client: Parameters<typeof readJournalOverview>[0] | null,
  userId: string | null,
  weekOffset: number,
  enabled: boolean,
  refreshToken?: unknown,
) {
  const today = localDay()
  const range = useMemo(
    () => dateWindow(today, weekOffset),
    [today, weekOffset],
  )
  const [snapshot, setSnapshot] = useState<{
    userId: string
    end: string
    today: string
    overview: Overview
    streak: number
  } | null>(null)
  const [error, setError] = useState(false)
  const current =
    enabled &&
    client &&
    userId &&
    snapshot?.userId === userId &&
    snapshot.end === range.end &&
    snapshot.today === today
      ? snapshot
      : null

  useEffect(() => {
    if (!enabled || !client || !userId) return
    let active = true
    let request = 0
    const load = async () => {
      const sequence = ++request
      try {
        const [overview, streak] = await Promise.all([
          readJournalOverview(client, range.start, range.end),
          readJournalStreak(client, today),
        ])
        if (!active || sequence !== request) return
        setSnapshot({ userId, end: range.end, today, overview, streak })
        setError(false)
      } catch {
        if (active && sequence === request) setError(true)
      }
    }
    void load()
    window.addEventListener('focus', load)
    window.addEventListener('online', load)
    return () => {
      active = false
      window.removeEventListener('focus', load)
      window.removeEventListener('online', load)
    }
  }, [client, enabled, range.end, range.start, refreshToken, today, userId])

  return {
    activeDates: current
      ? Object.keys(current.overview.activity).filter(
          (key) => current.overview.activity[key] > 0,
        )
      : [],
    streak: current?.streak ?? 0,
    calendarState: current ? 'ready' : error ? 'error' : 'loading',
  } satisfies {
    activeDates: string[]
    streak: number
    calendarState: WritingCalendarState
  }
}
