import type { Draft } from './journalApi'
import { validateDocument } from '../rich-editor/document'
import { isMediaId } from '../media/mediaApi'

const STORAGE_KEY = 'deardaily.device-drafts.v1'
const MUTATION_LOCK = `${STORAGE_KEY}:mutation`
export const deviceDraftsChangedEvent = 'deardaily:device-drafts-changed'

function notifyDraftsChanged() {
  window.dispatchEvent(new Event(deviceDraftsChangedEvent))
}

export interface DeviceDraft extends Draft {
  id: string
  updated_at: string
  created_at?: string
  pinnedAt?: string | null
}

export type DeviceDraftStorageStatus =
  | 'missing'
  | 'valid'
  | 'partially-invalid'
  | 'unknown-version'
  | 'unknown-shape'
  | 'unavailable'
  | 'corrupt'

export interface DeviceDraftStorageSnapshot {
  status: DeviceDraftStorageStatus
  drafts: DeviceDraft[]
  /** Original value, available only when localStorage could be read. */
  raw: string | null
}

export type DeviceDraftSaveResult =
  | { ok: true; draft: DeviceDraft }
  | {
      ok: false
      reason: 'unavailable' | 'unsafe-storage' | 'conflict' | 'write-failed'
      status: DeviceDraftStorageStatus
    }

function isDraftRecord(value: unknown): value is DeviceDraft {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const item = value as Record<string, unknown>
  const readable = (
    typeof item.id === 'string' &&
    item.id.length > 0 &&
    typeof item.updated_at === 'string' &&
    typeof item.title === 'string' &&
    typeof item.body === 'string' &&
    typeof item.entry_date === 'string' &&
    (item.mood === null || typeof item.mood === 'string') &&
    typeof item.category === 'string' &&
    Array.isArray(item.tags) &&
    item.tags.every((tag) => typeof tag === 'string')
  )
  if (!readable) return false
  try {
    if (item.writing_document != null)
      validateDocument(item.writing_document)
    return true
  } catch {
    return false
  }
}

function readStorage(): DeviceDraftStorageSnapshot {
  let raw: string | null
  try {
    raw = window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return { status: 'unavailable', drafts: [], raw: null }
  }
  if (raw === null) return { status: 'missing', drafts: [], raw: null }

  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return { status: 'corrupt', drafts: [], raw }
  }
  if (!Array.isArray(value)) {
    const version =
      value && typeof value === 'object'
        ? (value as Record<string, unknown>).version
        : undefined
    return {
      status:
        typeof version === 'number' && version > 1
          ? 'unknown-version'
          : 'unknown-shape',
      drafts: [],
      raw,
    }
  }

  const drafts: DeviceDraft[] = []
  const ids = new Set<string>()
  let partiallyInvalid = false
  for (const item of value) {
    if (!isDraftRecord(item) || ids.has(item.id)) {
      partiallyInvalid = true
      continue
    }
    ids.add(item.id)
    // Keep every field from this and future compatible records.
    drafts.push({ ...item, status: 'saved' })
  }
  return {
    status: partiallyInvalid ? 'partially-invalid' : 'valid',
    drafts,
    raw,
  }
}

function safeForMutation(snapshot: DeviceDraftStorageSnapshot) {
  return snapshot.status === 'missing' || snapshot.status === 'valid'
}

function sortedObject(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortedObject)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => [key, sortedObject(item)]),
  )
}

export function deviceDraftRevision(draft: DeviceDraft) {
  return JSON.stringify(sortedObject(draft))
}

export function getDeviceDraftStorageSnapshot() {
  return readStorage()
}

export function getDeviceDraftStorageRecoveryCopy() {
  const snapshot = readStorage()
  return snapshot.status === 'valid' || snapshot.status === 'missing'
    ? null
    : snapshot.raw
}

/**
 * localStorage has no compare-and-swap operation. Serialize every collection
 * read/modify/write across same-origin tabs so an independent edit cannot be
 * lost between reading and setting the shared array.
 */
