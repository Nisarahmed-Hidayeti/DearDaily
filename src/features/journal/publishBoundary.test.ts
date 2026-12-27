import type { SupabaseClient } from '@supabase/supabase-js'
import { expect, it, vi } from 'vitest'
import {
  publishStory,
  publicStoryTitle,
  type JournalEntry,
} from './journalApi'
import { documentFromText } from '../rich-editor/document'
vi.mock('../rich-editor/config', () => ({
  richEditorEnabled: true,
  richPublicFields: ',writing_document,page_icon,cover_preset',
}))
it('the real publishing API strips saved private preferences and never copies private journal metadata', async () => {
  const insert = vi.fn()
  const q = {
    insert: (value: unknown) => {
      insert(value)
      return q
    },
    select: () => q,
    returns: () => q,
    single: async () => ({ data: { id: 'synthetic' }, error: null }),
  }
  const client = {
    from: () => q,
    functions: {
      invoke: vi.fn().mockResolvedValue({ data: { notes: [] }, error: null }),
    },
  } as unknown as SupabaseClient
  const entry = {
    id: 'synthetic',
    title: 'Approved title',
    body: 'Approved writing',
    entry_date: '2026-10-29',
    mood: 'Low',
    tags: ['PRIVATE'],
    category: 'Personal',
    writing_document: {
      ...documentFromText('Approved writing'),
      publication: { category: 'Travel', tags: 'only-public', byline: false },
    },
  } as JournalEntry
  await publishStory(client, 'A', entry, false)
  expect(insert).toHaveBeenCalledOnce()
  const snapshot = insert.mock.calls[0][0]
  expect(snapshot).not.toHaveProperty('mood')
  expect(snapshot).not.toHaveProperty('tags')
  expect(snapshot.writing_document).not.toHaveProperty('publication')
  expect(snapshot.body).toBe('Approved writing')
  expect(entry.writing_document?.publication?.tags).toBe('only-public')
})
it('uses a neutral public title for a date-generated private title', () => {
  expect(publicStoryTitle('December 22, 2026', '2026-12-22')).toBe('Untitled story')
  expect(publicStoryTitle('Private title', '2026-12-22', 'Existing public title')).toBe('Existing public title')
})
