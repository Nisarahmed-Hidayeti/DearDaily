import type { SupabaseClient } from '@supabase/supabase-js'
import { expect, it, vi } from 'vitest'
import { entryTitle, newDraft, saveEntry } from './journalApi'

it('keeps an intentionally empty title empty in cloud storage', async () => {
  const query = {
    insert: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: { id: 'synthetic-entry' }, error: null }),
  }
  const draft = newDraft()
  const client = { from: () => query } as unknown as SupabaseClient
  await saveEntry(client, 'synthetic-owner', 'synthetic-entry', draft, null)
  expect(query.insert).toHaveBeenCalledWith(
    expect.objectContaining({ title: '', entry_date: draft.entry_date }),
  )
  expect(entryTitle('', draft.entry_date)).not.toBe('')
})

it.each([
  [0, null, 'retryable'],
  [503, null, 'retryable'],
  [429, null, 'retryable'],
  [401, null, 'auth'],
  [406, 'PGRST116', 'conflict'],
  [409, '23505', 'conflict'],
  [400, '23514', 'failed'],
])(
  'classifies save failures (%s, %s) while retaining the version guard',
  async (status, code, kind) => {
    const query = {
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi
        .fn()
        .mockResolvedValue({ data: null, error: { code }, status }),
    }
    const client = { from: () => query } as unknown as SupabaseClient
    await expect(
      saveEntry(client, 'synthetic-owner', 'synthetic-entry', newDraft(), 4),
    ).rejects.toMatchObject({ kind })
    expect(query.eq).toHaveBeenCalledWith('version', 4)
  },
)

it.each([
  [4, 5, 'Synthetic body', true],
  [null, 1, 'Synthetic body', true],
  [4, 5, 'An independent edit', false],
  [4, 6, 'Synthetic body', false],
] as const)(
  'reconciles a single matching committed revision (%s, %s, %s)',
  async (version, serverVersion, body, confirmed) => {
    const draft = { ...newDraft(), title: 'Test entry', body: 'Synthetic body' }
    const row = {
      ...draft,
      body,
      version: serverVersion,
      user_id: 'synthetic-owner',
      id: 'synthetic-entry',
    }
    const query = {
      insert: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi
        .fn()
        .mockResolvedValueOnce({
          data: null,
          error: { code: version === null ? '23505' : 'PGRST116' },
        })
        .mockResolvedValueOnce({ data: row, error: null }),
    }
    const client = { from: () => query } as unknown as SupabaseClient
    const attempt = saveEntry(client, row.user_id, row.id, draft, version)
    if (confirmed) await expect(attempt).resolves.toBe(row)
    else await expect(attempt).rejects.toMatchObject({ kind: 'conflict' })
    expect(query.eq).toHaveBeenCalledWith('user_id', row.user_id)
    expect(query.eq).toHaveBeenCalledWith('id', row.id)
    expect(
      query.insert.mock.calls.length + query.update.mock.calls.length,
    ).toBe(1)
  },
)
