import { availableMoods, type Mood } from '../journal/entryMetadata'
type FilterableStory = {
  id: string
  published_at: string
  public_mood?: Mood | null
  public_page?: { media?: unknown[]; cover?: unknown } | null
  voice_notes?: readonly { share?: boolean }[] | null
  writing_document?: {
    page?: { media?: unknown[]; cover?: unknown }
  } | null
}

export type StoryDateFilter = 'any' | '7d' | '30d' | 'year' | 'custom'
export type StoryTypeFilter = 'voice' | 'photo' | 'text'
export interface ExploreFilters {
  unseen: boolean
  moods: Mood[]
  date: StoryDateFilter
  from: string
  through: string
  types: StoryTypeFilter[]
}
export const emptyExploreFilters: ExploreFilters = {
  unseen: false,
  moods: [],
  date: 'any',
  from: '',
  through: '',
  types: [],
}

export function isValidDateRange(from: string, through: string): boolean {
  const isCalendarDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(0)
    date.setUTCFullYear(year, month - 1, day)
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    )
  }
  return isCalendarDate(from) && isCalendarDate(through) && from <= through
}

function hasPublicPhoto(story: FilterableStory): boolean {
  const doc = story.writing_document as
    { page?: { media?: unknown[]; cover?: unknown } } | null | undefined
  const page = story.public_page ?? doc?.page
  return Boolean(
    (Array.isArray(page?.media) && page.media.length) ||
    page?.cover === 'upload',
  )
}

function hasPublicVoice(story: FilterableStory): boolean {
  return Boolean(story.voice_notes?.some((note) => note.share === true))
}

// Use the same local-time boundaries for database filtering and the final
// client-side filter, including the inclusive end of a custom date range.
export function storyDateRange(filters: ExploreFilters, now = new Date()) {
  if (
    filters.date === 'custom' &&
    !isValidDateRange(filters.from, filters.through)
  )
    return null
  let start: Date | null = null
  let end: Date | null = null
  if (filters.date === '7d' || filters.date === '30d') {
    start = new Date(now)
    start.setDate(start.getDate() - (filters.date === '7d' ? 7 : 30))
    end = new Date(now)
  } else if (filters.date === 'year') {
    start = new Date(now.getFullYear(), 0, 1)
    end = new Date(now)
  } else if (
    filters.date === 'custom' &&
    isValidDateRange(filters.from, filters.through)
  ) {
    start = new Date(`${filters.from}T00:00:00`)
    end = new Date(`${filters.through}T23:59:59.999`)
  }
  return { start, end }
}

export function filterPublicStories<T extends FilterableStory>(
  stories: T[],
  filters: ExploreFilters,
  viewedIds: Iterable<string>,
  now = new Date(),
): T[] {
  const viewed = new Set(viewedIds)
  const moods = new Set(filters.moods)
  const types = new Set(filters.types)
  const range = storyDateRange(filters, now)
  if (!range) return []
  const { start, end } = range
  return [
    ...new Map(stories.map((story) => [story.id, story])).values(),
  ].filter((story) => {
    if (filters.unseen && viewed.has(story.id)) return false
    if (start || end) {
      const published = new Date(story.published_at)
      if (
        !Number.isFinite(published.getTime()) ||
        (start && published < start) ||
        (end && published > end)
      )
        return false
    }
    // Public story snapshots intentionally do not expose private journal moods.
    // A mood is filterable only if a future approved public projection includes it.
    if (moods.size) {
      const mood = story.public_mood
      if (!mood || !moods.has(mood)) return false
    }
    if (types.size) {
      const voice = hasPublicVoice(story)
      const photo = hasPublicPhoto(story)
      const matches = [...types].some((type) =>
        type === 'voice' ? voice : type === 'photo' ? photo : !voice && !photo,
      )
      if (!matches) return false
    }
    return true
  })
}

export function activeFilterLabels(filters: ExploreFilters): string[] {
  return [
    ...(filters.unseen ? ['Only unseen stories'] : []),
    ...availableMoods
      .filter(([mood]) => filters.moods.includes(mood))
      .map(([mood]) => mood),
    ...(filters.date === '7d'
      ? ['Past 7 days']
      : filters.date === '30d'
        ? ['Past 30 days']
        : filters.date === 'year'
          ? ['This year']
          : filters.date === 'custom'
            ? [`${filters.from} – ${filters.through}`]
            : []),
    ...filters.types.map((type) =>
      type === 'voice'
        ? 'With voice notes'
        : type === 'photo'
          ? 'With photos'
          : 'Text only',
    ),
  ]
}
