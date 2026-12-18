import type { StoryDiscoveryCandidate } from '../community/communityApi'

export const discoveryPageSize = 12
export const discoveryCandidateBatchSize = 120
export const discoveryCandidateLimit = 10_000
const viewedLimit = 500
const snapshotLifetimeMs = 4 * 60 * 60 * 1000

function hash(value: string): number {
  let result = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index)
    result = Math.imul(result, 16777619)
  }
  return result >>> 0
}

function randomValue(seed: string, id: string): number {
  return hash(`${seed}:${id}`) / 0xffffffff
}

function topicOf(story: StoryDiscoveryCandidate): string {
  return (
    story.public_tags?.[0]?.trim().toLocaleLowerCase() ||
    story.public_category?.trim().toLocaleLowerCase() ||
    'untagged'
  )
}

function ageBand(story: StoryDiscoveryCandidate, newestTime: number): number {
  const time = Date.parse(story.published_at)
  if (!Number.isFinite(time)) return 2
  const ageDays = Math.max(0, (newestTime - time) / 86_400_000)
  if (ageDays <= 14) return 0
  if (ageDays <= 90) return 1
  return 2
}

function diversify<T extends StoryDiscoveryCandidate>(
  stories: T[],
  seed: string,
): T[] {
  const authorCounts = new Map<string, number>()
  const recentTopics: string[] = []
  const recentAgeBands: number[] = []
  const newestTime = Math.max(
    ...stories
      .map((story) => Date.parse(story.published_at))
      .filter(Number.isFinite),
    0,
  )
  // These inputs stay fixed while only the diversity penalties change.
  const remaining = stories.map((story) => ({
    story,
    author: story.public_username?.toLocaleLowerCase() || 'anonymous',
    topic: topicOf(story),
    band: ageBand(story, newestTime),
    random: randomValue(seed, story.id),
  }))
  const ordered: T[] = []

  while (remaining.length) {
    let bestIndex = 0
    let bestScore = Number.NEGATIVE_INFINITY
    for (let index = 0; index < remaining.length; index += 1) {
      const { author, topic, band, random } = remaining[index]
      const authorPenalty = (authorCounts.get(author) ?? 0) * 0.7
      const topicPenalty =
        recentTopics.filter((seen) => seen === topic).length * 0.24
      const agePenalty =
        recentAgeBands.filter((seen) => seen === band).length * 0.2
      const score = random - authorPenalty - topicPenalty - agePenalty
      if (score > bestScore) {
        bestIndex = index
        bestScore = score
      }
    }
    const [chosen] = remaining.splice(bestIndex, 1)
    authorCounts.set(chosen.author, (authorCounts.get(chosen.author) ?? 0) + 1)
    recentTopics.unshift(chosen.topic)
    recentTopics.length = Math.min(recentTopics.length, 4)
    recentAgeBands.unshift(chosen.band)
    recentAgeBands.length = Math.min(recentAgeBands.length, 3)
    ordered.push(chosen.story)
  }
  return ordered
}

/** Fresh seeded ranking with unseen writers first, diverse authors/topics, self last. */
export function rankDiscoveryStories<T extends StoryDiscoveryCandidate>(
  candidates: T[],
  options: {
    seed: string
    viewedIds?: Iterable<string>
    ownIds?: Iterable<string>
  },
): T[] {
  const viewed = new Set(options.viewedIds ?? [])
  const own = new Set(options.ownIds ?? [])
  const unique: T[] = [
    ...new Map<string, T>(
      candidates.map((story) => [story.id, story]),
    ).values(),
  ]
  const others = unique.filter((story) => !own.has(story.id))
  const unseen = others.filter((story) => !viewed.has(story.id))
  const seen = others.filter((story) => viewed.has(story.id))
  const mine = unique.filter((story) => own.has(story.id))
  return [
    ...diversify(unseen, `${options.seed}:unseen`),
    ...diversify(seen, `${options.seed}:seen`),
    ...diversify(mine, `${options.seed}:mine`),
  ]
}

