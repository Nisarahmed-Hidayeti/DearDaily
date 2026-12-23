import type { SupabaseClient } from '@supabase/supabase-js'
import type { DeviceDraft } from './localDrafts'
import {
  ensureDeviceJournalIdentity,
  getDeviceDraftStorageSnapshot,
  readDeviceJournalIdentity,
  withDeviceDraftMutation,
} from './localDrafts'
import {
  draftFingerprint,
  loadEntry,
  saveEntry,
  type Draft,
} from './journalApi'
import { documentAssetIds, isMediaId } from '../media/mediaApi'
import { coverPresets, pageIcons, validateDocument } from '../rich-editor/document'
import { validateMusic } from '../music/music'
import { validateVoiceNotes } from '../audio/audio'

const LOCAL_STATE_KEY = 'deardaily.device-journal-migration.v1'
const MUTATION_LOCK = `${LOCAL_STATE_KEY}:mutation`
const MAX_ENTRIES = 1000
const allowedFields = new Set([
  'id',
  'updated_at',
  'pinnedAt',
  'device_journal_id',
  'device_journal_key',
  'title',
  'body',
  'mood',
  'tags',
  'category',
  'entry_date',
  'status',
  'voice_notes',
  'music',
  'writing_document',
  'page_icon',
  'cover_preset',
])
const supportedPageIcons = new Set<string>(pageIcons)
const supportedCoverPresets = new Set<string>(coverPresets)

function isCanonicalLocalDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export interface DeviceJournalMigrationItem {
  sourceEntryId: string
  targetEntryId: string
  sourceHash: string
  sourceUpdatedAt: string | null
  sourcePinnedAt: string | null
  pinned: boolean
  verified: boolean
}

interface LocalMigrationState {
  version: 1 | 2
  journalId: string
  state: 'signup-pending' | 'copying' | 'complete' | 'declined'
  copyRequested?: boolean
  accountId?: string
  expectedCount?: number
  items?: DeviceJournalMigrationItem[]
  /** Exact full local source records approved at signup, retained for safe retries. */
  snapshot?: Record<string, DeviceDraft | Draft>
  copiedAt?: string
}

export interface DeviceJournalMigrationProgress {
  completed: number
  total: number
}

export type DeviceJournalMigrationResult =
  | {
      ok: true
      copied: number
      additionalLocal: number
      localEditsAfterSnapshot: number
    }
  | { ok: false; message: string }

function readLocalState(): LocalMigrationState | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_STATE_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as LocalMigrationState
    if (
      ![1, 2].includes(value?.version) ||
      typeof value.journalId !== 'string' ||
      !['signup-pending', 'copying', 'complete', 'declined'].includes(value.state)
    )
      return null
    return value
  } catch {
    return null
  }
}

