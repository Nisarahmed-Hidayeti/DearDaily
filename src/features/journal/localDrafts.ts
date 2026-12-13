import type { Draft } from './journalApi'
import { isMediaId } from '../media/mediaApi'

const STORAGE_KEY = 'deardaily.device-drafts.v1'
export const deviceDraftsChangedEvent = 'deardaily:device-drafts-changed'

function notifyDraftsChanged() {
  window.dispatchEvent(new Event(deviceDraftsChangedEvent))
}

export interface DeviceDraft extends Draft {
  id: string
  updated_at: string
  pinnedAt?: string | null
}

function readAll(): DeviceDraft[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    if (!Array.isArray(value)) return []
    return value
      .filter(
        (item): item is DeviceDraft =>
          item &&
          typeof item.id === 'string' &&
          typeof item.updated_at === 'string' &&
          typeof item.title === 'string' &&
          typeof item.body === 'string' &&
          typeof item.entry_date === 'string',
      )
      .map((entry) => ({ ...entry, status: 'saved' }))
  } catch {
    return []
  }
}

export function listDeviceDrafts(): DeviceDraft[] {
  return readAll().sort((a, b) => b.updated_at.localeCompare(a.updated_at))
}

export function getDeviceDraft(id: string): DeviceDraft | undefined {
  return readAll().find((draft) => draft.id === id)
}

export function saveDeviceDraft(draft: Draft, id: string): boolean {
  try {
    const current = readAll()
    const pinnedAt = current.find((item) => item.id === id)?.pinnedAt
    const drafts = current.filter((item) => item.id !== id)
    drafts.push({
      ...draft,
      id,
      updated_at: new Date().toISOString(),
      ...(pinnedAt ? { pinnedAt } : {}),
    })
    localStorage.setItem(STORAGE_KEY, JSON.stringify(drafts))
    notifyDraftsChanged()
    return true
  } catch {
    return false
  }
}

export function setDeviceDraftPin(id: string, pinned: boolean): boolean {
  try {
    const drafts = readAll()
    const index = drafts.findIndex((draft) => draft.id === id)
    if (index < 0) return false
    drafts[index] = {
      ...drafts[index],
      pinnedAt: pinned ? new Date().toISOString() : null,
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(drafts))
    notifyDraftsChanged()
    return true
  } catch {
    return false
  }
}

export function deleteDeviceDraft(id: string): boolean {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(readAll().filter((draft) => draft.id !== id)),
    )
    notifyDraftsChanged()
    return true
  } catch {
    return false
  }
}

// The local draft UUID is also the cloud entry ID, making a transfer retry safe
// even if the first server response was lost or another tab reopened the link.
export function deviceTransferId(search: string) {
  const id = new URLSearchParams(search).get('deviceDraft')
  return isMediaId(id) && getDeviceDraft(id) ? id : undefined
}
