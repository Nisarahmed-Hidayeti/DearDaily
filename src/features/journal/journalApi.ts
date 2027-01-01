import {
  voiceNotesEnabled,
  validateVoiceNotes,
  type VoiceNote,
} from '../audio/audio'
import { preparePublicVoice, cleanVoice } from '../audio/audioApi'
import {
  documentAssetIds,
  preparePublicPhotos,
  cleanQueuedPhotos,
} from '../media/mediaApi'
import {
  persistentMusicEnabled,
  musicFields,
  publicMusic,
  validateMusic,
  type PrivateMusic,
  type StoryMusic,
} from '../music/music'
import {
  validateDocument,
  publicWritingDocument,
} from '../rich-editor/document'
import { communityEnabled, storyFields } from '../community/communityApi'
import type { StoryMetadata } from '../community/communityApi'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Mood } from '../../data/demo'
import type { WritingDocument, CoverPreset } from '../rich-editor/document'
import { richEditorEnabled, richPublicFields } from '../rich-editor/config'
import { formatLocalDate, parseLocalDate } from '../../lib/dates'

export const journalEnabled = import.meta.env.VITE_ENABLE_JOURNALS === 'true'
export const journalEntriesChangedEvent = 'deardaily:journal-entries'
export interface Draft {
  voice_notes?: VoiceNote[]
  music?: PrivateMusic | null
  writing_document?: WritingDocument | null
  page_icon?: string | null
  cover_preset?: CoverPreset | null
  title: string
  body: string
  mood: Mood | null
  tags: string[]
  category: string
  entry_date: string
  status: 'draft' | 'saved'
}
export interface JournalEntry extends Draft {
  id: string
  user_id: string
  version: number
  created_at: string
  updated_at: string
}
export interface PublicStory {
  pinned_at?: string | null
  voice_notes?: VoiceNote[]
  music?: StoryMusic | null
  writing_document?: WritingDocument | null
  page_icon?: string | null
  cover_preset?: CoverPreset | null
  id: string
  title: string
  body: string
  published_at: string
}
export const publicFields: string =
  'id,title,body,published_at' +
  richPublicFields +
  musicFields +
  (voiceNotesEnabled ? ',voice_notes' : '')