function writeLocalState(value: LocalMigrationState) {
  try {
    window.localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function pendingDeviceJournalMigration() {
  const state = readLocalState()
  return state?.state === 'complete' || state?.state === 'declined' ? null : state
}

export function rememberDeviceJournalSignup(
  journalId: string,
  copyRequested: boolean,
  expectedCount?: number,
): Promise<{ ok: true; count: number } | { ok: false; message: string }> {
  return withDeviceDraftMutation(() => {
    const current = readLocalState()
    if (current && current.journalId !== journalId)
      return { ok: false, message: 'A different local journal is already in progress.' }
    if (current?.state === 'signup-pending') {
      if (current.copyRequested !== copyRequested)
        return {
          ok: false,
          message:
            'A verified signup choice is already waiting. Confirm that signup first; its choice cannot be silently changed.',
        }
      return {
        ok: true,
        count: current.expectedCount ?? Object.keys(current.snapshot ?? {}).length,
      }
    }
    if (current?.state === 'complete' || current?.state === 'copying' || current?.state === 'declined')
      return { ok: false, message: 'This local journal already has a copy in progress or complete.' }
    const identity = readDeviceJournalIdentity()
    const snapshot = getDeviceDraftStorageSnapshot()
    if (
      identity !== journalId ||
      snapshot.status !== 'valid'
    )
      return {
        ok: false,
        message: 'The local journal changed or cannot be read safely. Review it and try again.',
      }
    if (
      expectedCount !== undefined &&
      snapshot.drafts.length !== expectedCount
    )
      return {
        ok: false,
        message:
          'Your local journal changed while this page was open. Refresh the page to review the current entry count before choosing again.',
      }
    if (!copyRequested) {
      if (!writeLocalState({
        version: 2,
        journalId,
        state: 'signup-pending',
        copyRequested: false,
        expectedCount: snapshot.drafts.length,
      }))
        return { ok: false, message: 'The choice could not be saved safely. Nothing was uploaded.' }
      return { ok: true, count: 0 }
    }
    if (!snapshot.drafts.length || snapshot.drafts.length > MAX_ENTRIES)
      return {
        ok: false,
        message: 'This local journal has no entries to copy or exceeds the safe copy limit.',
      }
    const entries: Record<string, DeviceDraft> = {}
    try {
      for (const source of snapshot.drafts) {
        validateDeviceDraft(source)
        if (entries[source.id]) throw new Error('Duplicate local entry ID')
        entries[source.id] = structuredClone(source)
      }
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof Error
            ? `${error.message} Nothing has been copied; you can still create the account without copying.`
            : 'The local journal cannot be copied safely. You can still create the account without copying.',
      }
    }
    if (
      !writeLocalState({
        version: 2,
        journalId,
        state: 'signup-pending',
        copyRequested: true,
        expectedCount: snapshot.drafts.length,
        snapshot: entries,
      })
    )
      return {
        ok: false,
        message: 'Browser storage is full, so the approved snapshot could not be saved. Nothing was uploaded.',
      }
    return { ok: true, count: snapshot.drafts.length }
  }, {
    ok: false,
    message: 'This browser cannot safely coordinate the approved snapshot across tabs. Nothing was copied.',
  })
}

export function deviceJournalMigrationAlreadyCompleted() {
  return readLocalState()?.state === 'complete'
}

/** A completed or explicitly declined first-account choice is final for this local journal. */
export function deviceJournalMigrationChoiceClosed() {
  const state = readLocalState()?.state
  return state === 'complete' || state === 'declined'
}

function migrationDraft(source: DeviceDraft): Draft {
  const draft: Draft = {
    title: source.title,
    body: source.body,
    mood: source.mood,
    tags: [...source.tags],
    category: source.category,
    entry_date: source.entry_date,
    status: 'saved',
    voice_notes: source.voice_notes ?? [],
    music: source.music ?? null,
    writing_document: source.writing_document ?? null,
    page_icon: source.page_icon ?? null,
    cover_preset: source.cover_preset ?? null,
  }
  return draft
}

function documentHasLinkedMedia(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  if (Array.isArray(value)) return value.some(documentHasLinkedMedia)
  const node = value as {
    type?: unknown
    attrs?: { assetId?: unknown; publicId?: unknown; noteId?: unknown }
    page?: { cover?: unknown; assetId?: unknown; publicId?: unknown }
  }
  if (
    node.type === 'journalImage' &&
    (node.attrs?.assetId != null || node.attrs?.publicId != null)
  )
    return true
  if (node.type === 'journalVoice' && typeof node.attrs?.noteId === 'string')
    return true
  if (
    node.page?.cover === 'upload' &&
    (node.page.assetId != null || node.page.publicId != null)
  )
    return true
  return Object.values(value as Record<string, unknown>).some(
    documentHasLinkedMedia,
  )
}

function validateDeviceDraft(source: DeviceDraft) {
  const unsupported = Object.keys(source).filter(
    (key) => !allowedFields.has(key),
  )
  if (unsupported.length)
    throw new Error('An entry uses fields this version cannot copy safely.')
  if (source.title.length > 200 || source.body.length > 100000)
    throw new Error(
      'An entry is larger than the account journal currently supports.',
    )
  if (
    !isMediaId(source.id) ||
    source.status !== 'saved' ||
    !isCanonicalLocalDate(source.entry_date) ||
    !Number.isFinite(Date.parse(source.updated_at)) ||
    (source.pinnedAt != null && !Number.isFinite(Date.parse(source.pinnedAt)))
  )
    throw new Error(
      'An entry has an unsupported ID, date, or editing timestamp and cannot be copied safely.',
    )
  if (
    source.tags.length > 100 ||
    source.tags.some((tag) => typeof tag !== 'string') ||
    source.tags.join(',').length > 3099
  )
    throw new Error(
      'An entry has tags that cannot be copied without changing them.',
    )
  if (
    source.mood !== null &&
    ![
      'Calm',
      'Happy',
      'Reflective',
      'Low',
      'Grateful',
      'Hopeful',
      'Excited',
      'Proud',
      'Energized',
      'Content',
      'Tired',
      'Anxious',
      'Overwhelmed',
      'Lonely',
      'Frustrated',
      'Mixed',
    ].includes(source.mood)
  )
    throw new Error('An entry has a mood that cannot be copied safely.')
  if (
    ![
      'Personal',
      'Gratitude',
      'Growth',
      'Travel',
      'Work',
      'Study',
      'Family',
      'Friends',
      'Health',
      'Creativity',
      'Dreams',
      'Memories',
    ].includes(source.category)
  )
    throw new Error('An entry has a category that cannot be copied safely.')
  if (
    source.page_icon != null &&
    (typeof source.page_icon !== 'string' ||
      !supportedPageIcons.has(source.page_icon))
  )
    throw new Error('An entry has a page icon that cannot be copied safely.')
  if (
    source.cover_preset != null &&
    (typeof source.cover_preset !== 'string' ||
      !supportedCoverPresets.has(source.cover_preset))
  )
    throw new Error('An entry has a cover style that cannot be copied safely.')
  if (source.voice_notes?.length)
    throw new Error(
      'This local journal has voice attachments. They are kept safe here, but this version cannot copy those files to an account yet.',
    )
  if (source.writing_document) {
    validateDocument(source.writing_document)
    if (
      documentAssetIds(source.writing_document).length ||
      documentHasLinkedMedia(source.writing_document)
    )
      throw new Error(
        'This local journal has uploaded image or voice attachments. They are kept safe here, but this version cannot copy those files to an account yet.',
      )
  }
  if (source.music) validateMusic(source.music, true)
  if (source.voice_notes) validateVoiceNotes(source.voice_notes)
  return migrationDraft(source)
}

async function sourceHash(draft: Draft, secret: string) {
  if (!globalThis.crypto?.subtle)
    throw new Error(
      'Secure content verification is unavailable in this browser.',
    )
  const bytes = new TextEncoder().encode(draftFingerprint(draft))
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const digest = await crypto.subtle.sign('HMAC', key, bytes)
  return [...new Uint8Array(digest)]
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')
}

async function localEntryChanged(
  source: DeviceDraft,
  expectedHash: string,
  secret: string,
) {
  try {
    return (
      (await sourceHash(validateDeviceDraft(source), secret)) !== expectedHash
    )
  } catch {
    // A newly edited unsupported field is still a local edit. It must not
    // strand an already reserved snapshot or be copied over cloud content.
    return true
  }
}

function isApprovedSource(value: unknown): value is DeviceDraft {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const item = value as Partial<DeviceDraft>
  return (
    typeof item.id === 'string' &&
    isMediaId(item.id) &&
    typeof item.updated_at === 'string' &&
    Number.isFinite(Date.parse(item.updated_at)) &&
    (item.pinnedAt === undefined || item.pinnedAt === null || typeof item.pinnedAt === 'string') &&
    typeof item.title === 'string' &&
    typeof item.body === 'string' &&
    typeof item.entry_date === 'string' &&
    isCanonicalLocalDate(item.entry_date) &&
    (item.mood === null || typeof item.mood === 'string') &&
    typeof item.category === 'string' &&
    Array.isArray(item.tags) &&
    item.tags.every((tag) => typeof tag === 'string')
  )
}

function parseServerStatus(value: unknown): {
  state: 'eligible' | 'copying' | 'complete' | 'declined'
  expectedCount: number | null
  items: DeviceJournalMigrationItem[]
} {
  if (!value || typeof value !== 'object')
    throw new Error('Migration status is unavailable.')
  const raw = value as {
    state?: unknown
    expected_count?: unknown
    items?: unknown
  }
  if (
    !['eligible', 'copying', 'complete', 'declined'].includes(String(raw.state)) ||
    (raw.state === 'eligible' || raw.state === 'declined'
      ? raw.expected_count !== null
      : typeof raw.expected_count !== 'number') ||
    !Array.isArray(raw.items)
  )
    throw new Error('Migration status could not be verified.')
  const items = raw.items.map((item) => {
    if (!item || typeof item !== 'object')
      throw new Error('Migration status is invalid.')
    const row = item as Record<string, unknown>
    if (
      typeof row.source_entry_id !== 'string' ||
      typeof row.target_entry_id !== 'string' ||
      typeof row.source_hash !== 'string' ||
      (row.source_updated_at !== null &&
        typeof row.source_updated_at !== 'string') ||
      (row.source_pinned_at !== null &&
        typeof row.source_pinned_at !== 'string') ||
      typeof row.pinned !== 'boolean' ||
      typeof row.verified !== 'boolean'
    )
      throw new Error('Migration status is invalid.')
    return {
      sourceEntryId: row.source_entry_id,
      targetEntryId: row.target_entry_id,
      sourceHash: row.source_hash,
      sourceUpdatedAt: row.source_updated_at,
      sourcePinnedAt: row.source_pinned_at as string | null,
      pinned: row.pinned,
      verified: row.verified,
    }
  })
  return {
    state: raw.state as 'eligible' | 'copying' | 'complete' | 'declined',
    expectedCount:
      typeof raw.expected_count === 'number' ? raw.expected_count : null,
    items,
  }
}

function serverItems(items: DeviceJournalMigrationItem[]) {
  return items.map((item) => ({
    source_entry_id: item.sourceEntryId,
    target_entry_id: item.targetEntryId,
    source_hash: item.sourceHash,
    source_updated_at: item.sourceUpdatedAt,
    source_pinned_at: item.sourcePinnedAt,
    pinned: item.pinned,
  }))
}

function draftFromEntry(row: Awaited<ReturnType<typeof loadEntry>>): Draft {
  return {
    title: row.title,
    body: row.body,
    mood: row.mood,
    tags: [...row.tags],
    category: row.category,
    entry_date: row.entry_date,
    status: row.status,
    voice_notes: row.voice_notes ?? [],
    music: row.music ?? null,
    writing_document: row.writing_document ?? null,
    page_icon: row.page_icon ?? null,
    cover_preset: row.cover_preset ?? null,
  }
}

async function migrateLocked(
  client: SupabaseClient,
  accountId: string,
  requestedJournalId: string,
  onProgress?: (progress: DeviceJournalMigrationProgress) => void,
): Promise<DeviceJournalMigrationResult> {
  try {
    const identity = await ensureDeviceJournalIdentity()
    if (!identity.ok)
      return {
        ok: false,
        message:
          'Your local journal could not be read safely. Nothing was copied; your entries were left untouched.',
      }
    if (identity.id !== requestedJournalId)
      return {
        ok: false,
        message:
          'This browser journal identity changed. Nothing was copied; your local entries remain here.',
      }
    const saved = readLocalState()
    const snapshot = getDeviceDraftStorageSnapshot()
    if (
      snapshot.status !== 'valid' &&
      !(saved?.snapshot && saved.journalId === requestedJournalId)
    )
      return {
        ok: false,
        message:
          'The original local journal is not available in this browser. Open DearDaily on the device where you wrote it to continue.',
      }
    if (snapshot.drafts.length > MAX_ENTRIES)
      return {
        ok: false,
        message: `This copy has more than ${MAX_ENTRIES} entries. Nothing was copied; contact support for a safe transfer.`,
      }

    if (saved?.accountId && saved.accountId !== accountId)
      return {
        ok: false,
        message:
          'This journal copy is reserved for a different account. Your local originals remain available after signing out.',
      }

    let approvedSources: DeviceDraft[] = []
    if (saved?.journalId === requestedJournalId && saved.snapshot) {
      const rawSources = Object.values(saved.snapshot)
      if (
        !rawSources.length ||
        rawSources.length > MAX_ENTRIES ||
        rawSources.some((source) => !isApprovedSource(source)) ||
        new Set(rawSources.map((source) => (source as DeviceDraft).id)).size !==
          rawSources.length
      )
        return {
          ok: false,
          message:
            'The approved local snapshot is incomplete or invalid. Nothing else was copied; keep the original browser data and contact support.',
        }
      try {
        approvedSources = rawSources.map((source) => {
          const full = source as DeviceDraft
          validateDeviceDraft(full)
          return full
        })
      } catch (error) {
        return {
          ok: false,
          message:
            error instanceof Error
              ? `${error.message} The approved snapshot remains local and unchanged.`
              : 'The approved snapshot cannot be copied safely. It remains local and unchanged.',
        }
      }
      if (saved.expectedCount !== approvedSources.length)
        return {
          ok: false,
          message:
            'The approved entry count does not match its saved snapshot. Nothing was copied.',
        }
    }

    const statusResult = await client.rpc('device_journal_migration_status', {
      p_device_journal_id: requestedJournalId,
    })
    if (statusResult.error)
      return {
        ok: false,
        message:
          'This verified account has no approved copy request for this local journal, or the migration service is unavailable. Your local journal is unchanged.',
      }
    let remote = parseServerStatus(statusResult.data)
    if (remote.state === 'complete') {
      if (
        remote.expectedCount === null ||
        remote.items.length !== remote.expectedCount ||
        remote.items.some((item) => !item.verified)
      )
        return {
          ok: false,
          message:
            'The completed copy receipt is incomplete. No entries were changed; ask support to inspect the migration receipt before retrying.',
        }
      const sourceIds = new Set(remote.items.map((item) => item.sourceEntryId))
      let localEditsAfterSnapshot = 0
      for (const item of remote.items) {
        const current = snapshot.drafts.find(
          (draft) => draft.id === item.sourceEntryId,
        )
        if (!current) continue
        try {
          if (
            (await sourceHash(validateDeviceDraft(current), identity.key)) !==
            item.sourceHash
          )
            localEditsAfterSnapshot++
        } catch {
          localEditsAfterSnapshot++
        }
      }
      writeLocalState({
        version: 2,
        journalId: requestedJournalId,
        state: 'complete',
        accountId,
        expectedCount: remote.expectedCount ?? undefined,
        items: remote.items,
        copiedAt: new Date().toISOString(),
      })
      return {
        ok: true,
        copied: remote.expectedCount ?? remote.items.length,
        additionalLocal: snapshot.drafts.filter(
          (draft) => !sourceIds.has(draft.id),
        ).length,
        localEditsAfterSnapshot,
      }
    }

    if (remote.state === 'declined') {
      writeLocalState({ version: 2, journalId: requestedJournalId, state: 'declined' })
      return {
        ok: false,
        message:
          'This account chose to keep the journal on this device. It cannot be copied to a later account.',
      }
    }

    if (remote.state === 'eligible' && saved?.copyRequested !== true)
      return {
        ok: false,
        message:
          'This account did not approve copying the local journal. The browser originals remain independent.',
      }
    if (remote.state === 'eligible' && !approvedSources.length)
      return {
        ok: false,
        message:
          'The approved source snapshot is no longer available in this browser. Nothing was uploaded; keep the original browser data.',
      }

    const initialDrafts = new Map<string, Draft>(
      approvedSources.map((source) => [source.id, validateDeviceDraft(source)]),
    )
    if (remote.state === 'eligible') {
      const claim = await client.rpc('claim_device_journal_migration', {
        p_device_journal_id: requestedJournalId,
        p_expected_count: approvedSources.length,
      })
      if (claim.error)
        return {
          ok: false,
          message:
            'This verified account is not the first eligible account for this local journal, or the migration service is unavailable. No local entries were removed.',
        }
      const claimed = await client.rpc('device_journal_migration_status', {
        p_device_journal_id: requestedJournalId,
      })
      if (claimed.error)
        return {
          ok: false,
          message:
            'The account reservation could not be checked. Your local journal is unchanged.',
        }
      remote = parseServerStatus(claimed.data)
    }
    if (
      remote.state !== 'copying' ||
      remote.expectedCount === null ||
      remote.expectedCount < 1 ||
      remote.expectedCount > MAX_ENTRIES
    )
      return { ok: false, message: 'The account-bound migration reservation is invalid.' }
    if (saved?.accountId && saved.accountId !== accountId)
      return {
        ok: false,
        message:
          'This interrupted copy is reserved for a different account. The original local journal remains unchanged.',
      }
    if (approvedSources.length !== remote.expectedCount)
      return {
        ok: false,
        message:
          'The approved local snapshot does not match the server reservation. Nothing else was copied.',
      }

    let items = remote.items
    if (items.length && items.length !== remote.expectedCount)
      return {
        ok: false,
        message: 'The server migration manifest is incomplete or inconsistent.',
      }
    if (!items.length) {
      items = await Promise.all(
        approvedSources.map(async (source) => ({
          sourceEntryId: source.id,
          targetEntryId: crypto.randomUUID(),
          sourceHash: await sourceHash(initialDrafts.get(source.id)!, identity.key),
          sourceUpdatedAt: source.updated_at,
          sourcePinnedAt: source.pinnedAt ?? null,
          pinned: Boolean(source.pinnedAt),
          verified: false,
        })),
      )
    } else {
      const approvedIds = new Set(approvedSources.map((source) => source.id))
      if (items.some((item) => !approvedIds.has(item.sourceEntryId)))
        return {
          ok: false,
          message:
            'The saved local snapshot does not contain every server-reserved source entry. Nothing was overwritten.',
        }
    }
    if (
      !writeLocalState({
        version: 2,
        journalId: requestedJournalId,
        state: 'copying',
        copyRequested: true,
        accountId,
        expectedCount: remote.expectedCount,
        items,
        snapshot: Object.fromEntries(approvedSources.map((source) => [source.id, source])),
      })
    )
      return {
        ok: false,
        message:
          'Browser storage could not save the account-bound retry receipt. No entries were uploaded.',
      }

    if (!remote.items.length) {
      const reserved = await client.rpc('reserve_device_journal_migration_items', {
        p_device_journal_id: requestedJournalId,
        p_items: serverItems(items),
      })
      if (reserved.error)
        return {
          ok: false,
          message:
            'The private migration plan could not be reserved. The local journal is unchanged.',
        }
    }
    const latest = await client.rpc('device_journal_migration_status', {
      p_device_journal_id: requestedJournalId,
    })
    if (latest.error)
      return { ok: false, message: 'The reserved migration plan could not be verified.' }
    const plan = parseServerStatus(latest.data)
    if (
      plan.state !== 'copying' ||
      plan.expectedCount !== approvedSources.length ||
      plan.items.length !== plan.expectedCount
    )
      return {
        ok: false,
        message:
          'The private migration plan is incomplete. Your local journal remains unchanged; retry the same account-bound copy.',
      }
    const sourceById = new Map(approvedSources.map((source) => [source.id, source]))
    let copied = 0
    const orderedItems = [...plan.items].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
      if (a.pinned && b.pinned)
        return (a.sourcePinnedAt ?? '').localeCompare(b.sourcePinnedAt ?? '')
      return (a.sourceUpdatedAt ?? '').localeCompare(b.sourceUpdatedAt ?? '')
    })
    for (const item of orderedItems) {
      const source = sourceById.get(item.sourceEntryId)
      if (!source)
        return {
          ok: false,
          message:
            'An approved source entry is missing. Existing local and cloud entries were left unchanged.',
        }
      const draft = validateDeviceDraft(source)
      if ((await sourceHash(draft, identity.key)) !== item.sourceHash)
        return {
          ok: false,
          message:
            'An approved source snapshot failed integrity verification. Nothing was overwritten; keep the local original.',
        }
      if (item.verified) {
        copied++
        onProgress?.({ completed: copied, total: plan.expectedCount })
        continue
      }
      const inserted = await saveEntry(
        client,
        accountId,
        item.targetEntryId,
        draft,
        null,
        { preserveEmptyTitle: true },
      )
      const reread = await loadEntry(client, accountId, item.targetEntryId)
      if (
        inserted.id !== item.targetEntryId ||
        draftFingerprint(draftFromEntry(reread)) !== draftFingerprint(draft)
      )
        return {
          ok: false,
          message:
            'A cloud copy failed content verification. The local original is safe; retry will check the same target.',
        }
      if (item.pinned) {
        const result = await client.rpc('set_journal_pin', {
          target: item.targetEntryId,
          pinned: true,
        })
        if (result.error)
          return {
            ok: false,
            message:
              'The entry content was copied, but its pin could not be preserved. The migration remains resumable and the local original is safe.',
          }
      }
      const marked = await client.rpc('verify_device_journal_migration_item', {
        p_device_journal_id: requestedJournalId,
        p_source_entry_id: item.sourceEntryId,
      })
      if (marked.error)
        return {
          ok: false,
          message:
            'The server could not confirm a copied entry. The local original remains; retry is safe.',
        }
      copied++
      onProgress?.({ completed: copied, total: plan.expectedCount })
    }

    const finished = await client.rpc('finish_device_journal_migration', {
      p_device_journal_id: requestedJournalId,
    })
    const receipt = finished.data as { state?: unknown; copied?: unknown } | null
    if (finished.error || receipt?.state !== 'complete' || receipt.copied !== plan.expectedCount)
      return {
        ok: false,
        message:
          'The server has not confirmed every copied entry. The local journal is unchanged; retry to resume.',
      }
    const allVerified = plan.items.map((item) => ({ ...item, verified: true }))
    if (
      !writeLocalState({
        version: 2,
        journalId: requestedJournalId,
        state: 'complete',
        accountId,
        expectedCount: plan.expectedCount,
        items: allVerified,
        copiedAt: new Date().toISOString(),
      })
    )
      return {
        ok: false,
        message:
          'The cloud copy is complete, but this browser could not save the receipt. The server prevents duplicate imports and your local originals remain.',
      }
    const copiedIds = new Set(allVerified.map((item) => item.sourceEntryId))
    const latestLocalDrafts = getDeviceDraftStorageSnapshot().drafts
    let localEditsAfterSnapshot = 0
    for (const item of allVerified) {
      const current = latestLocalDrafts.find((draft) => draft.id === item.sourceEntryId)
      if (current && (await localEntryChanged(current, item.sourceHash, identity.key)))
        localEditsAfterSnapshot++
    }
    return {
      ok: true,
      copied: plan.expectedCount,
      additionalLocal: latestLocalDrafts.filter(
        (draft) => !copiedIds.has(draft.id),
      ).length,
      localEditsAfterSnapshot,
    }
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? `${error.message} The browser-local journal was not deleted.`
          : 'The copy could not be confirmed. The browser-local journal was not deleted.',
    }
  }
}