async function withDraftMutation<T>(
  operation: () => T,
  unavailable: T,
): Promise<T> {
  if (typeof navigator === 'undefined' || !navigator.locks?.request)
    return unavailable
  try {
    return await navigator.locks.request(
      MUTATION_LOCK,
      { mode: 'exclusive' },
      operation,
    )
  } catch {
    // A lock failure is a storage failure: never fall back to an unsafe write.
    return unavailable
  }
}

export function listDeviceDrafts(): DeviceDraft[] {
  return readStorage().drafts.sort((a, b) =>
    b.updated_at.localeCompare(a.updated_at),
  )
}

export function getDeviceDraft(id: string): DeviceDraft | undefined {
  return readStorage().drafts.find((draft) => draft.id === id)
}

export function saveDeviceDraftIfUnchanged(
  draft: Draft,
  id: string,
  expected: DeviceDraft | null | undefined,
): Promise<DeviceDraftSaveResult> {
  return withDraftMutation(
    () => {
      const snapshot = readStorage()
      if (snapshot.status === 'unavailable')
        return { ok: false, reason: 'unavailable', status: snapshot.status }
      if (!safeForMutation(snapshot))
        return { ok: false, reason: 'unsafe-storage', status: snapshot.status }

      const previous = snapshot.drafts.find((item) => item.id === id)
      if (
        expected !== undefined &&
        ((expected === null && previous !== undefined) ||
          (expected !== null &&
            (!previous ||
              deviceDraftRevision(previous) !==
                deviceDraftRevision(expected))))
      )
        return { ok: false, reason: 'conflict', status: snapshot.status }

      const saved: DeviceDraft = {
        ...previous,
        ...draft,
        id,
        updated_at: new Date().toISOString(),
      }
      const drafts = snapshot.drafts.filter((item) => item.id !== id)
      drafts.push(saved)
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(drafts))
      } catch {
        return { ok: false, reason: 'write-failed', status: snapshot.status }
      }
      notifyDraftsChanged()
      return { ok: true, draft: saved }
    },
    { ok: false, reason: 'unavailable', status: 'unavailable' },
  )
}

export async function saveDeviceDraft(
  draft: Draft,
  id: string,
): Promise<boolean> {
  return (await saveDeviceDraftIfUnchanged(draft, id, undefined)).ok
}

export function setDeviceDraftPin(
  id: string,
  pinned: boolean,
): Promise<boolean> {
  return withDraftMutation(
    () => {
      const snapshot = readStorage()
      if (!safeForMutation(snapshot)) return false
      const drafts = [...snapshot.drafts]
      const index = drafts.findIndex((draft) => draft.id === id)
      if (index < 0) return false
      const existingPin = drafts[index].pinnedAt ?? null
      if ((existingPin !== null) === pinned) return true
      drafts[index] = {
        ...drafts[index],
        pinnedAt: pinned ? new Date().toISOString() : null,
      }
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(drafts))
      } catch {
        return false
      }
      notifyDraftsChanged()
      return true
    },
    false,
  )
}

function deleteDraft(
  id: string,
  expected?: DeviceDraft,
): Promise<boolean> {
  return withDraftMutation(
    () => {
      const snapshot = readStorage()
      if (!safeForMutation(snapshot)) return false
      const existing = snapshot.drafts.find((draft) => draft.id === id)
      if (!existing) return false
      if (
        expected &&
        deviceDraftRevision(existing) !== deviceDraftRevision(expected)
      )
        return false
      const drafts = snapshot.drafts.filter((draft) => draft.id !== id)
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(drafts))
      } catch {
        return false
      }
      notifyDraftsChanged()
      return true
    },
    false,
  )
}

export function deleteDeviceDraft(id: string): Promise<boolean> {
  return deleteDraft(id)
}

/** Remove a transferred guest copy only if it still matches the imported revision. */
export function deleteDeviceDraftIfUnchanged(
  id: string,
  expected: DeviceDraft,
): Promise<boolean> {
  return deleteDraft(id, expected)
}

// The local draft UUID is also the cloud entry ID, making a transfer retry safe
// even if the first server response was lost or another tab reopened the link.
export function deviceTransferId(search: string) {
  const id = new URLSearchParams(search).get('deviceDraft')
  return isMediaId(id) && getDeviceDraft(id) ? id : undefined
}
