import type { SupabaseClient } from '@supabase/supabase-js'
import { entryTitle } from '../journal/journalApi'

export type SearchResult = { label: string; to: string }
export type SearchGroup = { label: string; items: SearchResult[] }
type WritingResult = { id: string; title: string; entry_date?: string }
type ProfileResult = { username: string; display_name: string }

export async function searchWorkspace(
  client: SupabaseClient,
  query: string,
  signedIn: boolean,
  includeCommunity: boolean,
  signal: AbortSignal,
) {
  const queryText = query.trim().slice(0, 100)
  const empty = { data: null, error: null }
  const [journal, owned, directory] = await Promise.all([
    signedIn
      ? client
          .rpc('private_journal_page', {
            search_text: queryText,
            mood_filter: null,
            date_filter: null,
            ordering: 'newest',
            page_number: 0,
          })
          .abortSignal(signal)
      : empty,
    signedIn && includeCommunity
      ? client
          .rpc('search_owned_publications', { query_text: queryText })
          .abortSignal(signal)
      : empty,
    includeCommunity
      ? client
          .rpc('search_public_directory', { query_text: queryText })
          .abortSignal(signal)
      : empty,
  ])
  const publicResults = directory.data as {
    stories: WritingResult[]
    profiles: ProfileResult[]
  } | null
  const ownedIds = new Set(
    (owned.data as WritingResult[] | null)?.map(({ id }) => id),
  )
  return {
    incomplete: [journal, owned, directory].some(({ error }) => error),
    groups: [
      {
        label: 'Private journal',
        items: ((journal.data ?? []) as WritingResult[])
          .slice(0, 6)
          .map((row) => ({
            label: entryTitle(row.title, row.entry_date ?? ''),
            to: `/app/write/${row.id}`,
          })),
      },
      {
        label: 'Your published stories',
        items: ((owned.data ?? []) as WritingResult[]).map((row) => ({
          label: row.title,
          to: `/explore/published/${row.id}`,
        })),
      },
      {
        label: 'Public stories',
        items: (publicResults?.stories ?? [])
          .filter(({ id }) => !ownedIds.has(id))
          .map((row) => ({
            label: row.title,
            to: `/explore/published/${row.id}`,
          })),
      },
      {
        label: 'Public profiles',
        items: (publicResults?.profiles ?? []).map((row) => ({
          label: `${row.display_name} · @${row.username}`,
          to: `/u/${encodeURIComponent(row.username)}`,
        })),
      },
    ].filter(({ items }) => items.length),
  }
}