export async function copyDeviceJournalToAccount(
  client: SupabaseClient,
  accountId: string,
  requestedJournalId: string,
  onProgress?: (progress: DeviceJournalMigrationProgress) => void,
): Promise<DeviceJournalMigrationResult> {
  if (typeof navigator === 'undefined' || !navigator.locks?.request)
    return Promise.resolve({
      ok: false,
      message:
        'This browser cannot safely coordinate the copy across open tabs. Your local journal is unchanged.',
    })
  return navigator.locks
    .request(
      MUTATION_LOCK,
      { mode: 'exclusive' },
      () => migrateLocked(client, accountId, requestedJournalId, onProgress),
    )
    .catch(() => ({
      ok: false as const,
      message:
        'The browser could not safely coordinate this copy. Your local journal is unchanged.',
    }))
}

export function currentDeviceJournalId() {
  return readDeviceJournalIdentity()
}

/** Read-only recovery check; it never reserves or starts a migration. */
export async function approvedDeviceJournalMigrationAvailable(
  client: SupabaseClient,
  journalId: string,
) {
  try {
    const result = await client.rpc('device_journal_migration_status', {
      p_device_journal_id: journalId,
    })
    if (result.error || !result.data || typeof result.data !== 'object') return false
    const state = (result.data as { state?: unknown }).state
    return state === 'eligible' || state === 'copying'
  } catch {
    return false
  }
}

export async function confirmDeclinedDeviceJournalSignup(
  client: SupabaseClient,
  accountId: string,
  journalId: string,
) {
  const local = readLocalState()
  if (
    local?.journalId !== journalId ||
    local.copyRequested !== false ||
    local.state !== 'signup-pending'
  )
    return false
  try {
    const result = await client.rpc('device_journal_migration_status', {
      p_device_journal_id: journalId,
    })
    if (result.error || !result.data || typeof result.data !== 'object') return false
    const status = result.data as { state?: unknown; account_id?: unknown }
    if (status.state !== 'declined' || status.account_id !== accountId) return false
    return writeLocalState({ version: 2, journalId, state: 'declined' })
  } catch {
    return false
  }
}
