import { webcrypto } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { newDraft, draftFingerprint } from './journalApi'
import {
  copyDeviceJournalToAccount,
  confirmDeclinedDeviceJournalSignup,
  deviceJournalMigrationChoiceClosed,
  rememberDeviceJournalSignup,
} from './deviceJournalMigration'
import {
  getDeviceDraft,
  getDeviceDraftStorageSnapshot,
  saveDeviceDraft,
} from './localDrafts'
import type { DeviceDraft } from './localDrafts'
import type { Draft, JournalEntry } from './journalApi'

const harness = vi.hoisted(() => ({
  rows: new Map<string, JournalEntry>(),
  migrationItems: [] as Record<string, unknown>[],
  eligibleAccount: '' as string,
  journalId: '' as string,
  expectedCount: 0,
  state: 'none' as 'none' | 'eligible' | 'copying' | 'complete' | 'declined',
  pinned: new Set<string>(),
  failNextVerification: false,
  publicWrites: 0,
  afterCloudInsert: null as null | (() => Promise<void>),
}))

vi.mock('./journalApi', async (loadOriginal) => {
  const original = await loadOriginal<typeof import('./journalApi')>()
  return {
    ...original,
    saveEntry: vi.fn(
      async (
        _client: SupabaseClient,
        userId: string,
        id: string,
        draft: Draft,
        _version: number | null,
        options: { preserveEmptyTitle?: boolean } = {},
      ) => {
        const existing = harness.rows.get(id)
        const title =
          options.preserveEmptyTitle && !draft.title.trim()
            ? draft.title
            : original.entryTitle(draft.title, draft.entry_date)
        const saved = { ...draft, title, status: 'saved' as const }
        if (existing) {
          const existingDraft: Draft = {
            title: existing.title,
            body: existing.body,
            mood: existing.mood,
            tags: existing.tags,
            category: existing.category,
            entry_date: existing.entry_date,
            status: existing.status,
            voice_notes: existing.voice_notes,
            music: existing.music,
            writing_document: existing.writing_document,
            page_icon: existing.page_icon,
            cover_preset: existing.cover_preset,
          }
          if (draftFingerprint(existingDraft) !== draftFingerprint(saved))
            throw new Error('synthetic ID conflict')
          return existing
        }
        const row = {
          ...saved,
          id,
          user_id: userId,
          version: 1,
          created_at: '2026-12-22T10:00:00.000Z',
          updated_at: '2026-12-22T10:00:00.000Z',
        }
        harness.rows.set(id, row)
        const afterInsert = harness.afterCloudInsert
        harness.afterCloudInsert = null
        if (afterInsert) await afterInsert()
        return row
      },
    ),
    loadEntry: vi.fn(
      async (_client: SupabaseClient, _userId: string, id: string) => {
        const row = harness.rows.get(id)
        if (!row) throw new Error('synthetic row missing')
        return row
      },
    ),
  }
})

function uuid(index: number) {
  return `42000000-0000-4000-8000-${String(index).padStart(12, '0')}`
}

function localEntry(index: number): DeviceDraft {
  return {
    ...newDraft(),
    id: uuid(index),
    updated_at: `2026-12-${String((index % 20) + 1).padStart(2, '0')}T12:00:00.000Z`,
    title: index === 1 ? '' : `Private title ${index}`,
    body: `Private body ${index}`,
    mood: index % 3 === 0 ? null : index % 2 ? 'Calm' : 'Reflective',
    tags:
      index === 8
        ? Array.from({ length: 11 }, (_, tagIndex) => `tag-${tagIndex}`)
        : [`tag-${index}`, 'kept'],
    category: index % 2 ? 'Personal' : 'Study',
    entry_date: `2026-12-${String((index % 20) + 1).padStart(2, '0')}`,
    page_icon: '🌙',
    cover_preset: 'forest',
    music: {
      provider: 'spotify',
      kind: 'track',
      id: '0123456789012345678901',
      share: false,
      excerpt: { start: 10, end: 30 },
    },
    writing_document: {
      version: 1,
      icon: '🌙',
      page: { cover: 'met-oxbow', position: 42 },
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: `Formatted ${index}`,
                marks: [{ type: 'bold' }],
              },
            ],
          },
        ],
      },
    },
    ...(index <= 7 ? { pinnedAt: `2026-12-0${index}T12:00:00.000Z` } : {}),
  }
}

