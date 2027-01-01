import { coverThumbnail, photographicCovers } from '../rich-editor/covers'
import type { WritingDocument } from '../rich-editor/document'

export type HomeMemory = {
  id: string
  title: string
  entry_date: string
  updated_at?: string
  cover?: WritingDocument['page'] | null
  page_icon?: string | null
  cover_preset?: string | null
}

function dayNumber(date: string) {
  const [year, month, day] = date.split('-').map(Number)
  if (!year || !month || !day) return Number.NaN
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000)
}

export function daysBetween(earlier: string, later: string) {
  return dayNumber(later) - dayNumber(earlier)
}

function rank(seed: string, id: string) {
  let value = 2166136261
  for (const character of `${seed}:${id}`)
    value = Math.imul(value ^ character.charCodeAt(0), 16777619)
  return value >>> 0
}

/** Selects a varied, deterministic set for one Home visit. */
export function selectHomeMemories(
  entries: readonly HomeMemory[],
  today: string,
  seed: string,
  limit = 5,
  excludedIds: readonly string[] = [],
): HomeMemory[] {
  const valid = entries.filter(
    (entry) =>
      entry.entry_date < today && Number.isFinite(dayNumber(entry.entry_date)),
  )
  const excluded = new Set(excludedIds)
  const preferred = valid.filter((entry) => !excluded.has(entry.id))
  const candidates = preferred.length >= limit ? preferred : valid
  const chosen: HomeMemory[] = []
  const used = new Set<string>()
  const add = (entry?: HomeMemory) => {
    if (!entry || used.has(entry.id) || chosen.length >= limit) return
    used.add(entry.id)
    chosen.push(entry)
  }

  const anniversaries = candidates
    .filter((entry) => entry.entry_date.slice(5) === today.slice(5))
    .sort((a, b) => b.entry_date.localeCompare(a.entry_date))
  add(anniversaries[0])

  const ageTargets = [
    { days: 3, tolerance: 2 },
    { days: 7, tolerance: 3 },
    { days: 14, tolerance: 5 },
    { days: 30, tolerance: 9 },
    { days: 90, tolerance: 18 },
    { days: 180, tolerance: 30 },
    { days: 365, tolerance: 45 },
  ]
  for (const target of ageTargets) {
    const ageCandidates = candidates
      .filter((entry) => {
        const age = daysBetween(entry.entry_date, today)
        return (
          !used.has(entry.id) && Math.abs(age - target.days) <= target.tolerance
        )
      })
      .sort((a, b) => {
        const distance =
          Math.abs(daysBetween(a.entry_date, today) - target.days) -
          Math.abs(daysBetween(b.entry_date, today) - target.days)
        return distance || rank(seed, a.id) - rank(seed, b.id)
      })
    add(ageCandidates[0])
    if (chosen.length >= limit) break
  }

  for (const entry of candidates
    .filter((candidate) => !used.has(candidate.id))
    .sort((a, b) => rank(seed, a.id) - rank(seed, b.id))) {
    add(entry)
    if (chosen.length >= limit) break
  }
  return chosen
}

/** Picks an unseen private entry for the next Home visit, cycling after every eligible entry has led once. */
export function chooseNextHomeMemory(
  entries: readonly HomeMemory[],
  today: string,
  seed: string,
  seenIds: readonly string[] = [],
): { entry: HomeMemory | null; seenIds: string[] } {
  const valid = entries.filter(
    (entry) =>
      entry.entry_date < today && Number.isFinite(dayNumber(entry.entry_date)),
  )
  if (!valid.length) return { entry: null, seenIds: [] }

  const validIds = new Set(valid.map((entry) => entry.id))
  const stillValidSeen = seenIds.filter((id) => validIds.has(id))
  const seen = new Set(stillValidSeen)
  const unseen = valid.filter((entry) => !seen.has(entry.id))
  const restarting = unseen.length === 0
  const lastSeenId = stillValidSeen.at(-1)
  const pool = restarting
    ? valid.filter((entry) => entry.id !== lastSeenId)
    : unseen
  const candidates = pool.length ? pool : valid
  const entry = candidates.reduce((best, candidate) =>
    rank(seed, candidate.id) < rank(seed, best.id) ? candidate : best,
  )
  return {
    entry,
    seenIds: [...(restarting ? [] : stillValidSeen), entry.id].slice(-500),
  }
}

/** Places the selected lead first while retaining the rest of the carousel. */
export function placeHomeMemoryFirst(
  memories: readonly HomeMemory[],
  lead: HomeMemory | null,
): HomeMemory[] {
  if (!lead) return [...memories]
  const index = memories.findIndex((entry) => entry.id === lead.id)
  if (index === 0) return [...memories]
  if (index > 0)
    return [...memories.slice(index), ...memories.slice(0, index)]
  return [lead, ...memories.filter((entry) => entry.id !== lead.id).slice(0, 4)]
}

export function memoryAgeLabel(entryDate: string, today: string) {
  const days = daysBetween(entryDate, today)
  if (!Number.isFinite(days) || days < 1) return 'A past page'
  if (days === 1) return 'Yesterday'
  if (days < 14) return `${days} days ago`
  if (days < 60) {
    const weeks = Math.round(days / 7)
    return `${weeks} ${weeks === 1 ? 'week' : 'weeks'} ago`
  }
  if (days < 365) {
    const months = Math.max(1, Math.round(days / 30.4375))
    return `${months} ${months === 1 ? 'month' : 'months'} ago`
  }
  const years = Math.max(1, Math.round(days / 365.2425))
  return `${years} ${years === 1 ? 'year' : 'years'} ago`
}

export function suggestedCover(
  entry: Pick<HomeMemory, 'id'>,
  adjacent: string[] = [],
) {
  const covers = adjacent.length ? photographicCovers.filter(
    (cover) => !adjacent.includes(cover.id),
  ) : photographicCovers
  const pool = covers.length ? covers : photographicCovers
  const cover = pool[rank('deardaily-home-art-v1', entry.id) % pool.length]
  return {
    id: cover.id,
    src: cover.src,
    thumbnail: coverThumbnail(cover),
    name: cover.name,
  }
}
