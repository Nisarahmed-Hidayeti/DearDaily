import { beforeEach, describe, expect, it, vi } from 'vitest'
import { newDraft } from './journalApi'
import {
  deleteDeviceDraft,
  deviceTransferId,
  saveDeviceDraft,
  saveDeviceDraftIfUnchanged,
  setDeviceDraftPin,
  getDeviceDraft,
  getDeviceDraftStorageSnapshot,
} from './localDrafts'

const storageKey = 'deardaily.device-drafts.v1'

beforeEach(() => {
  localStorage.clear()
})

describe('guest draft transfer', () => {
  const id = '22000000-0000-4000-8000-000000000001'
  const query = `?deviceDraft=${id}`
  it('reuses the locally saved draft ID until a confirmed transfer removes the device copy', () => {
    expect(deviceTransferId(query)).toBeUndefined()
    expect(
      saveDeviceDraft({ ...newDraft(), body: 'Disposable writing' }, id),
    ).toBe(true)
    expect(deviceTransferId(query)).toBe(id)
    expect(deviceTransferId(query)).toBe(id)
    deleteDeviceDraft(id)
    expect(deviceTransferId(query)).toBeUndefined()
  })

  it('cannot claim a transfer is available when storage is full', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Test storage limit', 'QuotaExceededError')
    })
    expect(saveDeviceDraft(newDraft(), id)).toBe(false)
    expect(deviceTransferId(query)).toBeUndefined()
  })

  it('keeps a device pin when the entry is edited and can clear it', () => {
    expect(saveDeviceDraft({ ...newDraft(), body: 'Private words' }, id)).toBe(
      true,
    )
    expect(setDeviceDraftPin(id, true)).toBe(true)
    expect(getDeviceDraft(id)?.pinnedAt).toBeTruthy()
    expect(saveDeviceDraft({ ...newDraft(), body: 'Edited words' }, id)).toBe(
      true,
    )
    expect(getDeviceDraft(id)?.pinnedAt).toBeTruthy()
    expect(setDeviceDraftPin(id, false)).toBe(true)
    expect(getDeviceDraft(id)?.pinnedAt).toBeNull()
    deleteDeviceDraft(id)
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
  ])('preserves %s bytes when a mutation cannot safely read the collection', (_label, bytes) => {
    localStorage.setItem(storageKey, bytes)

    expect(saveDeviceDraft({ ...newDraft(), body: 'New words' }, id)).toBe(
      false,
    )
    expect(localStorage.getItem(storageKey)).toBe(bytes)

    expect(setDeviceDraftPin(id, true)).toBe(false)
    expect(localStorage.getItem(storageKey)).toBe(bytes)

    expect(deleteDeviceDraft(id)).toBe(false)
    expect(localStorage.getItem(storageKey)).toBe(bytes)
  })

  it('does not rewrite a valid collection when deleting an unknown ID', () => {
    const bytes = JSON.stringify([
      {
        ...newDraft(),
        id,
        updated_at: '2026-12-18T00:00:00.000Z',
      },
    ])
    localStorage.setItem(storageKey, bytes)

    expect(deleteDeviceDraft('22000000-0000-4000-8000-000000000002')).toBe(
      false,
    )
    expect(localStorage.getItem(storageKey)).toBe(bytes)
  })

  it('preserves unknown fields when saving or pinning a valid record', () => {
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

    expect(saveDeviceDraft({ ...newDraft(), body: 'Updated words' }, id)).toBe(
      true,
    )
    expect(JSON.parse(localStorage.getItem(storageKey)!)[0].futureField).toEqual(
      { keep: true },
    )
    expect(setDeviceDraftPin(id, true)).toBe(true)
    expect(JSON.parse(localStorage.getItem(storageKey)!)[0].futureField).toEqual(
      { keep: true },
    )
  })

  it('does not write when reading local storage is unavailable', () => {
    const getItem = vi
      .spyOn(Storage.prototype, 'getItem')
      .mockImplementation(() => {
        throw new DOMException('Blocked storage', 'SecurityError')
      })
    const setItem = vi.spyOn(Storage.prototype, 'setItem')

    try {
      expect(saveDeviceDraft({ ...newDraft(), body: 'Keep me' }, id)).toBe(
        false,
      )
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

  it('preserves an existing collection if a quota failure rejects a save', () => {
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
        saveDeviceDraft({ ...newDraft(), body: 'Retry safely' }, id),
      ).toBe(false)
    } finally {
      setItem.mockRestore()
    }
    expect(localStorage.getItem(storageKey)).toBe(bytes)
  })

  it('keeps independent edits and rejects a stale same-entry save or deleted entry resurrection', () => {
    const secondId = '22000000-0000-4000-8000-000000000003'
    expect(saveDeviceDraft({ ...newDraft(), body: 'Entry one' }, id)).toBe(
      true,
    )
    expect(
      saveDeviceDraft({ ...newDraft(), body: 'Entry two' }, secondId),
    ).toBe(true)

    const firstTab = getDeviceDraft(id)!
    const staleTab = getDeviceDraft(id)!
    const otherEntryTab = getDeviceDraft(secondId)!
    expect(
      saveDeviceDraftIfUnchanged(
        { ...otherEntryTab, body: 'Entry two updated' },
        secondId,
        otherEntryTab,
      ).ok,
    ).toBe(true)
    expect(
      saveDeviceDraftIfUnchanged(
        { ...firstTab, body: 'First tab update' },
        id,
        firstTab,
      ).ok,
    ).toBe(true)
    const afterFirstSave = getDeviceDraft(id)!
    const staleResult = saveDeviceDraftIfUnchanged(
      { ...staleTab, body: 'Stale tab update' },
      id,
      staleTab,
    )
    expect(staleResult).toMatchObject({ ok: false, reason: 'conflict' })
    expect(getDeviceDraft(id)?.body).toBe('First tab update')
    expect(getDeviceDraft(secondId)?.body).toBe('Entry two updated')

    expect(deleteDeviceDraft(id)).toBe(true)
    const deletedResult = saveDeviceDraftIfUnchanged(
      { ...afterFirstSave, body: 'Stale resurrection' },
      id,
      afterFirstSave,
    )
    expect(deletedResult).toMatchObject({ ok: false, reason: 'conflict' })
    expect(getDeviceDraft(id)).toBeUndefined()
  })
})
