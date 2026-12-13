import { describe, expect, it, vi } from 'vitest'
import { newDraft } from './journalApi'
import {
  deleteDeviceDraft,
  deviceTransferId,
  saveDeviceDraft,
  setDeviceDraftPin,
  getDeviceDraft,
} from './localDrafts'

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
})