function fakeClient(userId: string) {
  const rpc = async (name: string, args: Record<string, unknown>) => {
    if (name === 'claim_device_journal_migration') {
      if (
        userId !== harness.eligibleAccount ||
        args.p_device_journal_id !== harness.journalId
      )
        return { data: null, error: { code: '42501' } }
      if (harness.state === 'eligible') {
        harness.state = 'copying'
        harness.expectedCount = Number(args.p_expected_count)
      }
      return {
        data: { state: harness.state, expected_count: harness.expectedCount },
        error: null,
      }
    }
    if (name === 'device_journal_migration_status') {
      if (
        args.p_device_journal_id !== harness.journalId ||
        userId !== harness.eligibleAccount
      )
        return { data: null, error: { code: '42501' } }
      return {
        data: {
          state: harness.state,
          account_id: harness.eligibleAccount,
          expected_count:
            harness.state === 'eligible' || harness.state === 'declined'
              ? null
              : harness.expectedCount,
          items: harness.migrationItems,
        },
        error: null,
      }
    }
    if (name === 'reserve_device_journal_migration_items') {
      if (userId !== harness.eligibleAccount || harness.state !== 'copying')
        return { data: null, error: { code: '42501' } }
      const next = args.p_items as Record<string, unknown>[]
      if (!harness.migrationItems.length)
        harness.migrationItems = structuredClone(next).map((item) => ({
          ...item,
          verified: false,
        }))
      else if (JSON.stringify(harness.migrationItems) !== JSON.stringify(next))
        return { data: null, error: { code: '23505' } }
      return { data: null, error: null }
    }
    if (name === 'set_journal_pin') {
      if (args.pinned) harness.pinned.add(String(args.target))
      else harness.pinned.delete(String(args.target))
      return { data: null, error: null }
    }
    if (name === 'verify_device_journal_migration_item') {
      if (harness.failNextVerification) {
        harness.failNextVerification = false
        return { data: null, error: { code: '08006' } }
      }
      const item = harness.migrationItems.find(
        (candidate) => candidate.source_entry_id === args.p_source_entry_id,
      )
      if (!item || userId !== harness.eligibleAccount)
        return { data: null, error: { code: '42501' } }
      const target = harness.rows.get(String(item.target_entry_id))
      if (!target || target.user_id !== userId)
        return { data: null, error: { code: '55000' } }
      if (Boolean(item.pinned) !== harness.pinned.has(target.id))
        return { data: null, error: { code: '55000' } }
      item.verified = true
      return { data: null, error: null }
    }
    if (name === 'finish_device_journal_migration') {
      const verified = harness.migrationItems.filter(
        (item) => item.verified,
      ).length
      if (
        userId !== harness.eligibleAccount ||
        verified !== harness.expectedCount
      )
        return { data: null, error: { code: '55000' } }
      harness.state = 'complete'
      return {
        data: { state: 'complete', copied: harness.expectedCount },
        error: null,
      }
    }
    harness.publicWrites++
    return { data: null, error: { code: '42883' } }
  }
  const from = (table: string) => ({
    select: () => ({
      eq: async () => ({
        error: null,
        data:
          table === 'private_journal_pins'
            ? [...harness.pinned]
                .filter((id) => harness.rows.get(id)?.user_id === userId)
                .map((entry_id) => ({ entry_id }))
            : [],
      }),
    }),
  })
  return { rpc, from } as unknown as SupabaseClient
}

