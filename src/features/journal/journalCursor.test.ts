import type { SupabaseClient } from '@supabase/supabase-js'
import { expect, it, vi } from 'vitest'
import { readJournalPage } from './journalApi'

it('uses the last displayed row as the cursor and keeps the lookahead for the next page', async () => {
  const response = Array.from({ length: 25 }, (_, index) => ({
    id: `entry-${index}`,
    title: `Entry ${index}`,
    entry_date: '2026-11-30',
    updated_at: `2026-11-30T10:${String(index).padStart(2, '0')}:00.000Z`,
    pinned_at: null,
  }))
  const rpc = vi
    .fn()
    .mockResolvedValueOnce({ data: response, error: null })
    .mockResolvedValueOnce({ data: response.slice(24), error: null })
  const client = { rpc } as unknown as SupabaseClient
  const filters = { search: '', mood: null, date: null, order: 'newest' }
  const first = await readJournalPage(client, { ...filters, after: null })
  expect(first.rows).toHaveLength(24)
  expect(first.next?.id).toBe('entry-23')
  const second = await readJournalPage(client, {
    ...filters,
    after: first.next,
  })
  expect(second.rows.map(({ id }) => id)).toEqual(['entry-24'])
  expect(second.next).toBeNull()
  expect(rpc).toHaveBeenLastCalledWith(
    'private_journal_page_after_v2',
    expect.objectContaining({
      after_id: 'entry-23',
      after_updated_at: '2026-11-30T10:23:00.000Z',
    }),
  )
})
