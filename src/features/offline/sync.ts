import {
  createClient,
  type Session,
  type SupabaseClient,
} from '@supabase/supabase-js'
import { documentAssetIds } from '../media/mediaApi'
import { authConfig } from '../../lib/supabase/client'
import { createUuid } from '../../lib/uuid'
import {
  draftFingerprint,
  draftOf,
  JournalSaveError,
  saveEntry,
  type JournalEntry,
} from '../journal/journalApi'
import {
  DeviceEntryChanged,
  markDownloadComplete,
  type EntryCopy,
  type OfflineJournal,
} from './database'

export async function verifiedAccountClient(
  client: SupabaseClient,
  session: Session,
  account: string,
  signal: AbortSignal,
) {
  if (!authConfig || account !== session.user.id)
    throw new Error('Sign in to this journal to connect.')
  const { data, error } = await client.auth.getUser(session.access_token)
  signal.throwIfAborted()
  if (error || data.user?.id !== account)
    throw new Error('Could not verify this journal’s account.')
  // Pin the bearer to the verified account throughout this operation, even if
  // another tab changes the shared Supabase session during a request.
  return createClient(authConfig.url, authConfig.key, {
    accessToken: async () => session.access_token,
    global: {
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          signal: AbortSignal.any([
            signal,
            AbortSignal.timeout(20_000),
            ...(init?.signal ? [init.signal] : []),
          ]),
        }),
    },
  })
}

function fromServer(
  row: JournalEntry & { pinned_at?: string | null },
): EntryCopy {
  return {
    draft: draftOf(row),
    version: row.version,
    pinnedAt: row.pinned_at,
    dirty: false,
    pending: null,
  }
}

export async function downloadJournal(
  vault: OfflineJournal,
  client: SupabaseClient,
  signal: AbortSignal,
) {
  const previous = await vault.list()
  const seen = new Set<string>()
  let cursor: string | undefined
  for (;;) {
    signal.throwIfAborted()
    let query = client
      .from('journal_entries')
      .select('*')
      .eq('user_id', vault.account)
      .order('id')
      .limit(100)
    if (cursor) query = query.gt('id', cursor)
    const { data, error } = await query
    if (error)
      throw new Error(
        'Could not download the journal. Retry to finish the download.',
      )
    const page = data as JournalEntry[]
    for (const row of page) {
      signal.throwIfAborted()
      if (row.user_id !== vault.account)
        throw new Error('Journal account mismatch.')
      seen.add(row.id)
      const local = await vault.read(row.id)
      if (
        local?.copy.dirty ||
        local?.copy.pending ||
        local?.copy.conflict ||
        local?.copy.version === row.version
      )
        continue
      try {
        await vault.write(row.id, fromServer(row), local?.stamp)
      } catch (error) {
        if (!(error instanceof DeviceEntryChanged)) throw error
      }
    }
    if (page.length < 100) break
    cursor = page[page.length - 1].id
  }
  for (const { id, stamp, copy } of previous) {
    signal.throwIfAborted()
    if (seen.has(id) || copy.dirty || copy.pending || copy.conflict) continue
    try {
      await vault.removeEntry(id, stamp)
    } catch (error) {
      if (!(error instanceof DeviceEntryChanged)) throw error
    }
  }
  const mediaInUse = new Set<string>()
  for (const { copy } of await vault.list()) {
    for (const id of documentAssetIds(copy.draft.writing_document))
      mediaInUse.add(id)
    for (const note of copy.draft.voice_notes ?? []) mediaInUse.add(note.id)
  }
  for (const id of await vault.listMediaIds()) {
    signal.throwIfAborted()
    if (!mediaInUse.has(id)) await vault.removeMedia(id)
  }
  await markDownloadComplete(vault.account, vault.vaultId)
}

async function synchronize(
  vault: OfflineJournal,
  client: SupabaseClient,
  signal: AbortSignal,
) {
  for (const entry of await vault.list()) {
    signal.throwIfAborted()
    if (!entry.copy.dirty || entry.copy.conflict) continue
    const pending = entry.copy.pending ?? {
      id: createUuid(),
      expectedVersion: entry.copy.version,
      draft: entry.copy.draft,
    }
    if (!entry.copy.pending) {
      try {
        await vault.write(entry.id, { ...entry.copy, pending }, entry.stamp)
      } catch (error) {
        if (error instanceof DeviceEntryChanged) continue
        throw error
      }
    }
    signal.throwIfAborted()
    let result: JournalEntry | null
    let conflict = false
    try {
      result = await saveEntry(
        client,
        vault.account,
        entry.id,
        pending.draft,
        pending.expectedVersion,
      )
    } catch (error) {
      if (!(error instanceof JournalSaveError) || error.kind !== 'conflict')
        throw error
      const { data, error: readError } = await client
        .from('journal_entries')
        .select('*')
        .eq('id', entry.id)
        .eq('user_id', vault.account)
        .maybeSingle()
      if (readError)
        throw new Error('Could not verify the cloud version.', {
          cause: error,
        })
      result = data as JournalEntry | null
      conflict = true
    }
    // Acknowledging the immutable request must preserve any edits made in flight.
    for (;;) {
      signal.throwIfAborted()
      const current = await vault.read(entry.id)
      if (!current || current.copy.pending?.id !== pending.id) break
      const same =
        draftFingerprint(current.copy.draft) === draftFingerprint(pending.draft)
      const next: EntryCopy = conflict
        ? { ...current.copy, pending: null, conflict: { server: result } }
        : {
            ...current.copy,
            draft: same ? draftOf(result!) : current.copy.draft,
            version: result!.version,
            dirty: !same,
            pending: null,
          }
      try {
        await vault.write(entry.id, next, current.stamp)
        break
      } catch (error) {
        if (!(error instanceof DeviceEntryChanged)) throw error
      }
    }
  }
}

export async function syncJournal(
  vault: OfflineJournal,
  client: SupabaseClient,
  signal: AbortSignal,
) {
  const sync = () => synchronize(vault, client, signal)
  if (navigator.locks) {
    await navigator.locks.request(
      'deardaily-sync/' + vault.account,
      { signal },
      sync,
    )
  } else {
    // IndexedDB compare-and-swap and the server's revision check still guard
    // the operation if multiple workers submit the same immutable request.
    await sync()
  }
}

export async function downloadJournalMedia(
  vault: OfflineJournal,
  client: SupabaseClient,
  signal: AbortSignal,
) {
  const entries = await vault.list()
  const media = new Map<string, 'photo' | 'audio'>()
  for (const { copy } of entries) {
    for (const id of documentAssetIds(copy.draft.writing_document))
      media.set(id, 'photo')
    for (const { id } of copy.draft.voice_notes ?? []) media.set(id, 'audio')
  }
  const { readBackupMedia } = await import('../community/portableBackup')
  for (const [id, kind] of media) {
    signal.throwIfAborted()
    if (await vault.readMedia(id)) continue
    const blob = await readBackupMedia(
      client,
      { id, kind, visibility: 'private', path: id },
      AbortSignal.any([signal, AbortSignal.timeout(25_000)]),
    )
    await vault.storeMedia(id, blob)
  }
  return media.size
}
