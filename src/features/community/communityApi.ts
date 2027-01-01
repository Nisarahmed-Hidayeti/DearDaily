import { liveRhythmEnabled } from './liveRhythm'
import { publicRhythmEnabled, type RhythmSnapshot } from './publicRhythm'
import { studioPolishEnabled } from '../rich-editor/studioPolish'
import { validateProfilePanel, type ProfilePanel } from './profilePanel'
import { publicCategories } from '../journal/publicationPlan'
import { voiceNotesEnabled } from '../audio/audio'
import { publicStreaksEnabled } from './publicStreakConfig'
import { musicFields } from '../music/music'
import { appearanceEnabled } from '../appearance/appearance'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { PublicStory } from '../journal/journalApi'
import { richPublicFields } from '../rich-editor/config'
import type { Mood } from '../journal/entryMetadata'
export const communityEnabled = import.meta.env.VITE_ENABLE_COMMUNITY === 'true'
export const categories = publicCategories
export const avatars: Record<string, string> = {
  leaf: '❧',
  moon: '☾',
  sun: '☀',
  book: '▤',
}
export interface PublicProfile {
  public_panel?: ProfilePanel

  public_activity_live?: boolean
  public_rhythm?: RhythmSnapshot | null
  public_streak?: number | null
  stories_collapsed?: boolean
  cover_id?: string | null
  username: string
  display_name: string
  bio: string
  avatar: string
  visible: boolean
  joined_month: string | null
}
export interface StoryMetadata {
  public_mood?: Mood | null
  share_mood?: boolean
  public_username: string | null
  public_category: string
  public_tags: string[]
  share_voice_notes?: boolean
}
export type CommunityStory = PublicStory & Partial<StoryMetadata>
export interface StoryCursor {
  id: string
  published_at: string
}
export interface PublicStoryFilterRecord extends StoryDiscoveryCandidate {
  public_mood?: Mood | null
  public_page?: { media?: unknown[]; cover?: unknown } | null
  voice_notes?: Array<{ share?: boolean }>
}
export const profileFields =
  'username,display_name,bio,avatar,visible,joined_month' +
  (appearanceEnabled ? ',cover_id' : '') +
  (publicStreaksEnabled ? ',public_streak' : '') +
  (publicRhythmEnabled ? ',public_rhythm' : '') +
  (liveRhythmEnabled ? ',public_activity_live' : '') +
  ',stories_collapsed' +
  (studioPolishEnabled ? ',public_panel' : '')
export const storyFields: string =
  'id,title,body,published_at,public_username,public_category,public_tags,public_mood' +
  richPublicFields +
  musicFields +
  (voiceNotesEnabled ? ',voice_notes' : '')
export function validUsername(value: string) {
  return (
    /^[a-z][a-z0-9_]{2,23}$/.test(value) &&
    ![
      'admin',
      'administrator',
      'moderator',
      'support',
      'deardaily',
      'official',
      'security',
    ].includes(value)
  )
}
export function readingTime(body: string) {
  return Math.max(
    1,
    Math.ceil(body.trim().split(/\s+/).filter(Boolean).length / 200),
  )
}
export async function myProfile(
  client: SupabaseClient,
): Promise<PublicProfile | null> {
  const { data, error } = await client.rpc('my_public_profile')
  if (error) throw new Error('Profile unavailable')
  if (!data) return data
  // Keep the legacy RPC response writable for already-deployed clients.
  const streak = await client
    .from('public_profiles')
    .select(
      [
        ...(publicStreaksEnabled ? ['public_streak'] : []),
        ...(publicRhythmEnabled ? ['public_rhythm'] : []),
        ...(liveRhythmEnabled ? ['public_activity_live'] : []),
        'stories_collapsed',
        ...(studioPolishEnabled ? ['public_panel'] : []),
      ].join(','),
    )
    .eq('username', data.username)
    .single<{
      public_streak?: number | null
      stories_collapsed?: boolean
      public_panel?: ProfilePanel
      public_rhythm?: RhythmSnapshot | null
    }>()
  if (streak.error) throw new Error('Profile unavailable')
  return {
    ...data,
    ...streak.data,
    ...(studioPolishEnabled
      ? { public_panel: validateProfilePanel(streak.data.public_panel ?? {}) }
      : {}),
  }
}
export async function saveProfile(
  client: SupabaseClient,
  profile: PublicProfile,
  previous: string | null,
) {
  if (!validUsername(profile.username))
    throw new Error(
      'Choose 3–24 lowercase letters, numbers or underscores, starting with a letter. Reserved names are unavailable.',
    )
  const canonical = profile.public_panel
    ? { ...profile, public_panel: validateProfilePanel(profile.public_panel) }
    : profile
  const {
    public_streak: readOnlyStreak,
    public_rhythm: readOnlyRhythm,
    public_activity_live: readOnlyLive,
    ...writable
  } = canonical
  void readOnlyStreak
  void readOnlyRhythm
  void readOnlyLive
  const query = previous
    ? client.from('public_profiles').update(writable).eq('username', previous)
    : client.from('public_profiles').insert(writable)
  // PostgREST representation responses need the hidden primary key. Keep the
  // write minimal, then verify only the approved fields through the own-row RPC.
  const { error } = await query
  if (error)
    throw new Error(
      'Profile not confirmed. Reload before retrying; the username may be unavailable.',
    )
  const saved = await myProfile(client)
  if (
    !saved ||
    !(Object.keys(writable) as (keyof PublicProfile)[]).every(
      (key) =>
        JSON.stringify(saved[key]) ===
        JSON.stringify(writable[key as keyof typeof writable]),
    )
  )
    throw new Error(
      'Profile not confirmed. Reload to reconcile the server version.',
    )
  window.dispatchEvent(new Event('deardaily:profile-images'))
  return saved
}
export async function removePublicProfile(
  client: SupabaseClient,
  username: string,
) {
  if (!validUsername(username)) throw new Error('Invalid profile username')
  const { error } = await client
    .from('public_profiles')
    .delete()
    .eq('username', username)
  if (error || (await myProfile(client)))
    throw new Error('Profile removal not confirmed. Reload before retrying.')
}