const readableFields: string = communityEnabled ? storyFields : publicFields
export function localDay(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
export function entryTitle(title: string, entryDate: string): string {
  return title.trim() || formatLocalDate(parseLocalDate(entryDate))
}
export function publicStoryTitle(
  privateTitle: string,
  entryDate: string,
  previousPublicTitle?: string,
): string {
  if (previousPublicTitle) return previousPublicTitle
  const title = privateTitle.trim()
  return !title || title === entryTitle('', entryDate)
    ? 'Untitled story'
    : title
}
export function newDraft(): Draft {
  const entry_date = localDay()
  return {
    ...(voiceNotesEnabled ? { voice_notes: [] } : {}),
    ...(persistentMusicEnabled ? { music: null } : {}),
    ...(richEditorEnabled
      ? { writing_document: null, page_icon: null, cover_preset: null }
      : {}),
    title: '',
    body: '',
    mood: null,
    tags: [],
    category: 'Personal',
    entry_date,
    status: 'saved',
  }
}
export function draftOf(row: Draft): Draft {
  return {
    ...(voiceNotesEnabled ? { voice_notes: row.voice_notes ?? [] } : {}),
    ...(persistentMusicEnabled ? { music: row.music ?? null } : {}),
    ...(richEditorEnabled
      ? {
          writing_document: row.writing_document ?? null,
          page_icon: row.page_icon ?? null,
          cover_preset: row.cover_preset ?? null,
        }
      : row.writing_document?.publication
        ? { writing_document: row.writing_document }
        : {}),
    title: row.title,
    body: row.body,
    mood: row.mood,
    tags: row.tags,
    category: row.category,
    entry_date: row.entry_date,
    status: row.status,
  }
}
export async function loadEntry(
  client: SupabaseClient,
  userId: string,
  id: string,
) {
  const { data, error } = await client
    .from('journal_entries')
    .select('*')
    .eq('user_id', userId)
    .eq('id', id)
    .single()
  if (error || !data) throw new Error('Entry unavailable')
  return data as JournalEntry
}
export class JournalSaveError extends Error {
  readonly kind: 'retryable' | 'conflict' | 'auth' | 'failed'

  constructor(kind: JournalSaveError['kind']) {
    super(
      {
        retryable:
          'Cloud save not confirmed. Your latest edits can be retried.',
        conflict:
          'The cloud entry may have changed. Keep your recovery copy and reload before saving again.',
        auth: 'Sign in again to save your changes to the cloud.',
        failed: 'Cloud save not confirmed. Keep or export your recovery copy.',
      }[kind],
    )
    this.kind = kind
  }
}

export async function saveEntry(
  client: SupabaseClient,
  userId: string,
  id: string,
  draft: Draft,
  version: number | null,
) {
  // The date is a display placeholder only. Keep intentionally empty titles
  // empty in storage so migration and later edits remain lossless.
  const savedDraft = { ...draft }
  if (draft.voice_notes) validateVoiceNotes(draft.voice_notes)
  if (draft.music) validateMusic(draft.music, true)
  const query =
    version === null
      ? client
          .from('journal_entries')
          .insert({ ...savedDraft, id, user_id: userId })
      : client
          .from('journal_entries')
          .update(savedDraft)
          .eq('id', id)
          .eq('user_id', userId)
          .eq('version', version)
  const { data, error, status } = await query.select('*').single()
  if (error || !data) {
    if (status === 401 || status === 403) throw new JournalSaveError('auth')
    if (error?.code === 'PGRST116' || error?.code === '23505') {
      // A response can be lost after the preceding save committed. Read back
      // exactly one expected revision before treating it as our confirmed save.
      const current = await loadEntry(client, userId, id).catch(() => null)
      if (current?.version === (version ?? 0) + 1) {
        const fields = Object.keys(savedDraft) as (keyof Draft)[]
        const submitted = fields.filter((key) => savedDraft[key] !== undefined)
        const select = (source: Draft) =>
          Object.fromEntries(submitted.map((key) => [key, source[key]]))
        if (
          draftFingerprint(select(current)) ===
          draftFingerprint(select(savedDraft))
        )
          return current
      }
      throw new JournalSaveError('conflict')
    }
    if (status === 0 || status === 408 || status === 429 || status >= 500)
      throw new JournalSaveError('retryable')
    throw new JournalSaveError('failed')
  }
  return data as JournalEntry
}
export async function removeEntry(
  client: SupabaseClient,
  userId: string,
  id: string,
  version: number,
) {
  const { data, error } = await client
    .from('journal_entries')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .eq('version', version)
    .select('id')
    .single()
  if (error || data?.id !== id) throw new Error('Delete not confirmed')
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(journalEntriesChangedEvent))
    window.dispatchEvent(new Event('deardaily:public-stories'))
  }
  // Deleting the entry queues exact private/public objects; never prune unrelated drafts.
  if (voiceNotesEnabled) void cleanVoice(client).catch(() => {})
  await cleanQueuedPhotos(client).catch(() => {})
}
export async function listEntries(
  client: SupabaseClient,
  userId: string,
  signal?: AbortSignal,
) {
  const rows: JournalEntry[] = []
  let after: string | undefined
  for (;;) {
    signal?.throwIfAborted()
    let query = client
      .from('journal_entries')
      .select('*')
      .eq('user_id', userId)
      .order('id')
      .limit(100)
    if (after) query = query.gt('id', after)
    if (signal) query = query.abortSignal(signal)
    const { data, error } = await query
    if (error) throw new Error('Entries unavailable')
    const page = data as JournalEntry[]
    rows.push(...page)
    if (page.length < 100) break
    after = page[page.length - 1].id
  }
  return rows.sort(
    (a, b) =>
      b.entry_date.localeCompare(a.entry_date) ||
      b.updated_at.localeCompare(a.updated_at),
  )
}
export type EntrySummary = Pick<
  JournalEntry,
  | 'id'
  | 'title'
  | 'body'
  | 'entry_date'
  | 'updated_at'
  | 'status'
  | 'tags'
  | 'mood'
  | 'writing_document'
  | 'page_icon'
  | 'cover_preset'