export function rankDiscoveryBatch(
  candidates: StoryDiscoveryCandidate[],
  options: {
    seed: string
    viewedIds?: Iterable<string>
    ownIds?: Iterable<string>
  },
): {
  unseen: StoryDiscoveryCandidate[]
  seen: StoryDiscoveryCandidate[]
  own: StoryDiscoveryCandidate[]
} {
  const viewed = new Set(options.viewedIds ?? [])
  const own = new Set(options.ownIds ?? [])
  const unique = [
    ...new Map(candidates.map((story) => [story.id, story])).values(),
  ]
  return {
    unseen: diversify(
      unique.filter((story) => !viewed.has(story.id) && !own.has(story.id)),
      `${options.seed}:unseen`,
    ),
    seen: diversify(
      unique.filter((story) => viewed.has(story.id) && !own.has(story.id)),
      `${options.seed}:seen`,
    ),
    own: diversify(
      unique.filter((story) => own.has(story.id)),
      `${options.seed}:mine`,
    ),
  }
}

function relevance(title: string, query: string): number {
  const normalized = title.normalize('NFKC').toLocaleLowerCase().trim()
  const term = query.normalize('NFKC').toLocaleLowerCase().trim()
  if (normalized === term) return 100
  if (normalized.startsWith(term)) return 80
  const words = normalized.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  if (words.some((word) => word === term)) return 70
  if (words.some((word) => word.startsWith(term))) return 60
  return normalized.includes(term) ? 40 : 0
}

/** Search mode ranks matching public titles by match strength, then freshness. */
export function rankSearchStories<T extends StoryDiscoveryCandidate>(
  candidates: T[],
  query: string,
): T[] {
  return [...new Map(candidates.map((story) => [story.id, story])).values()]
    .map((story) => ({ story, score: relevance(story.title, query) }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.story.published_at.localeCompare(a.story.published_at) ||
        a.story.id.localeCompare(b.story.id),
    )
    .map(({ story }) => story)
}

function titleTerms(title: string): Set<string> {
  return new Set(
    title
      .normalize('NFKC')
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((term) => term.length > 2),
  )
}

/** Prefer stories related to the open story, then unseen ones and newer dates. */
export function rankMoreByAuthor(
  stories: StoryDiscoveryCandidate[],
  current: StoryDiscoveryCandidate,
  limit = 3,
  viewedIds: Iterable<string> = [],
): StoryDiscoveryCandidate[] {
  const currentTags = new Set(
    (current.public_tags ?? [])
      .map((tag) => tag.trim().toLowerCase())
      .filter(Boolean),
  )
  const currentTitleTerms = titleTerms(current.title)
  const viewed = new Set(viewedIds)
  return [...new Map(stories.map((story) => [story.id, story])).values()]
    .filter((story) => story.id !== current.id)
    .map((story) => {
      const sharedTags = new Set(
        (story.public_tags ?? [])
          .map((tag) => tag.trim().toLowerCase())
          .filter((tag) => currentTags.has(tag)),
      ).size
      const sameCategory =
        Boolean(current.public_category) &&
        current.public_category?.toLowerCase() ===
          story.public_category?.toLowerCase()
      const storyTitleTerms = titleTerms(story.title)
      const sharedTitleTerms = [...storyTitleTerms].filter((term) =>
        currentTitleTerms.has(term),
      ).length
      const titleSimilarity =
        sharedTitleTerms /
        Math.max(
          1,
          currentTitleTerms.size + storyTitleTerms.size - sharedTitleTerms,
        )
      const relevance =
        sharedTags * 5 + Number(sameCategory) * 2 + titleSimilarity * 2
      return { story, relevance, unseen: !viewed.has(story.id) }
    })
    .sort(
      (a, b) =>
        b.relevance - a.relevance ||
        Number(b.unseen) - Number(a.unseen) ||
        b.story.published_at.localeCompare(a.story.published_at) ||
        a.story.id.localeCompare(b.story.id),
    )
    .slice(0, Math.max(0, limit))
    .map(({ story }) => story)
}

function viewerKey(userId?: string | null): string {
  return userId ? `account-${userId}` : 'guest'
}

function viewedStorageKey(userId?: string | null): string {
  return `deardaily.explore-viewed.v1.${viewerKey(userId)}`
}

export function readViewedStoryIds(userId?: string | null): string[] {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(viewedStorageKey(userId)) ?? '[]',
    )
    if (!Array.isArray(stored)) return []
    return stored
      .filter((id): id is string => typeof id === 'string' && id.length <= 80)
      .slice(-viewedLimit)
  } catch {
    return []
  }
}

