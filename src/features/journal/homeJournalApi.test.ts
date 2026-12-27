import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import {
  readHomeOnThisDayEntry,
  readRecentHomeEntries,
} from './journalApi'

type Response = { data: unknown; error: null }
type Builder = {
  select(fields: string): Builder
  eq(field: string, value: unknown): Builder
  in(field: string, value: unknown): Builder
  order(field: string, options?: { ascending?: boolean }): Builder
  limit(value: number): Builder
  maybeSingle(): Promise<Response>
  then: Promise<Response>['then']
}

function journalClient(responses: Response[]) {
  const calls: Array<{
    table: string
    select?: string
    filters: Array<[string, string, unknown]>
    limit?: number
  }> = []
  const from = vi.fn((table: string) => {
    const call: {
      table: string
      select?: string
      filters: Array<[string, string, unknown]>
      limit?: number
    } = { table, filters: [] }
    calls.push(call)
    const response = responses.shift() ?? { data: null, error: null }
    const query = {} as Builder
    query.select = (fields: string) => {
      call.select = fields
      return query
    }
    query.eq = (field: string, value: unknown) => {
      call.filters.push(['eq', field, value])
      return query
    }
    query.in = (field: string, value: unknown) => {
      call.filters.push(['in', field, value])
      return query
    }
    query.order = () => query
    query.limit = (value: number) => {
      call.limit = value
      return query
    }
    query.maybeSingle = async () => response
    const resultPromise = Promise.resolve(response)
    query.then = resultPromise.then.bind(resultPromise)
    return query
  })
  return { client: { from } as unknown as SupabaseClient, calls, from }
}

describe('bounded Home journal reads', () => {
  it('loads at most three saved title/date previews for the active owner', async () => {
    const fixture = {
      id: 'synthetic-entry',
      title: 'Synthetic title',
      entry_date: '2026-12-26',
      updated_at: '2026-12-26T12:00:00.000Z',
    }
    const { client, calls } = journalClient([
      { data: [fixture], error: null },
    ])

    await expect(readRecentHomeEntries(client, 'synthetic-owner')).resolves.toEqual([
      fixture,
    ])

    expect(calls).toHaveLength(1)
    expect(calls[0].select).toBe('id,title,entry_date,updated_at')
    expect(calls[0].filters).toContainEqual(['eq', 'user_id', 'synthetic-owner'])
    expect(calls[0].filters).toContainEqual(['eq', 'status', 'saved'])
    expect(calls[0].limit).toBe(3)
  })

  it('queries same-day saved metadata only and scopes both reads to the active owner', async () => {
    const memory = {
      id: 'synthetic-memory',
      title: 'Synthetic memory',
      entry_date: '2024-12-27',
    }
    const { client, calls } = journalClient([
      { data: { entry_date: '2023-01-01' }, error: null },
      { data: memory, error: null },
    ])

    await expect(
      readHomeOnThisDayEntry(client, 'synthetic-owner', '2026-12-27'),
    ).resolves.toEqual(memory)

    expect(calls).toHaveLength(2)
    expect(calls.map((call) => call.select)).toEqual([
      'entry_date',
      'id,title,entry_date',
    ])
    for (const call of calls) {
      expect(call.table).toBe('journal_entries')
      expect(call.filters).toContainEqual(['eq', 'user_id', 'synthetic-owner'])
      expect(call.filters).toContainEqual(['eq', 'status', 'saved'])
      expect(call.limit).toBe(1)
      expect(call.select).not.toContain('body')
      expect(call.select).not.toContain('mood')
      expect(call.select).not.toContain('tags')
    }
    expect(calls[1].filters).toContainEqual([
      'in',
      'entry_date',
      ['2025-12-27', '2024-12-27', '2023-12-27'],
    ])
  })

  it('handles leap day deterministically and never matches February 28', async () => {
    const memory = {
      id: 'leap-memory',
      title: 'Leap memory',
      entry_date: '2024-02-29',
    }
    const { client, calls } = journalClient([
      { data: { entry_date: '2023-02-28' }, error: null },
      { data: memory, error: null },
    ])

    await expect(
      readHomeOnThisDayEntry(client, 'synthetic-owner', '2028-02-29'),
    ).resolves.toEqual(memory)
    expect(calls[1].filters).toContainEqual([
      'in',
      'entry_date',
      ['2024-02-29'],
    ])
  })

  it('returns no memory when there is no prior matching local calendar date', async () => {
    const { client, calls } = journalClient([
      { data: { entry_date: '2025-10-01' }, error: null },
      { data: null, error: null },
    ])

    await expect(
      readHomeOnThisDayEntry(client, 'synthetic-owner', '2026-12-27'),
    ).resolves.toBeNull()
    expect(calls[1].filters).toContainEqual([
      'in',
      'entry_date',
      ['2025-12-27'],
    ])
  })
})