> & { pinned_at?: string | null }

export type RecentJournalEntry = Pick<
  JournalEntry,
  'id' | 'title' | 'body' | 'entry_date' | 'updated_at'
>

export type JournalCursor = Pick<
  EntrySummary,
  'id' | 'title' | 'entry_date' | 'updated_at' | 'pinned_at'
>

export async function readJournalPage(
  client: SupabaseClient,
  filters: {
    search: string
    mood: string | null
    date: string | null
    order: string
    after: JournalCursor | null
    signal?: AbortSignal
  },
) {
  const { after } = filters
  const query = client.rpc('private_journal_page_after_v3', {
    search_text: filters.search,
    mood_filter: filters.mood,
    date_filter: filters.date,
    ordering: filters.order,
    after_id: after?.id ?? null,
    after_title: after?.title ?? null,
    after_date: after?.entry_date ?? null,
    after_updated_at: after?.updated_at ?? null,
    after_pin: after?.pinned_at ?? null,
  })
  const { data, error } = await (filters.signal ? query.abortSignal(filters.signal) : query)
  if (error || !Array.isArray(data)) throw new Error('Entries unavailable')
  const summaries = data as (Omit<EntrySummary, 'writing_document' | 'tags'> & {
    cover?: WritingDocument['page']
    icon?: string
  })[]
  const rows: EntrySummary[] = summaries
    .slice(0, 24)
    .map(({ cover, icon, ...entry }) => ({
      ...entry,
      tags: [],
      writing_document:
        cover || icon
          ? {
              version: 1,
              content: { type: 'doc' },
              page: cover ?? undefined,
              icon: icon ?? undefined,
            }
          : null,
    }))
  const last = rows.at(-1)
  const next =
    summaries.length > 24 && last
      ? {
          id: last.id,
          title: last.title,
          entry_date: last.entry_date,
          updated_at: last.updated_at,
          pinned_at: last.pinned_at,
        }
      : null
  return { rows, next }
}