/** Store only recent public story IDs on this device; no content or event history. */
export function rememberViewedStory(id: string, userId?: string | null) {
  if (!id || id.length > 80) return
  try {
    const next = readViewedStoryIds(userId).filter((seen) => seen !== id)
    next.push(id)
    localStorage.setItem(
      viewedStorageKey(userId),
      JSON.stringify(next.slice(-viewedLimit)),
    )
  } catch {
    /* Discovery works without local storage. */
  }
}

export function discoverySnapshotKey(
  userId: string | null | undefined,
  category: string,
  search: string,
): string {
  // Hash the search term so a sensitive query is not copied into the storage key.
  const normalizedSearch = search.trim().toLocaleLowerCase()
  const reverseSearch = [...normalizedSearch].reverse().join('')
  return `deardaily.explore-order.v1.${viewerKey(userId)}.${hash(normalizedSearch)}.${hash(`v2:${reverseSearch}`)}.${hash(category)}`
}

export interface DiscoverySnapshot {
  ids: string[]
  createdAt: number
  hasMore: boolean
  nextBatch: number
  deferredSeenIds: string[]
  deferredOwnIds: string[]
}

export function readDiscoverySnapshot(
  key: string,
  now = Date.now(),
): DiscoverySnapshot | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (
      !value ||
      typeof value !== 'object' ||
      !('createdAt' in value) ||
      !('ids' in value) ||
      !('hasMore' in value) ||
      !('nextBatch' in value) ||
      !('deferredSeenIds' in value) ||
      !('deferredOwnIds' in value) ||
      typeof value.createdAt !== 'number' ||
      now - value.createdAt > snapshotLifetimeMs ||
      !Array.isArray(value.ids) ||
      typeof value.hasMore !== 'boolean' ||
      typeof value.nextBatch !== 'number' ||
      !Array.isArray(value.deferredSeenIds) ||
      !Array.isArray(value.deferredOwnIds)
    ) {
      sessionStorage.removeItem(key)
      return null
    }
    const ids = value.ids.filter(
      (id): id is string => typeof id === 'string' && id.length <= 80,
    )
    if (ids.length > discoveryCandidateLimit) return null
    return {
      ids: [...new Set(ids)],
      createdAt: value.createdAt,
      hasMore: value.hasMore,
      nextBatch: value.nextBatch,
      deferredSeenIds: value.deferredSeenIds.filter(
        (id): id is string => typeof id === 'string' && id.length <= 80,
      ),
      deferredOwnIds: value.deferredOwnIds.filter(
        (id): id is string => typeof id === 'string' && id.length <= 80,
      ),
    }
  } catch {
    return null
  }
}

export function writeDiscoverySnapshot(
  key: string,
  ids: string[],
  hasMore: boolean,
  nextBatch: number,
  deferredSeenIds: string[] = [],
  deferredOwnIds: string[] = [],
) {
  try {
    sessionStorage.setItem(
      key,
      JSON.stringify({
        ids: [...new Set(ids)].slice(0, discoveryCandidateLimit),
        createdAt: Date.now(),
        hasMore,
        nextBatch,
        deferredSeenIds: [...new Set(deferredSeenIds)].slice(
          0,
          discoveryCandidateLimit,
        ),
        deferredOwnIds: [...new Set(deferredOwnIds)].slice(
          0,
          discoveryCandidateLimit,
        ),
      }),
    )
  } catch {
    /* A stable session feed is best-effort when storage is unavailable. */
  }
}

export function newDiscoverySeed(): string {
  try {
    const values = new Uint32Array(2)
    crypto.getRandomValues(values)
    return `${values[0].toString(36)}${values[1].toString(36)}`
  } catch {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
  }
}