/** Explicitly restore the current owner's byline on one existing public story. */
export async function restoreStoryByline(
  client: SupabaseClient,
  storyId: string,
): Promise<string> {
  const { data, error } = await client.rpc('restore_my_public_story_byline', {
    story: storyId,
  })
  if (error || typeof data !== 'string' || !data)
    throw new Error('Byline restoration was not confirmed')
  return data
}

export async function storyPage(
  client: SupabaseClient,
  options: {
    search?: string
    category?: string
    oldest?: boolean
    page?: number
    username?: string
    following?: boolean
    after?: StoryCursor
  } = {},
) {
  let query = client
    .from(options.following ? 'following_stories' : 'public_stories')
    .select<string, CommunityStory>(
      options.username ? `${storyFields},pinned_at` : storyFields,
      { count: 'exact' },
    )
  if (options.username && !options.following)
    query = query.order('pinned_at', { ascending: false, nullsFirst: false })
  query = query
    .order('published_at', {
      ascending: options.following ? false : Boolean(options.oldest),
    })
    .order('id', {
      ascending: options.following ? false : Boolean(options.oldest),
    })
  if (options.search?.trim())
    query = query.ilike(
      'title',
      `%${options.search.trim().replace(/[\\%_]/g, '\\$&')}%`,
    )
  if (options.category) query = query.eq('public_category', options.category)
  if (options.username && !options.following)
    query = query.eq('public_username', options.username)
  if (options.after) {
    const comparison = options.oldest ? 'gt' : 'lt'
    query = query.or(
      `published_at.${comparison}.${options.after.published_at},and(published_at.eq.${options.after.published_at},id.${comparison}.${options.after.id})`,
    )
  }
  const offset = options.after ? 0 : (options.page ?? 0) * 12
  const { data, error, count } = await query.range(offset, offset + 12)
  if (error) throw new Error('Stories unavailable')
  return {
    stories: (data ?? []).slice(0, 12) as CommunityStory[],
    more: (data?.length ?? 0) > 12,
    count: count ?? 0,
  }
}

