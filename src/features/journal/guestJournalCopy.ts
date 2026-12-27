import type { SupabaseClient } from '@supabase/supabase-js'
import { validateVoiceNotes } from '../audio/audio'
import { validateMusic } from '../music/music'
import { validateDocument } from '../rich-editor/document'
import { allJournalCategories, moodOptions } from './entryMetadata'
import {
  getDeviceDraftStorageSnapshot,
  type DeviceDraft,
} from './localDrafts'
import { loadEntry } from './journalApi'

const SOURCE_KEY = 'deardaily.guest-journal-source.v1'
const PENDING_KEY = 'deardaily.guest-journal-copy.pending.v1'
export const guestJournalCopyPendingEvent = 'deardaily:guest-copy-pending'

export type GuestSignupDecision = 'copy' | 'keep-local'
export type GuestJournalManifestItem = {
  source_entry_id: string
  revision: string
}
export type PendingGuestSignup = {
  source_id: string
  target_user_id: string | null
  decision: GuestSignupDecision
  manifest: GuestJournalManifestItem[]
  created_at: string
}
export type GuestSignupSnapshot = {
  sourceId: string
  manifest: GuestJournalManifestItem[]
  count: number
}
export type GuestSignupSnapshotResult =
  | { kind: 'empty' }
  | { kind: 'ready'; snapshot: GuestSignupSnapshot }
  | {
      kind: 'blocked'
      sourceId?: string
      count: number
      reason: 'storage' | 'content'
    }

const knownFields = new Set([
  'id',
  'updated_at',
  'created_at',
  'title',
  'body',
  'entry_date',
  'mood',
  'category',
  'tags',
  'status',
  'voice_notes',
  'music',
  'writing_document',
  'page_icon',
  'cover_preset',
  'pinnedAt',
])

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (!value || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  return `{${Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
    .join(',')}}`
}

async function fingerprint(value: unknown) {
  if (!globalThis.crypto?.subtle)
    throw new Error('Secure browser hashing is unavailable.')
  const bytes = new TextEncoder().encode(canonical(value))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

function newSourceId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  if (typeof crypto.getRandomValues !== 'function')
    throw new Error('Secure random unavailable.')
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function hasMediaOrVoiceReference(document: unknown): boolean {
  if (!document || typeof document !== 'object') return false
  let found = false
  const visit = (value: unknown) => {
    if (!value || typeof value !== 'object' || found) return
    if (Array.isArray(value)) {
      value.forEach(visit)
      return
    }
    const record = value as Record<string, unknown>
    const attrs =
      record.attrs && typeof record.attrs === 'object'
        ? (record.attrs as Record<string, unknown>)
        : null
    if (
      (record.type === 'journalImage' &&
        (attrs?.assetId != null || attrs?.publicId != null)) ||
      (record.type === 'journalVoice' && attrs?.noteId != null)
    ) {
      found = true
      return
    }
    if (
      (record.assetId != null || record.publicId != null) &&
      (record.cover === 'upload' || record.version === 1)
    ) {
      found = true
      return
    }
    Object.values(record).forEach(visit)
  }
  visit(document)
  return found
}

export function guestJournalSourceId() {
  const existing = localStorage.getItem(SOURCE_KEY)
  if (existing && /^[0-9a-f-]{36}$/i.test(existing)) return existing
  const created = newSourceId()
  localStorage.setItem(SOURCE_KEY, created)
  return created
}

function validateForCloudCopy(draft: DeviceDraft) {
  const fields = Object.keys(draft)
  const parsedEntryDate = new Date(`${draft.entry_date}T00:00:00.000Z`)
  if (fields.some((field) => !knownFields.has(field)))
    throw new Error('This entry contains information from an unsupported format.')
  if (
    !draft.id ||
    !draft.updated_at ||
    !Number.isFinite(Date.parse(draft.updated_at)) ||
    (draft.created_at != null && !Number.isFinite(Date.parse(draft.created_at))) ||
    draft.title.length > 200 ||
    draft.body.length > 100000 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(draft.entry_date) ||
    !Number.isFinite(parsedEntryDate.getTime()) ||
    parsedEntryDate.toISOString().slice(0, 10) !== draft.entry_date ||
    (draft.mood !== null && !moodOptions.some(([mood]) => mood === draft.mood)) ||
    !allJournalCategories.includes(draft.category as never) ||
    !['draft', 'saved'].includes(draft.status) ||
    draft.tags.length > 100 ||
    draft.tags.join(',').length > 3009 ||
    (draft.pinnedAt != null && !Number.isFinite(Date.parse(draft.pinnedAt)))
  )
    throw new Error('This entry cannot be copied without changing its contents.')
  if (draft.writing_document) {
    validateDocument(draft.writing_document)
    if (hasMediaOrVoiceReference(draft.writing_document))
      throw new Error('This journal includes a private attachment that needs a secure transfer.')
  }
  if (draft.voice_notes?.length)
    throw new Error('This journal includes a voice note that needs a secure transfer.')
  if (draft.voice_notes) validateVoiceNotes(draft.voice_notes)
  if (draft.music) validateMusic(draft.music, true)
}

export async function guestSignupSnapshot(): Promise<GuestSignupSnapshotResult> {
  const storage = getDeviceDraftStorageSnapshot()
  if (storage.status === 'missing') return { kind: 'empty' }
  if (storage.status !== 'valid')
    return {
      kind: 'blocked',
      sourceId: (() => {
        try {
          return guestJournalSourceId()
        } catch {
          return undefined
        }
      })(),
      count: storage.drafts.length,
      reason: 'storage',
    }
  if (!storage.drafts.length) return { kind: 'empty' }
  let source: string | undefined
  try {
    source = guestJournalSourceId()
    for (const draft of storage.drafts) validateForCloudCopy(draft)
    const snapshot = {
      sourceId: source,
      manifest: await Promise.all(
        storage.drafts.map(async (draft) => ({
          source_entry_id: draft.id,
          revision: await fingerprint(draft),
        })),
      ),
      count: storage.drafts.length,
    }
    return { kind: 'ready', snapshot }
  } catch {
    return {
      kind: 'blocked',
      sourceId: source,
      count: storage.drafts.length,
      reason: 'content',
    }
  }
}

export function savePendingGuestSignup(
  snapshot: GuestSignupSnapshot,
  targetUserId: string | null,
  decision: GuestSignupDecision,
  notify = true,
) {
  const pending: PendingGuestSignup = {
    source_id: snapshot.sourceId,
    target_user_id: targetUserId,
    decision,
    manifest: decision === 'copy' ? snapshot.manifest : [],
    created_at: new Date().toISOString(),
  }
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(pending))
    if (notify)
      window.dispatchEvent(new Event(guestJournalCopyPendingEvent))
    return true
  } catch {
    return false
  }
}

