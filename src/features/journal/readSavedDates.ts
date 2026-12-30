import type { SupabaseClient } from '@supabase/supabase-js'
import { shiftDay } from './writingStreak'

// Fetch only dates. Continue past the calendar window only while the current
// streak could extend further. A date cursor skips duplicate pages on one day.
export async function readSavedDates(
  client: SupabaseClient,
  userId: string,
  start: string,
  end: string,
  signal: AbortSignal,
  includeStreak = false,
): Promise<string[]> {
  const dates = new Set<string>()
  let following = end
  let cursor = end
  const limit = 128
  while (!signal.aborted) {
    let query = client
      .from('journal_entries')
      .select('entry_date')
      .eq('user_id', userId)
      .eq('status', 'saved')
      .lte('entry_date', cursor)
    if (!includeStreak) query = query.gte('entry_date', start)
    const { data, error } = await query
      .order('entry_date', { ascending: false })
      .limit(limit)
      .abortSignal(signal)
    if (error || !data) throw new Error('Writing days unavailable')
    for (const { entry_date: key } of data) {
      if (dates.has(key)) continue
      if (key < shiftDay(following, -2)) includeStreak = false
      if (!includeStreak && key < start) return [...dates]
      dates.add(key)
      following = key
    }
    if (data.length < limit || (!includeStreak && following <= start)) break
    cursor = shiftDay(following, -1)
  }
  return [...dates]
}
