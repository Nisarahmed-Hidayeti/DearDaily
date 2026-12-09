import { allJournalCategories, journalCategories } from './entryMetadata'
/** Private editor preferences, never part of a public document snapshot. */
export const publicCategories: readonly string[] = [
  'Uncategorized',
  ...journalCategories,
]
export interface PublicationPlan {
  category: string
  tags: string
  byline: boolean
  voiceNotes?: boolean
  shareMood?: boolean
}
export const defaultPublicationPlan: PublicationPlan = {
  category: 'Uncategorized',
  tags: '',
  byline: false,
  voiceNotes: false,
  shareMood: false,
}
export function validatePublicationPlan(input: unknown): PublicationPlan {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw Error('Invalid public-copy preferences')
  const p = input as PublicationPlan
  if (
    Object.keys(p).some(
      (k) =>
        !['category', 'tags', 'byline', 'voiceNotes', 'shareMood'].includes(k),
    ) ||
    !['Uncategorized', ...allJournalCategories].some((c) => c === p.category) ||
    typeof p.tags !== 'string' ||
    p.tags.length > 154 ||
    typeof p.byline !== 'boolean' ||
    (p.voiceNotes !== undefined && typeof p.voiceNotes !== 'boolean') ||
    (p.shareMood !== undefined && typeof p.shareMood !== 'boolean')
  )
    throw Error('Invalid public-copy preferences')
  return {
    category: p.category,
    tags: p.tags,
    byline: p.byline,
    voiceNotes: p.voiceNotes ?? false,
    shareMood: p.shareMood ?? false,
  }
}
export function publicationTags(value: string) {
  const tags = [
    ...new Set(
      value
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    ),
  ]
  if (tags.length > 5 || tags.some((t) => t.length > 30))
    throw Error('Choose up to five public tags, each under 31 characters.')
  return tags
}

/** Proposal only. No public write occurs before the final explicit confirmation. */
export function proposedPublicationPlan(draft: {
  category: string
  tags: string[]
}): PublicationPlan {
  return {
    category: allJournalCategories.some(
      (category) => category === draft.category,
    )
      ? draft.category
      : 'Uncategorized',
    tags: draft.tags.slice(0, 5).join(','),
    byline: false,
    voiceNotes: false,
    shareMood: false,
  }
}