export function getPendingGuestSignup(userId: string): PendingGuestSignup | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PENDING_KEY) ?? 'null')
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      ((parsed as PendingGuestSignup).target_user_id !== null &&
        (parsed as PendingGuestSignup).target_user_id !== userId)
    )
      return null
    const pending = parsed as PendingGuestSignup
    if (
      !/^[0-9a-f-]{36}$/i.test(pending.source_id) ||
      !['copy', 'keep-local'].includes(pending.decision) ||
      !Array.isArray(pending.manifest)
    )
      return null
    return pending
  } catch {
    return null
  }
}

function clearPending(pending: PendingGuestSignup) {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PENDING_KEY) ?? 'null')
    if (
      parsed &&
      typeof parsed === 'object' &&
      (parsed as PendingGuestSignup).source_id === pending.source_id &&
      ((parsed as PendingGuestSignup).target_user_id === null ||
        (parsed as PendingGuestSignup).target_user_id === pending.target_user_id)
    )
      localStorage.removeItem(PENDING_KEY)
  } catch {
    // Keep any unreadable local marker for recovery rather than deleting it.
  }
}

function payloadOf(draft: DeviceDraft) {
  return canonical(draft)
}

function expectedCloudFields(draft: DeviceDraft) {
  return {
    title: draft.title,
    body: draft.body,
    mood: draft.mood,
    tags: draft.tags,
    category: draft.category,
    entry_date: draft.entry_date,
    status: draft.status,
    writing_document: draft.writing_document ?? null,
    page_icon: draft.page_icon ?? null,
    cover_preset: draft.cover_preset ?? null,
    music: draft.music ?? null,
    voice_notes: draft.voice_notes ?? [],
    ...(draft.created_at
      ? { created_at: new Date(draft.created_at).toISOString() }
      : {}),
    updated_at: new Date(draft.updated_at).toISOString(),
  }
}

function actualCloudFields(
  entry: Record<string, unknown>,
  source: DeviceDraft,
) {
  return {
    title: entry.title,
    body: entry.body,
    mood: entry.mood,
    tags: entry.tags,
    category: entry.category,
    entry_date: entry.entry_date,
    status: entry.status,
    writing_document: entry.writing_document ?? null,
    page_icon: entry.page_icon ?? null,
    cover_preset: entry.cover_preset ?? null,
    music: entry.music ?? null,
    voice_notes: entry.voice_notes ?? [],
    ...(source.created_at && entry.created_at
      ? { created_at: new Date(String(entry.created_at)).toISOString() }
      : {}),
    updated_at: new Date(String(entry.updated_at)).toISOString(),
  }
}

export type GuestCopyRunResult =
  | { kind: 'none' }
  | { kind: 'copied'; count: number }
  | { kind: 'kept-local' }
  | { kind: 'blocked'; reason: 'changed' | 'unsupported' | 'incomplete' }
  | { kind: 'failed' }

