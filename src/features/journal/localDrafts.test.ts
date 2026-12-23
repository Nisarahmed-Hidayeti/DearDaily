import { beforeEach, describe, expect, it, vi } from 'vitest'
import { newDraft } from './journalApi'
import {
  deleteDeviceDraft,
  ensureDeviceJournalIdentity,
  readDeviceJournalIdentity,
  saveDeviceDraft,
  saveDeviceDraftIfUnchanged,
  setDeviceDraftPin,
  getDeviceDraft,
  getDeviceDraftStorageSnapshot,
} from './localDrafts'

const storageKey = 'deardaily.device-drafts.v1'

beforeEach(() => {
  localStorage.clear()
  let queue = Promise.resolve()
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: (_name: string, _options: unknown, callback: () => unknown) => {
        const pending = queue.then(callback)
        queue = pending.then(
          () => undefined,
          () => undefined,
        )
        return pending
      },
    },
  })
})

describe('independent local journal identity', () => {
  const id = '22000000-0000-4000-8000-000000000001'
  it('creates one durable identity without deleting or rewriting journal content', async () => {
    expect(
      await saveDeviceDraft({ ...newDraft(), body: 'Disposable writing' }, id),
    ).toBe(true)
    const before = getDeviceDraft(id)!
    const identity = await ensureDeviceJournalIdentity()
    expect(identity.ok).toBe(true)
    if (!identity.ok) return
    expect(identity.drafts).toHaveLength(1)
    expect(identity.drafts[0]).toMatchObject({
      id,
      title: before.title,
      body: before.body,
      mood: before.mood,
      tags: before.tags,
      entry_date: before.entry_date,
      device_journal_id: identity.id,
    })
    expect(identity.drafts[0].device_journal_key).toMatch(/^[\da-f]{64}$/)
    expect(readDeviceJournalIdentity()).toBe(identity.id)
    expect(getDeviceDraft(id)?.body).toBe('Disposable writing')
  })

  it('cannot claim a transfer is available when storage is full', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Test storage limit', 'QuotaExceededError')
    })
    expect(await saveDeviceDraft(newDraft(), id)).toBe(false)
    expect((await ensureDeviceJournalIdentity()).ok).toBe(false)
  })

  it('keeps a device pin when the entry is edited and can clear it', async () => {
    expect(
      await saveDeviceDraft({ ...newDraft(), body: 'Private words' }, id),
    ).toBe(true)
    expect(await setDeviceDraftPin(id, true)).toBe(true)
    expect(getDeviceDraft(id)?.pinnedAt).toBeTruthy()
    expect(
      await saveDeviceDraft({ ...newDraft(), body: 'Edited words' }, id),
    ).toBe(true)
    expect(getDeviceDraft(id)?.pinnedAt).toBeTruthy()
    expect(await setDeviceDraftPin(id, false)).toBe(true)
    expect(getDeviceDraft(id)?.pinnedAt).toBeNull()
    await deleteDeviceDraft(id)
  })

  it.each([
    ['malformed JSON', '{"unfinished":'],
    ['unknown future root', '{"version":2,"drafts":[]}'],
    [
      'partially invalid collection',
      JSON.stringify([
        {
          ...newDraft(),
          id,
          updated_at: '2026-12-18T00:00:00.000Z',
        },
        { id: 'incomplete', body: 'Keep this record too' },
      ]),
    ],
  ])(
    'preserves %s bytes when a mutation cannot safely read the collection',
    async (_label, bytes) => {
      localStorage.setItem(storageKey, bytes)

      expect(
        await saveDeviceDraft({ ...newDraft(), body: 'New words' }, id),
      ).toBe(false)
      expect(localStorage.getItem(storageKey)).toBe(bytes)

      expect(await setDeviceDraftPin(id, true)).toBe(false)
      expect(localStorage.getItem(storageKey)).toBe(bytes)

      expect(await deleteDeviceDraft(id)).toBe(false)
      expect(localStorage.getItem(storageKey)).toBe(bytes)
    },
  )

  it('does not rewrite a valid collection when deleting an unknown ID', async () => {
    const bytes = JSON.stringify([
      {
        ...newDraft(),
        id,
        updated_at: '2026-12-18T00:00:00.000Z',
      },
    ])
    localStorage.setItem(storageKey, bytes)

    expect(
      await deleteDeviceDraft('22000000-0000-4000-8000-000000000002'),
    ).toBe(false)
    expect(localStorage.getItem(storageKey)).toBe(bytes)
  })

  it('preserves unknown fields when saving or pinning a valid record', async () => {
    localStorage.setItem(
      storageKey,
      JSON.stringify([
        {
          ...newDraft(),
          id,
          updated_at: '2026-12-18T00:00:00.000Z',
          futureField: { keep: true },
        },
      ]),
    )

    expect(
      await saveDeviceDraft({ ...newDraft(), body: 'Updated words' }, id),
    ).toBe(true)
    expect(
      JSON.parse(localStorage.getItem(storageKey)!)[0].futureField,
    ).toEqual({ keep: true })
    expect(await setDeviceDraftPin(id, true)).toBe(true)
    expect(
      JSON.parse(localStorage.getItem(storageKey)!)[0].futureField,
    ).toEqual({ keep: true })
  })

  it('does not write when reading local storage is unavailable', async () => {
    const getItem = vi
      .spyOn(Storage.prototype, 'getItem')
      .mockImplementation(() => {
        throw new DOMException('Blocked storage', 'SecurityError')
      })
    const setItem = vi.spyOn(Storage.prototype, 'setItem')

    try {
      expect(
        await saveDeviceDraft({ ...newDraft(), body: 'Keep me' }, id),
      ).toBe(false)
      expect(setItem).not.toHaveBeenCalled()
      expect(getDeviceDraftStorageSnapshot().status).toBe('unavailable')
    } finally {
      getItem.mockRestore()
      setItem.mockRestore()
    }
  })

  it('distinguishes missing, valid, partially invalid, unknown, and corrupt storage', () => {
    expect(getDeviceDraftStorageSnapshot().status).toBe('missing')

    localStorage.setItem(storageKey, '[]')
    expect(getDeviceDraftStorageSnapshot().status).toBe('valid')

    localStorage.setItem(storageKey, '[{"id":"incomplete"}]')
    expect(getDeviceDraftStorageSnapshot().status).toBe('partially-invalid')

    localStorage.setItem(storageKey, '{"version":2,"drafts":[]}')
    expect(getDeviceDraftStorageSnapshot().status).toBe('unknown-version')

    localStorage.setItem(storageKey, '{"drafts":[]}')
    expect(getDeviceDraftStorageSnapshot().status).toBe('unknown-shape')

    localStorage.setItem(storageKey, '{"unfinished":')
    expect(getDeviceDraftStorageSnapshot().status).toBe('corrupt')
  })

  it('preserves the entire collection when a nested rich document is invalid', async () => {
    const secondId = '22000000-0000-4000-8000-000000000004'
    const bytes = JSON.stringify([
      {
        ...newDraft(),
        id,
        updated_at: '2026-12-18T00:00:00.000Z',
        writing_document: {
          version: 1,
          content: { type: 'doc', content: [{ type: 'unsupported-block' }] },
        },
      },
      {
        ...newDraft(),
        id: secondId,
        updated_at: '2026-12-18T00:00:00.000Z',
        body: 'Keep this neighboring entry',
      },
    ])
    localStorage.setItem(storageKey, bytes)

    expect(getDeviceDraftStorageSnapshot().status).toBe('partially-invalid')
    expect(
      await saveDeviceDraft({ ...newDraft(), body: 'New text' }, secondId),
    ).toBe(false)
    expect(await setDeviceDraftPin(secondId, true)).toBe(false)
    expect(await deleteDeviceDraft(secondId)).toBe(false)
    expect(localStorage.getItem(storageKey)).toBe(bytes)
  })

  it('preserves an existing collection if a quota failure rejects a save', async () => {
    const bytes = JSON.stringify([
      {
        ...newDraft(),
        id,
        updated_at: '2026-12-18T00:00:00.000Z',
      },
    ])
    localStorage.setItem(storageKey, bytes)
    const setItem = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new DOMException('Test storage limit', 'QuotaExceededError')
      })
    try {
      expect(
        await saveDeviceDraft({ ...newDraft(), body: 'Retry safely' }, id),
      ).toBe(false)
    } finally {
      setItem.mockRestore()
    }
    expect(localStorage.getItem(storageKey)).toBe(bytes)
  })

  it('keeps independent edits and rejects a stale same-entry save or deleted entry resurrection', async () => {
    const secondId = '22000000-0000-4000-8000-000000000003'
    expect(
      await saveDeviceDraft({ ...newDraft(), body: 'Entry one' }, id),
    ).toBe(true)
    expect(
      await saveDeviceDraft({ ...newDraft(), body: 'Entry two' }, secondId),
    ).toBe(true)

    const firstTab = getDeviceDraft(id)!
    const staleTab = getDeviceDraft(id)!
    const otherEntryTab = getDeviceDraft(secondId)!
    expect(
      (
        await saveDeviceDraftIfUnchanged(
          { ...otherEntryTab, body: 'Entry two updated' },
          secondId,
          otherEntryTab,
        )
      ).ok,
    ).toBe(true)
    expect(
      (
        await saveDeviceDraftIfUnchanged(
          { ...firstTab, body: 'First tab update' },
          id,
          firstTab,
        )
      ).ok,
    ).toBe(true)
    const afterFirstSave = getDeviceDraft(id)!
    const staleResult = await saveDeviceDraftIfUnchanged(
      { ...staleTab, body: 'Stale tab update' },
      id,
      staleTab,
    )
    expect(staleResult).toMatchObject({ ok: false, reason: 'conflict' })
    expect(getDeviceDraft(id)?.body).toBe('First tab update')
    expect(getDeviceDraft(secondId)?.body).toBe('Entry two updated')

    expect(await deleteDeviceDraft(id)).toBe(true)
    const deletedResult = await saveDeviceDraftIfUnchanged(
      { ...afterFirstSave, body: 'Stale resurrection' },
      id,
      afterFirstSave,
    )
    expect(deletedResult).toMatchObject({ ok: false, reason: 'conflict' })
    expect(getDeviceDraft(id)).toBeUndefined()
  })

  it('serializes interleaved collection writers without dropping a different entry', async () => {
    const secondId = '22000000-0000-4000-8000-000000000004'
    const setItem = Storage.prototype.setItem
    let injected = false
    let secondSave: Promise<boolean> | undefined
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === storageKey && !injected) {
        injected = true
        secondSave = saveDeviceDraft(
          { ...newDraft(), body: 'Second tab entry' },
          secondId,
        )
      }
      return setItem.call(this, key, value)
    })

    expect(
      await saveDeviceDraft({ ...newDraft(), body: 'First tab entry' }, id),
    ).toBe(true)
    expect(secondSave).toBeDefined()
    expect(await secondSave).toBe(true)
    expect(listDeviceIds()).toEqual([id, secondId])
  })

  it('fails closed without cross-tab locking support', async () => {
    Reflect.deleteProperty(navigator, 'locks')
    expect(await saveDeviceDraft(newDraft(), id)).toBe(false)
    expect(localStorage.getItem(storageKey)).toBeNull()
  })
})

function listDeviceIds() {
  return JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    .map((draft: { id: string }) => draft.id)
    .sort()
}