/** Load the public projection in bounded pages for filters that must span the full collection. */
export async function publicStoryCollection(
  client: SupabaseClient,
  options: { search?: string; category?: string } = {},
): Promise<PublicStoryFilterRecord[]> {
  const pageSize = 500
  const rows: PublicStoryFilterRecord[] = []
  const fields =
    'id,title,published_at,public_username,public_category,public_tags,public_mood,public_page:writing_document->page' +
    (voiceNotesEnabled ? ',voice_notes' : '')
  for (let offset = 0; ; offset += pageSize) {
    let query = client
      .from('public_stories')
      .select<string, PublicStoryFilterRecord>(fields)
      .order('published_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + pageSize - 1)
    if (options.category) query = query.eq('public_category', options.category)
    if (options.search?.trim())
      query = query.ilike(
        'title',
        `%${options.search.trim().replace(/[\\%_]/g, '\\$&')}%`,
      )
    const { data, error } = await query
    if (error) throw new Error('Stories unavailable')
    const batch = (data ?? []) as PublicStoryFilterRecord[]
    rows.push(...batch)
    if (batch.length < pageSize) return rows
  }
}

/** A small, public-only candidate set for on-device discovery ranking. */
export interface StoryDiscoveryCandidate {
  id: string
  title: string
  published_at: string
  public_username?: string | null
  public_category?: string
  public_tags?: string[]
}
const discoveryFields =
  'id,title,published_at,public_username,public_category,public_tags'
const discoveryBatchSize = 40

export async function discoveryCandidates(
  client: SupabaseClient,
  options: {
    category?: string
    search?: string
    username?: string
    batch?: number
  } = {},
): Promise<{ candidates: StoryDiscoveryCandidate[]; hasMore: boolean }> {
  const makeQuery = () => {
    let query = client
      .from('public_stories')
      .select<string, StoryDiscoveryCandidate>(discoveryFields, {
        count: 'exact',
      })
      .order('published_at', { ascending: false })
      .order('id', { ascending: false })
    if (options.category) query = query.eq('public_category', options.category)
    if (options.username) query = query.eq('public_username', options.username)
    if (options.search?.trim())
      query = query.ilike(
        'title',
        `%${options.search.trim().replace(/[\\%_]/g, '\\$&')}%`,
      )
    return query
  }
  const first = await makeQuery().range(0, 0)
  if (first.error) throw new Error('Stories unavailable')
  const count = first.count ?? first.data?.length ?? 0
  if (count <= discoveryBatchSize * 3) {
    const all = await makeQuery().range(0, Math.max(0, count - 1))
    if (all.error) throw new Error('Stories unavailable')
    return {
      candidates: (all.data ?? []).slice(0, count),
      hasMore: false,
    }
  }

  const batch = Math.max(0, Math.floor(options.batch ?? 0))
  const segmentSize = Math.ceil(count / 3)
  const offsets = [0, segmentSize, segmentSize * 2].map(
    (start) => start + batch * discoveryBatchSize,
  )
  const segments = await Promise.all(
    offsets.map((start, index) => {
      const end = Math.min(count, segmentSize * (index + 1))
      if (start >= end) return Promise.resolve({ data: [], error: null })
      return makeQuery().range(
        start,
        Math.min(start + discoveryBatchSize, end) - 1,
      )
    }),
  )
  if (segments.some((segment) => segment.error))
    throw new Error('Stories unavailable')
  const unique = new Map<string, StoryDiscoveryCandidate>()
  for (const segment of segments)
    for (const row of segment.data ?? []) unique.set(row.id, row)
  return {
    candidates: [...unique.values()],
    hasMore: (batch + 1) * discoveryBatchSize < segmentSize,
  }
}

/** Read only the public aggregate for a visible profile. */
export async function publicProfileWordCount(
  client: SupabaseClient,
  username: string,
): Promise<number | null> {
  try {
    const { data, error } = await client.rpc('public_profile_stats', {
      profile_username: username,
    })
    if (error) return null
    const row = Array.isArray(data) ? data[0] : data
    const raw = row?.word_count
    const count = typeof raw === 'number' ? raw : Number(raw)
    return Number.isSafeInteger(count) && count >= 0 ? count : null
  } catch {
    return null
  }
}

/** Fetch only a requested page of full, already-public stories. */
export async function storiesByIds(
  client: SupabaseClient,
  ids: string[],
): Promise<CommunityStory[]> {
  if (!ids.length) return []
  const { data, error } = await client
    .from('public_stories')
    .select<string, CommunityStory>(storyFields)
    .in('id', ids)
  if (error) throw new Error('Stories unavailable')
  const byId = new Map((data ?? []).map((story) => [story.id, story]))
  return ids.flatMap((id) => {
    const story = byId.get(id)
    return story ? [story] : []
  })
}

/** Search only explicitly visible public profiles through the existing RLS view. */
export async function searchPublicProfiles(
  client: SupabaseClient,
  search: string,
): Promise<PublicProfile[]> {
  const term = search
    .normalize('NFKC')
    .trim()
    .slice(0, 80)
    .replace(/[^\p{L}\p{N} _-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!term) return []
  const pattern = term.replace(/[\\%_]/g, '\\$&')
  const { data, error } = await client
    .from('public_profiles')
    .select('username,display_name,bio,avatar,visible,joined_month')
    .eq('visible', true)
    .or(`username.ilike.%${pattern}%,display_name.ilike.%${pattern}%`)
    .order('display_name', { ascending: true })
    .limit(12)
  if (error) throw new Error('Public profiles unavailable')
  return ((data ?? []) as PublicProfile[])
    .filter((profile) => profile.visible && validUsername(profile.username))
    .slice(0, 12)
}
export interface ReportItem {
  id: string
  story_id: string
  reason: string
  explanation: string
  created_at: string
  title: string | null
  body: string | null
}
export function downloadJSON(
  value: unknown,
  filename = 'deardaily-private-account-export.json',
) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Management needs source IDs only; never fetch private journal bodies for this list.
export async function listOwnStoryIds(client: SupabaseClient, userId: string) {
  const ids: string[] = []
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await client
      .from('journal_entries')
      .select('id')
      .eq('user_id', userId)
      .order('id')
      .range(offset, offset + 99)
    if (error) throw new Error('Publications unavailable')
    ids.push(...data.map((row) => row.id as string))
    if (data.length < 100) return ids
  }
}