export async function resumeGuestJournalCopy(
  client: SupabaseClient,
  userId: string,
): Promise<GuestCopyRunResult> {
  const pending = getPendingGuestSignup(userId)
  if (!pending) return { kind: 'none' }
  try {
    if (pending.target_user_id === null) {
      const { data: bound, error: bindError } = await client.rpc(
        'bind_guest_journal_signup',
        {
          source_journal_id: pending.source_id,
          signup_decision: pending.decision,
        },
      )
      if (bindError || bound !== true) {
        if (bindError?.code === '42501' || bound === false) {
          clearPending(pending)
          return { kind: 'none' }
        }
        return { kind: 'failed' }
      }
      pending.target_user_id = userId
      localStorage.setItem(PENDING_KEY, JSON.stringify(pending))
    }
    if (pending.decision === 'keep-local') {
      const { data, error } = await client.rpc('finish_guest_journal_signup_without_copy', {
        source_journal_id: pending.source_id,
      })
      if (error || data !== true) {
        if (error?.code === '42501' || data === false) {
          clearPending(pending)
          return { kind: 'none' }
        }
        return { kind: 'failed' }
      }
      clearPending(pending)
      return { kind: 'kept-local' }
    }

    const storage = getDeviceDraftStorageSnapshot()
    if (storage.status !== 'valid')
      return { kind: 'blocked', reason: 'changed' }
    if (storage.drafts.length !== pending.manifest.length)
      return { kind: 'blocked', reason: 'changed' }
    const drafts = new Map(storage.drafts.map((draft) => [draft.id, draft]))
    const snapshotDrafts: DeviceDraft[] = []
    for (const item of pending.manifest) {
      const draft = drafts.get(item.source_entry_id)
      if (!draft || (await fingerprint(draft)) !== item.revision)
        return { kind: 'blocked', reason: 'changed' }
      try {
        validateForCloudCopy(draft)
      } catch {
        return { kind: 'blocked', reason: 'unsupported' }
      }
      snapshotDrafts.push(draft)
    }

    const { data: manifestData, error: manifestError } = await client.rpc(
      'begin_guest_journal_copy',
      {
        source_journal_id: pending.source_id,
        entry_manifest: pending.manifest,
      },
    )
    if (manifestError?.code === '42501') {
      clearPending(pending)
      return { kind: 'none' }
    }
    if (manifestError || !Array.isArray(manifestData))
      return { kind: 'failed' }
    const mapped = new Map(
      (manifestData as {
        source_entry_id: string
        target_entry_id: string
        state: string
      }[]).map((item) => [item.source_entry_id, item]),
    )
    if (mapped.size !== pending.manifest.length)
      return { kind: 'blocked', reason: 'incomplete' }

    for (const draft of snapshotDrafts) {
      const item = mapped.get(draft.id)
      if (!item || item.state === 'deleted')
        return { kind: 'blocked', reason: 'incomplete' }
      if (item.state === 'verified') continue
      const payload = payloadOf(draft)
      const { data, error } = await client.rpc('copy_guest_journal_entry', {
        source_journal_id: pending.source_id,
        source_entry_id: draft.id,
        entry_payload: payload,
      })
      if (error || !['written', 'verified'].includes(String(data)))
        return { kind: 'failed' }
      if (data === 'written') {
        const cloud = await loadEntry(client, userId, item.target_entry_id).catch(
          () => null,
        )
        if (
          !cloud ||
          canonical(expectedCloudFields(draft)) !==
            canonical(
              actualCloudFields(
                cloud as unknown as Record<string, unknown>,
                draft,
              ),
            )
        )
          return { kind: 'blocked', reason: 'incomplete' }
        const { data: pins, error: pinError } = await client
          .from('private_journal_pins')
          .select('pinned_at')
          .eq('entry_id', item.target_entry_id)
          .maybeSingle()
        if (pinError) return { kind: 'failed' }
        const expectedPin = draft.pinnedAt
          ? new Date(draft.pinnedAt).toISOString()
          : null
        const actualPin = pins?.pinned_at
          ? new Date(pins.pinned_at).toISOString()
          : null
        if (actualPin !== expectedPin)
          return { kind: 'blocked', reason: 'incomplete' }
        const { data: confirmed, error: confirmError } = await client.rpc(
          'confirm_guest_journal_entry_copy',
          {
            source_journal_id: pending.source_id,
            source_entry_id: draft.id,
          },
        )
        if (confirmError || confirmed !== true)
          return { kind: 'failed' }
      }
    }
    const { data: completed, error: finishError } = await client.rpc(
      'finish_guest_journal_copy',
      { source_journal_id: pending.source_id },
    )
    if (finishError || completed !== true)
      return { kind: 'blocked', reason: 'incomplete' }
    clearPending(pending)
    return { kind: 'copied', count: pending.manifest.length }
  } catch {
    return { kind: 'failed' }
  }
}