async function prepareJournal(entries: DeviceDraft[], copyRequested = true) {
  localStorage.setItem('deardaily.device-drafts.v1', JSON.stringify(entries))
  const { ensureDeviceJournalIdentity } = await import('./localDrafts')
  const identity = await ensureDeviceJournalIdentity()
  if (!identity.ok) throw Error('Synthetic local journal did not initialize')
  harness.journalId = identity.id
  const choice = await rememberDeviceJournalSignup(identity.id, copyRequested)
  if (!choice.ok) return { identity, choice }
  harness.state = copyRequested ? 'eligible' : 'declined'
  return { identity, choice }
}

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto)
  harness.rows.clear()
  harness.migrationItems = []
  harness.eligibleAccount = 'account-a'
  harness.journalId = ''
  harness.expectedCount = 0
  harness.state = 'none'
  harness.pinned.clear()
  harness.failNextVerification = false
  harness.publicWrites = 0
  harness.afterCloudInsert = null
  localStorage.clear()
  const queues = new Map<string, Promise<unknown>>()
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: (name: string, _options: unknown, callback: () => unknown) => {
        const pending = (queues.get(name) ?? Promise.resolve()).then(callback)
        queues.set(
          name,
          pending.then(
            () => undefined,
            () => undefined,
          ),
        )
        return pending
      },
    },
  })
})

