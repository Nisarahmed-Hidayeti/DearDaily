import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { weekStart } from './writingWeek'
import { readSavedDates } from '../journal/readSavedDates'
import { calculateWritingStreak, shiftDay } from '../journal/writingStreak'
import { useLocalDay } from './useLocalDay'

export function useCloudWritingDays(
  client: SupabaseClient | null,
  userId: string | null,
  weekOffset: number,
  enabled: boolean,
  refreshToken?: unknown,
) {
  const today = useLocalDay()
  // Include both neighbours when a protected date falls on a week boundary.
  const monday = weekStart(today)
  const start = shiftDay(monday, -71)
  const olderWeek = weekOffset < -10 ? shiftDay(monday, weekOffset * 7) : null
  const [snapshot, setSnapshot] = useState<{
    userId: string
    today: string
    olderWeek: string | null
    activeDates: string[]
    streak: number
  } | null>(null)
  const [error, setError] = useState(false)
  const current =
    enabled &&
    client &&
    userId &&
    snapshot?.userId === userId &&
    snapshot.today === today
      ? snapshot
      : null

  useEffect(() => {
    if (!enabled || !client || !userId) return
    let controller: AbortController | undefined
    const load = async () => {
      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      try {
        const [recent, older] = await Promise.all([
          readSavedDates(client, userId, start, today, signal, true),
          olderWeek
            ? readSavedDates(
                client,
                userId,
                shiftDay(olderWeek, -1),
                shiftDay(olderWeek, 7),
                signal,
              )
            : [],
        ])
        if (signal.aborted) return
        setSnapshot({
          userId,
          today,
          olderWeek,
          activeDates: [...recent, ...older],
          streak: calculateWritingStreak(recent, today),
        })
        setError(false)
      } catch {
        if (!signal.aborted) setError(true)
      }
    }
    void load()
    window.addEventListener('focus', load)
    window.addEventListener('online', load)
    return () => {
      controller?.abort()
      window.removeEventListener('focus', load)
      window.removeEventListener('online', load)
    }
  }, [client, enabled, olderWeek, start, refreshToken, today, userId])

  const calendarState = error
    ? 'error'
    : current?.olderWeek === olderWeek
      ? 'ready'
      : 'loading'
  return {
    today,
    activeDates: current?.activeDates ?? [],
    streak: current?.streak ?? 0,
    calendarState,
  } as const
}
