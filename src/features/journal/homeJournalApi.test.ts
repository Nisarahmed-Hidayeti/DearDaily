import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import {
  readHomeMemoryCandidates,
  readHomePublishedStories,
  readRecentHomeEntries,
} from './journalApi'

type Response = { data: unknown; error: null }
type Builder = {
  select(fields: string): Builder
  eq(field: string, value: unknown): Builder
  order(field: string, options?: { ascending?: boolean }): Builder
  limit(value: number): Builder
  maybeSingle(): Promise<Response>
  then: Promise<Response>['then']
}

function homeClient(responses: Response[]) {
  const calls: Array<{
    table: string
    select?: string
    filters: Array<[string, unknown]>
    limit?: number
  }> = []
  const from = vi.fn((table: string) => {
    const call = {
      table,
      filters: [] as Array<[string, unknown]>,
      select: undefined as string | undefined,
      limit: undefined as number | undefined,
    }
    calls.push(call)
    const response = responses.shift() ?? { data: null, error: null }
    const query = {} as Builder
    query.select = (fields) => {
      call.select = fields
      return query
    }
    query.eq = (field, value) => {
      call.filters.push([field, value])
      return query
    }
    query.order = () => query
    query.limit = (value) => {
      call.limit = value
      return query
    }
    query.maybeSingle = async () => response
    const promise = Promise.resolve(response)
    query.then = promise.then.bind(promise)
    return query
  })
  const rpc = vi.fn(
    async () => responses.shift() ?? { data: null, error: null },
  )
  return {
    client: { from, rpc } as unknown as SupabaseClient,
    calls,
    from,
    rpc,
  }
}

describe('bounded Home data reads', () => {
  it('loads at most three saved metadata previews for the active owner, without bodies or private fields', async () => {
    const fixture = {
      id: 'synthetic-entry',
      title: 'Synthetic title',
      entry_date: '2026-12-26',
      updated_at: '2026-12-26T12:00:00.000Z',
      cover: null,
      icon: null,
      cover_preset: null,
    }
    const { client, calls } = homeClient([{ data: [fixture], error: null }])
    await expect(
      readRecentHomeEntries(client, 'synthetic-owner'),
    ).resolves.toEqual([fixture])
    expect(calls).toHaveLength(1)
    expect(calls[0].table).toBe('journal_entries')
    expect(calls[0].select).toBe(
      'id,title,entry_date,updated_at,cover:writing_document->page,icon:writing_document->>icon,cover_preset',
    )
    expect(calls[0].filters).toContainEqual(['user_id', 'synthetic-owner'])
    expect(calls[0].filters).toContainEqual(['status', 'saved'])
    expect(calls[0].limit).toBe(3)
    expect(calls[0].select).not.toMatch(/body|mood|tags|category/)
  })

  it('uses the bounded owner-scoped database RPC for memory metadata only', async () => {
    const candidates = [
      {
        id: 'memory',
        title: 'Synthetic memory',
        entry_date: '2025-12-27',
        cover: null,
      },
    ]
    const { client, rpc } = homeClient([{ data: candidates, error: null }])
    await expect(
      readHomeMemoryCandidates(client, '2026-12-27', 'per-visit-seed'),
    ).resolves.toEqual([{ ...candidates[0], icon: null }])
    expect(rpc).toHaveBeenCalledWith('dd_home_memory_candidates', {
      p_today: '2026-12-27',
      p_seed: 'per-visit-seed',
      p_limit: 80,
    })
  })

  it('loads only the latest three of the owner’s published stories', async () => {
    const story = {
      id: 'synthetic-story',
      title: 'Public story',
      published_at: '2026-12-25T12:00:00.000Z',
      cover: null,
      cover_preset: null,
    }
    const { client, calls } = homeClient([{ data: [story], error: null }])
    await expect(
      readHomePublishedStories(client, 'synthetic-owner'),
    ).resolves.toEqual([
      {
        id: story.id,
        title: story.title,
        entry_date: '2026-12-25',
        updated_at: story.published_at,
        published_at: story.published_at,
        cover: null,
        cover_preset: null,
      },
    ])
    expect(calls[0].table).toBe('public_stories')
    expect(calls[0].select).toBe(
      'id,title,published_at,cover:writing_document->page,cover_preset',
    )
    expect(calls[0].filters).toContainEqual(['user_id', 'synthetic-owner'])
    expect(calls[0].limit).toBe(3)
    expect(calls[0].select).not.toMatch(/body|voice|music/)
  })
})