describe('private-first local journal copy', () => {
  it('completes the 37-entry lifecycle without coupling local and cloud copies', async () => {
    const originals = Array.from({ length: 37 }, (_, index) =>
      localEntry(index + 1),
    )
    localStorage.setItem(
      'deardaily.device-drafts.v1',
      JSON.stringify(originals),
    )
    const accountA = fakeClient('account-a')

    const { ensureDeviceJournalIdentity } = await import('./localDrafts')
    const identity = await ensureDeviceJournalIdentity()
    expect(identity.ok).toBe(true)
    if (!identity.ok) return
    harness.journalId = identity.id
    harness.journalId = identity.id
    const approval = await rememberDeviceJournalSignup(identity.id, true)
    expect(approval.ok).toBe(true)
    harness.state = 'eligible'

    const copied = await copyDeviceJournalToAccount(
      accountA,
      'account-a',
      identity.id,
    )
    expect(copied.ok, copied.ok ? '' : copied.message).toBe(true)
    expect(copied).toMatchObject({ ok: true, copied: 37, additionalLocal: 0 })
    expect(harness.rows.size).toBe(37)
    expect(harness.publicWrites).toBe(0)
    expect(getDeviceDraftStorageSnapshot().drafts).toHaveLength(37)

    for (const source of originals) {
      const target = [...harness.rows.values()].find(
        (row) => row.title === source.title && row.body === source.body,
      )
      expect(target).toBeDefined()
      expect(target).toMatchObject({
        title: source.title,
        body: source.body,
        mood: source.mood,
        tags: source.tags,
        category: source.category,
        entry_date: source.entry_date,
        music: source.music,
        writing_document: source.writing_document,
        page_icon: source.page_icon,
        cover_preset: source.cover_preset,
        status: 'saved',
      })
      expect(target).not.toHaveProperty('device_journal_id')
      expect(target).not.toHaveProperty('device_journal_key')
    }
    expect([...harness.pinned]).toHaveLength(7)

    const firstItem = harness.migrationItems[0]
    const firstOriginalCloud = harness.rows.get(
      String(firstItem.target_entry_id),
    )!
    const firstOriginalLocal = String(firstItem.source_entry_id)
    await saveDeviceDraft(
      { ...getDeviceDraft(firstOriginalLocal)!, body: 'Local edit after copy' },
      firstOriginalLocal,
    )
    expect(harness.rows.get(firstOriginalCloud.id)?.body).not.toBe(
      'Local edit after copy',
    )
    expect(getDeviceDraft(firstOriginalLocal)?.body).toBe(
      'Local edit after copy',
    )

    for (let index = 0; index < 10; index++) {
      const id = uuid(100 + index)
      harness.rows.set(id, {
        ...newDraft(),
        id,
        user_id: 'account-a',
        title: `New cloud entry ${index}`,
        version: 1,
        created_at: '2026-12-22T11:00:00.000Z',
        updated_at: '2026-12-22T11:00:00.000Z',
      })
    }
    harness.rows.delete([...harness.rows.values()][0].id)
    harness.rows.delete([...harness.rows.values()][1].id)
    expect(
      [...harness.rows.values()].filter((row) => row.user_id === 'account-a'),
    ).toHaveLength(45)
    expect(getDeviceDraftStorageSnapshot().drafts).toHaveLength(37)

    for (let index = 0; index < 3; index++)
      expect(
        await saveDeviceDraft(
          { ...newDraft(), title: `New local ${index}` },
          uuid(200 + index),
        ),
      ).toBe(true)
    expect(getDeviceDraftStorageSnapshot().drafts).toHaveLength(40)

    const secondLogin = await copyDeviceJournalToAccount(
      accountA,
      'account-a',
      identity.id,
    )
    expect(secondLogin).toMatchObject({
      ok: true,
      copied: 37,
      additionalLocal: 3,
    })
    expect(
      [...harness.rows.values()].filter((row) => row.user_id === 'account-a'),
    ).toHaveLength(45)

    const accountB = await copyDeviceJournalToAccount(
      fakeClient('account-b'),
      'account-b',
      identity.id,
    )
    expect(accountB.ok).toBe(false)
    expect(
      [...harness.rows.values()].filter((row) => row.user_id === 'account-b'),
    ).toHaveLength(0)
    expect(getDeviceDraftStorageSnapshot().drafts).toHaveLength(40)
    expect(harness.publicWrites).toBe(0)
  })

  it('resumes an interrupted upload idempotently for the reserved account only', async () => {
    const originals = [localEntry(1), localEntry(2)]
    localStorage.setItem(
      'deardaily.device-drafts.v1',
      JSON.stringify(originals),
    )
    const { ensureDeviceJournalIdentity } = await import('./localDrafts')
    const identity = await ensureDeviceJournalIdentity()
    expect(identity.ok).toBe(true)
    if (!identity.ok) return
    harness.journalId = identity.id
    harness.journalId = identity.id
    const approval = await rememberDeviceJournalSignup(identity.id, true)
    expect(approval.ok).toBe(true)
    harness.state = 'eligible'
    harness.failNextVerification = true

    const firstAttempt = await copyDeviceJournalToAccount(
      fakeClient('account-a'),
      'account-a',
      identity.id,
    )
    expect(firstAttempt.ok).toBe(false)
    expect(harness.rows.size).toBe(1)
    expect(getDeviceDraftStorageSnapshot().drafts).toHaveLength(2)

    const retry = await copyDeviceJournalToAccount(
      fakeClient('account-a'),
      'account-a',
      identity.id,
    )
    expect(retry).toMatchObject({ ok: true, copied: 2 })
    expect(harness.rows.size).toBe(2)
    expect(getDeviceDraftStorageSnapshot().drafts).toHaveLength(2)
  })

  it('resumes the approved snapshot after a local edit during an interrupted copy', async () => {
    const originals = [localEntry(1), localEntry(2)]
    localStorage.setItem(
      'deardaily.device-drafts.v1',
      JSON.stringify(originals),
    )
    const { ensureDeviceJournalIdentity } = await import('./localDrafts')
    const identity = await ensureDeviceJournalIdentity()
    expect(identity.ok).toBe(true)
    if (!identity.ok) return
    harness.journalId = identity.id
    harness.journalId = identity.id
    const approval = await rememberDeviceJournalSignup(identity.id, true)
    expect(approval.ok).toBe(true)
    harness.state = 'eligible'
    harness.failNextVerification = true

    const firstAttempt = await copyDeviceJournalToAccount(
      fakeClient('account-a'),
      'account-a',
      identity.id,
    )
    expect(firstAttempt.ok).toBe(false)
    const secondOriginal = originals[1]
    await saveDeviceDraft(
      {
        ...getDeviceDraft(secondOriginal.id)!,
        body: 'Edited while copy was paused',
      },
      secondOriginal.id,
    )

    const resumed = await copyDeviceJournalToAccount(
      fakeClient('account-a'),
      'account-a',
      identity.id,
    )
    expect(resumed).toMatchObject({
      ok: true,
      copied: 2,
      localEditsAfterSnapshot: 1,
    })
    const copiedSecond = harness.rows.get(
      String(
        harness.migrationItems.find(
          (item) => item.source_entry_id === secondOriginal.id,
        )?.target_entry_id,
      ),
    )
    expect(copiedSecond?.body).toBe(secondOriginal.body)
    expect(getDeviceDraft(secondOriginal.id)?.body).toBe(
      'Edited while copy was paused',
    )
  })

  it('keeps a concurrent tab edit local and reports it while the copy is running', async () => {
    const originals = [localEntry(1), localEntry(2)]
    const { identity, choice } = await prepareJournal(originals)
    expect(choice.ok).toBe(true)
    harness.afterCloudInsert = async () => {
      const edited = originals[1]
      await saveDeviceDraft(
        { ...getDeviceDraft(edited.id)!, body: 'Edited in the second tab' },
        edited.id,
      )
    }

    const result = await copyDeviceJournalToAccount(
      fakeClient('account-a'),
      'account-a',
      identity.id,
    )

    expect(result).toMatchObject({
      ok: true,
      copied: 2,
      localEditsAfterSnapshot: 1,
    })
    expect(getDeviceDraft(originals[1].id)?.body).toBe('Edited in the second tab')
    const reserved = harness.migrationItems.find(
      (item) => item.source_entry_id === originals[1].id,
    )
    expect(harness.rows.get(String(reserved?.target_entry_id))?.body).toBe(
      originals[1].body,
    )
  })

  it('stops before upload when an entry contains an unsupported attachment', async () => {
    const unsupported = {
      ...localEntry(1),
      writing_document: {
        version: 1 as const,
        content: { type: 'doc' as const },
        page: { cover: 'upload' as const, position: 50, assetId: uuid(999) },
      },
    }
    localStorage.setItem(
      'deardaily.device-drafts.v1',
      JSON.stringify([unsupported]),
    )
    const { ensureDeviceJournalIdentity } = await import('./localDrafts')
    const identity = await ensureDeviceJournalIdentity()
    expect(identity.ok).toBe(true)
    if (!identity.ok) return
    harness.journalId = identity.id

    const result = await copyDeviceJournalToAccount(
      fakeClient('account-a'),
      'account-a',
      identity.id,
    )
    expect(result.ok).toBe(false)
    expect(harness.rows.size).toBe(0)
    expect(getDeviceDraftStorageSnapshot().drafts).toHaveLength(1)
  })

  it.each([
    [{ page_icon: '🫠' }, 'page icon'],
    [{ cover_preset: 'unknown-cover' }, 'cover style'],
  ])('rejects an unsupported standalone appearance value before reserving a copy', async (appearance, message) => {
    localStorage.setItem(
      'deardaily.device-drafts.v1',
      JSON.stringify([{ ...localEntry(1), ...appearance }]),
    )
    const { ensureDeviceJournalIdentity } = await import('./localDrafts')
    const identity = await ensureDeviceJournalIdentity()
    expect(identity.ok).toBe(true)
    if (!identity.ok) return
    harness.journalId = identity.id

    const approval = await rememberDeviceJournalSignup(identity.id, true)
    expect(approval).toMatchObject({ ok: false, message: expect.stringContaining(message) })
    expect(harness.state).toBe('none')
    expect(harness.rows.size).toBe(0)
    expect(getDeviceDraftStorageSnapshot().drafts).toHaveLength(1)
  })

  it('also rejects public media IDs and rich voice blocks before reserving a copy', async () => {
    const linked = {
      ...localEntry(1),
      writing_document: {
        version: 1 as const,
        content: {
          type: 'doc' as const,
          content: [
            {
              type: 'journalImage' as const,
              attrs: {
                publicId: uuid(998),
                alt: 'Synthetic fixture',
                width: 'medium' as const,
                align: 'center' as const,
              },
            },
            {
              type: 'journalVoice' as const,
              attrs: { noteId: uuid(997) },
            },
          ],
        },
      },
    }
    localStorage.setItem('deardaily.device-drafts.v1', JSON.stringify([linked]))
    const { ensureDeviceJournalIdentity } = await import('./localDrafts')
    const identity = await ensureDeviceJournalIdentity()
    expect(identity.ok).toBe(true)
    if (!identity.ok) return
    harness.journalId = identity.id

    const result = await copyDeviceJournalToAccount(
      fakeClient('account-a'),
      'account-a',
      identity.id,
    )
    expect(result.ok).toBe(false)
    expect(harness.state).toBe('none')
    expect(harness.rows.size).toBe(0)
    expect(getDeviceDraftStorageSnapshot().drafts).toHaveLength(1)
  })

  it('permanently records a keep-local choice for the first verified account', async () => {
    const { identity, choice } = await prepareJournal([localEntry(1)], false)
    expect(choice).toMatchObject({ ok: true, count: 0 })
    expect(await rememberDeviceJournalSignup(identity.id, false, 1)).toMatchObject({
      ok: true,
      count: 1,
    })
    expect(await rememberDeviceJournalSignup(identity.id, true, 1)).toMatchObject({
      ok: false,
    })
    expect(harness.state).toBe('declined')
    expect(
      await confirmDeclinedDeviceJournalSignup(
        fakeClient('account-a'),
        'account-a',
        identity.id,
      ),
    ).toBe(true)
    expect(deviceJournalMigrationChoiceClosed()).toBe(true)

    const laterAccount = await copyDeviceJournalToAccount(
      fakeClient('account-a'),
      'account-a',
      identity.id,
    )
    expect(laterAccount.ok).toBe(false)
    expect(harness.rows.size).toBe(0)
    expect(getDeviceDraftStorageSnapshot().drafts).toHaveLength(1)
  })

  it('requires the signup choice count to match the current locked snapshot', async () => {
    const original = localEntry(1)
    localStorage.setItem('deardaily.device-drafts.v1', JSON.stringify([original]))
    const { ensureDeviceJournalIdentity } = await import('./localDrafts')
    const identity = await ensureDeviceJournalIdentity()
    expect(identity.ok).toBe(true)
    if (!identity.ok) return

    await saveDeviceDraft({ ...newDraft(), title: 'Added in another tab' }, uuid(2))
    const choice = await rememberDeviceJournalSignup(identity.id, true, 1)

    expect(choice.ok).toBe(false)
    expect(harness.state).toBe('none')
    expect(getDeviceDraftStorageSnapshot().drafts).toHaveLength(2)
  })

  it('preserves every local pin within the private 1000-pin limit', async () => {
    const originals = Array.from({ length: 7 }, (_, index) => ({
      ...localEntry(index + 1),
      pinnedAt: `2026-12-${String(index + 1).padStart(2, '0')}T12:00:00.000Z`,
    }))
    localStorage.setItem(
      'deardaily.device-drafts.v1',
      JSON.stringify(originals),
    )
    const { ensureDeviceJournalIdentity } = await import('./localDrafts')
    const identity = await ensureDeviceJournalIdentity()
    expect(identity.ok).toBe(true)
    if (!identity.ok) return
    harness.journalId = identity.id
    harness.journalId = identity.id
    const approval = await rememberDeviceJournalSignup(identity.id, true)
    expect(approval.ok).toBe(true)
    harness.state = 'eligible'

    const result = await copyDeviceJournalToAccount(
      fakeClient('account-a'),
      'account-a',
      identity.id,
    )
    expect(result).toMatchObject({ ok: true, copied: 7 })
    expect(harness.rows.size).toBe(7)
    expect(harness.pinned.size).toBe(7)
    expect(getDeviceDraftStorageSnapshot().drafts).toHaveLength(7)
    for (const entry of originals)
      expect(getDeviceDraft(entry.id)?.pinnedAt).toBe(entry.pinnedAt)
  })
})