/** Return the saved page most recently edited, even when its entry date is older. */
export async function readMostRecentlyUpdatedEntry(
  client: SupabaseClient,
  userId: string,
): Promise<RecentJournalEntry | null> {
  const { data, error } = await client
    .from('journal_entries')
    .select('id,title,body,entry_date,updated_at')
    .eq('user_id', userId)
    .eq('status', 'saved')
    .order('updated_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new Error('Entries unavailable')
  return (data as RecentJournalEntry | null) ?? null
}

export type HomeJournalPreview = Pick<
  EntrySummary,
  'id' | 'title' | 'entry_date'
> &
  Partial<Pick<EntrySummary, 'updated_at' | 'cover_preset'>> & {
    cover?: WritingDocument['page'] | null
    icon?: string | null
  }

export async function readRecentHomeEntries(
  client: SupabaseClient,
  userId: string,
): Promise<HomeJournalPreview[]> {
  const { data, error } = await client
    .from('journal_entries')
    .select(
      'id,title,entry_date,updated_at,cover:writing_document->page,icon:writing_document->>icon,cover_preset',
    )
    .eq('user_id', userId)
    .eq('status', 'saved')
    .order('updated_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(3)
  if (error || !Array.isArray(data)) throw new Error('Entries unavailable')
  return data as HomeJournalPreview[]
}

/** Private Home previews contain metadata and cover references only. */
export async function readHomeMemoryCandidates(
  client: SupabaseClient,
  today: string,
  seed: string,
): Promise<HomeJournalPreview[]> {
  const { data, error } = await client.rpc('dd_home_memory_candidates', {
    p_today: today,
    p_seed: seed,
    p_limit: 80,
  })
  if (error || !Array.isArray(data))
    throw new Error('Memory previews unavailable')
  return data.map((item) => {
    const row = item as HomeJournalPreview
    return { ...row, icon: row.icon ?? null, cover: row.cover ?? null }
  })
}

export async function readHomePublishedStories(
  client: SupabaseClient,
  userId: string,
): Promise<Array<HomeJournalPreview & { published_at: string }>> {
  const { data, error } = await client
    .from('public_stories')
    .select('id,title,published_at,cover:writing_document->page,cover_preset')
    .eq('user_id', userId)
    .order('published_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(3)
  if (error || !Array.isArray(data))
    throw new Error('Published stories unavailable')
  return data.map((item) => {
    const row = item as HomeJournalPreview & { published_at: string }
    return {
      id: row.id,
      title: row.title,
      entry_date: row.published_at.slice(0, 10),
      updated_at: row.published_at,
      published_at: row.published_at,
      cover: row.cover ?? null,
      cover_preset: row.cover_preset ?? null,
    }
  })
}

export async function readHomeOnThisDayEntry(
  client: SupabaseClient,
  userId: string,
  today = localDay(),
): Promise<HomeJournalPreview | null> {
  const [yearPart, monthPart, dayPart] = today.split('-')
  const currentYear = Number(yearPart)
  const month = Number(monthPart)
  const day = Number(dayPart)
  if (
    !Number.isInteger(currentYear) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day)
  )
    return null

  const { data: earliest, error: earliestError } = await client
    .from('journal_entries')
    .select('entry_date')
    .eq('user_id', userId)
    .eq('status', 'saved')
    .order('entry_date', { ascending: true })
    .limit(1)
    .maybeSingle()
  if (earliestError) throw new Error('Entries unavailable')
  if (!earliest?.entry_date) return null

  const earliestYear = Number(String(earliest.entry_date).slice(0, 4))
  let year = currentYear - 1
  while (year >= earliestYear) {
    const dates: string[] = []
    while (year >= earliestYear && dates.length < 96) {
      const candidate = new Date(0)
      candidate.setUTCHours(0, 0, 0, 0)
      candidate.setUTCFullYear(year, month - 1, day)
      if (
        candidate.getUTCFullYear() === year &&
        candidate.getUTCMonth() === month - 1 &&
        candidate.getUTCDate() === day
      ) {
        dates.push(
          String(year).padStart(4, '0') +
            '-' +
            String(month).padStart(2, '0') +
            '-' +
            String(day).padStart(2, '0'),
        )
      }
      year -= 1
    }
    if (!dates.length) continue

    const { data, error } = await client
      .from('journal_entries')
      .select('id,title,entry_date')
      .eq('user_id', userId)
      .eq('status', 'saved')
      .in('entry_date', dates)
      .order('entry_date', { ascending: false })
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) throw new Error('Entries unavailable')
    if (data) return data as HomeJournalPreview
  }
  return null
}

export async function readJournalOverview(
  client: SupabaseClient,
  start: string,
  end: string,
) {
  const { data, error } = await client.rpc('private_journal_overview', {
    activity_start: start,
    activity_end: end,
  })
  if (error || !data) throw new Error('Journal totals unavailable')
  return data as {
    total: number
    words: number
    activity: Record<string, number>
  }
}
export async function readJournalStreak(
  client: SupabaseClient,
  today: string = localDay(),
): Promise<number> {
  const { data, error } = await client.rpc('private_journal_streak', {
    p_today: today,
  })
  if (
    error ||
    typeof data !== 'number' ||
    !Number.isInteger(data) ||
    data < 0
  )
    throw new Error('Journal streak unavailable')
  return data
}
export async function readStories(client: SupabaseClient, id?: string, signal?: AbortSignal) {
  let query = client
    .from('public_stories')
    .select(readableFields)
    .order('published_at', { ascending: false })
    .limit(100)
  if (id) query = query.eq('id', id)
  if (signal) query = query.abortSignal(signal)
  const { data, error } = await query.returns<PublicStory[]>()
  if (error) throw new Error('Public stories unavailable')
  return data as PublicStory[]
}
export async function publishStory(
  client: SupabaseClient,
  userId: string,
  entry: JournalEntry,
  exists: boolean,
  metadata?: StoryMetadata,
) {
  let previousPublicTitle: string | undefined
  if (exists) {
    const { data, error } = await client
      .from('public_stories')
      .select('title')
      .eq('id', entry.id)
      .maybeSingle()
    if (error || !data?.title) throw new Error('Published story unavailable')
    previousPublicTitle = data.title
  }
  const publicDocument = documentAssetIds(entry.writing_document).length
    ? validateDocument(
        await preparePublicPhotos(client, entry.id, entry.version),
      )
    : entry.writing_document
  const expectedVoiceCount =
    metadata?.share_voice_notes === false
      ? 0
      : (entry.voice_notes ?? []).filter((note) => note.share === true).length
  const voiceCopies =
    voiceNotesEnabled && expectedVoiceCount > 0
      ? await preparePublicVoice(client, entry.id, entry.version)
      : []
  if (
    voiceNotesEnabled &&
    (voiceCopies.length !== expectedVoiceCount ||
      (metadata?.share_voice_notes === true &&
        expectedVoiceCount !== (entry.voice_notes?.length ?? 0)))
  )
    throw new Error(
      'Voice notes could not be copied. Your public story was not changed.',
    )
  const fields = {
    ...(voiceNotesEnabled ? { voice_notes: voiceCopies } : {}),
    ...(persistentMusicEnabled ? { music: publicMusic(entry.music) } : {}),
    title: publicStoryTitle(entry.title, entry.entry_date, previousPublicTitle),
    body: entry.body,
    ...(richEditorEnabled
      ? {
          writing_document: publicDocument
            ? publicWritingDocument(publicDocument)
            : null,
          page_icon: entry.page_icon ?? null,
          cover_preset: entry.cover_preset ?? null,
        }
      : {}),
    ...(communityEnabled && metadata
      ? Object.fromEntries(
          Object.entries(metadata).filter(
            ([key]) => key !== 'share_voice_notes' && key !== 'share_mood',
          ),
        )
      : {}),
    ...(communityEnabled
      ? { public_mood: metadata?.share_mood === true ? entry.mood : null }
      : {}),
  }
  const query = exists
    ? client.from('public_stories').update(fields).eq('id', entry.id)
    : client
        .from('public_stories')
        .insert({ ...fields, id: entry.id, user_id: userId })
  const { data, error } = await query
    .select(readableFields)
    .returns<PublicStory[]>()
    .single()
  if (error || data?.id !== entry.id)
    throw new Error('Publication not confirmed')
  if (voiceNotesEnabled) void cleanVoice(client).catch(() => {})
  void cleanQueuedPhotos(client).catch(() => {})
  return data as PublicStory
}
export async function unpublishStory(client: SupabaseClient, id: string) {
  const { data, error } = await client
    .from('public_stories')
    .delete()
    .eq('id', id)
    .select('id')
    .single()
  if (error || data?.id !== id) throw new Error('Unpublish not confirmed')
  if (voiceNotesEnabled) void cleanVoice(client).catch(() => {})
  void cleanQueuedPhotos(client).catch(() => {})
}
export function exportMarkdown(draft: Draft, publicOnly = false) {
  const text =
    `# ${entryTitle(draft.title, draft.entry_date)}\n\n${draft.body}\n` +
    (publicOnly
      ? ''
      : `\n---\nDate: ${draft.entry_date}\n${draft.mood ? `Mood: ${draft.mood}\n` : ''}Category: ${draft.category}\nTags: ${draft.tags.join(', ')}\n`)
  const url = URL.createObjectURL(
    new Blob([text], { type: 'text/markdown;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = publicOnly
    ? 'deardaily-story-for-review.md'
    : 'deardaily-private-entry.md'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** JSONB reorders object keys; object ordering must never trigger another save. */
export function draftFingerprint(draft: Partial<Draft>): string {
  return JSON.stringify(draft, (_key, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([a], [b]) => a.localeCompare(b)),
        )
      : value,
  )
}
