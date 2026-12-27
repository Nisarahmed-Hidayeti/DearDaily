import { webcrypto } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { newDraft } from './journalApi'
import {
  guestSignupSnapshot,
  getPendingGuestSignup,
  resumeGuestJournalCopy,
  savePendingGuestSignup,
} from './guestJournalCopy'
import {
  getDeviceDraft,
  getDeviceDraftStorageSnapshot,
  saveDeviceDraft,
} from './localDrafts'

const pendingKey = 'deardaily.guest-journal-copy.pending.v1'
const journalKey = 'deardaily.device-drafts.v1'

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('crypto', webcrypto)
  let queue = Promise.resolve()
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: (_name: string, _options: unknown, callback: () => unknown) => {
        const next = queue.then(callback)
        queue = next.then(
          () => undefined,
          () => undefined,
        )
        return next
      },
    },
  })
})

function uuid(index: number) {
  return `b7000000-0000-4000-8000-${String(index).padStart(12, '0')}`
}

async function addEntry(index: number, draft = newDraft()) {
  const id = uuid(index)
  const value = {
    ...draft,
    title: index === 1 ? '' : `Local ${index}`,
    body: `Unicode 🌿 entry ${index} — 你好`,
    entry_date: '2026-12-20',
    updated_at: `2026-12-20T10:${String(index % 60).padStart(2, '0')}:00.000Z`,
  }
  expect(await saveDeviceDraft(value, id)).toBe(true)
  return getDeviceDraft(id)!
}

describe('first-account guest journal copy', () => {
  it('snapshots all 37 local entries without moving or rewriting them', async () => {
    for (let index = 1; index <= 37; index++) await addEntry(index)
    const before = localStorage.getItem(journalKey)

    const result = await guestSignupSnapshot()

    expect(result.kind).toBe('ready')
    if (result.kind !== 'ready') return
    expect(result.snapshot.count).toBe(37)
    expect(result.snapshot.manifest).toHaveLength(37)
    expect(new Set(result.snapshot.manifest.map((item) => item.source_entry_id)).size).toBe(37)
    expect(result.snapshot.manifest.every((item) => /^[0-9a-f]{64}$/.test(item.revision))).toBe(true)
    expect(localStorage.getItem(journalKey)).toBe(before)
    expect(getDeviceDraftStorageSnapshot().drafts).toHaveLength(37)
  })

  it('blocks copying an entry whose private photo cannot be transferred safely', async () => {
    await addEntry(1, {
      ...newDraft(),
      writing_document: {
        version: 1,
        content: { type: 'doc' },
        page: {
          cover: 'upload',
          position: 50,
          assetId: 'b7000000-0000-4000-8000-000000000099',
        },
      },
    })

    const result = await guestSignupSnapshot()

    expect(result.kind).toBe('blocked')
    expect(localStorage.getItem(journalKey)).toContain('000000000099')
  })

  it('binds signup intent to its target account and never lets Account B resume it', async () => {
    const draft = await addEntry(1)
    const snapshot = await guestSignupSnapshot()
    expect(snapshot.kind).toBe('ready')
    if (snapshot.kind !== 'ready') return
    savePendingGuestSignup(snapshot.snapshot, 'account-a', 'copy')

    const rpc = vi.fn()
    const client = { rpc } as unknown as SupabaseClient

    expect(getPendingGuestSignup('account-a')?.decision).toBe('copy')
    expect(getPendingGuestSignup('account-b')).toBeNull()
    expect(await resumeGuestJournalCopy(client, 'account-b')).toEqual({ kind: 'none' })
    expect(rpc).not.toHaveBeenCalled()
    expect(getDeviceDraftStorageSnapshot().drafts).toEqual([draft])
  })

  it('copies content to a new cloud identity, verifies it and retains the local original', async () => {
    const draft = await addEntry(1, {
      ...newDraft(),
      mood: null,
      tags: ['one', 'two', 'private tag'],
      category: 'Study',
      pinnedAt: '2026-12-20T09:00:00.000Z',
    } as ReturnType<typeof newDraft> & { pinnedAt: string })
    const snapshot = await guestSignupSnapshot()
    expect(snapshot.kind).toBe('ready')
    if (snapshot.kind !== 'ready') return
    savePendingGuestSignup(snapshot.snapshot, 'account-a', 'copy')
    const cloudId = uuid(900)
    const fields = {
      title: draft.title,
      body: draft.body,
      mood: draft.mood,
      tags: draft.tags,
      category: draft.category,
      entry_date: draft.entry_date,
      status: draft.status,
      writing_document: null,
      page_icon: null,
      cover_preset: null,
      music: null,
      voice_notes: [],
      updated_at: draft.updated_at,
    }
    const rpc = vi.fn(async (name: string) => {
      if (name === 'begin_guest_journal_copy')
        return {
          data: [
            {
              source_entry_id: draft.id,
              target_entry_id: cloudId,
              state: 'pending',
            },
          ],
          error: null,
        }
      if (name === 'copy_guest_journal_entry')
        return { data: 'written', error: null }
      if (name === 'confirm_guest_journal_entry_copy')
        return { data: true, error: null }
      if (name === 'finish_guest_journal_copy')
        return { data: true, error: null }
      throw new Error(`Unexpected RPC ${name}`)
    })
    const client = {
      rpc,
      from: (table: string) => {
        if (table === 'journal_entries') {
          const query = {
            select: () => query,
            eq: () => query,
            single: async () => ({
              data: {
                id: cloudId,
                user_id: 'account-a',
                created_at: '2026-12-21T08:00:00.000Z',
                ...fields,
              },
              error: null,
            }),
          }
          return query
        }
        if (table === 'private_journal_pins') {
          const query = {
            select: () => query,
            eq: () => query,
            maybeSingle: async () => ({
              data: { pinned_at: draft.pinnedAt },
              error: null,
            }),
          }
          return query
        }
        throw new Error(`Unexpected table ${table}`)
      },
    } as unknown as SupabaseClient

    expect(await resumeGuestJournalCopy(client, 'account-a')).toEqual({
      kind: 'copied',
      count: 1,
    })
    expect(rpc).toHaveBeenCalledWith(
      'copy_guest_journal_entry',
      expect.objectContaining({
        source_journal_id: snapshot.snapshot.sourceId,
        source_entry_id: draft.id,
        entry_payload: expect.stringContaining(draft.body),
      }),
    )
    expect(rpc).toHaveBeenCalledWith(
      'confirm_guest_journal_entry_copy',
      expect.objectContaining({ source_entry_id: draft.id }),
    )
    expect(getPendingGuestSignup('account-a')).toBeNull()
    expect(getDeviceDraftStorageSnapshot().drafts).toEqual([draft])
    expect(localStorage.getItem(pendingKey)).toBeNull()
  })

  it('does not upload when a source entry changes after signup consent', async () => {
    const draft = await addEntry(1)
    const snapshot = await guestSignupSnapshot()
    expect(snapshot.kind).toBe('ready')
    if (snapshot.kind !== 'ready') return
    savePendingGuestSignup(snapshot.snapshot, 'account-a', 'copy')
    await saveDeviceDraft({ ...draft, body: 'Edited after signup' }, draft.id)
    const rpc = vi.fn()

    expect(
      await resumeGuestJournalCopy(
        { rpc } as unknown as SupabaseClient,
        'account-a',
      ),
    ).toEqual({ kind: 'blocked', reason: 'changed' })
    expect(rpc).not.toHaveBeenCalled()
    expect(getDeviceDraftStorageSnapshot().drafts[0].body).toBe('Edited after signup')
  })

  it('does not silently omit a new guest entry written after signup consent', async () => {
    await addEntry(1)
    const snapshot = await guestSignupSnapshot()
    expect(snapshot.kind).toBe('ready')
    if (snapshot.kind !== 'ready') return
    savePendingGuestSignup(snapshot.snapshot, 'account-a', 'copy')
    await addEntry(2)
    const rpc = vi.fn()

    expect(
      await resumeGuestJournalCopy(
        { rpc } as unknown as SupabaseClient,
        'account-a',
      ),
    ).toEqual({ kind: 'blocked', reason: 'changed' })
    expect(rpc).not.toHaveBeenCalled()
    expect(getDeviceDraftStorageSnapshot().drafts).toHaveLength(2)
  })
})
