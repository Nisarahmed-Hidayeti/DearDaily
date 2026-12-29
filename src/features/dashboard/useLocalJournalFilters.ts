import { useLocation } from 'react-router-dom'
import { useState } from 'react'
import { createUuid } from '../../lib/uuid'
import {
  readSortPreference,
  saveSortPreference,
} from '../../lib/sortPreference'
import { journalSortKey, type JournalSort } from './JournalFilters'

type SearchablePage = {
  id: string
  title: string
  body: string
  entry_date: string
  tags?: string[]
  mood?: string | null
  pinnedAt?: string | null
}

function shuffleRank(seed: string, id: string) {
  let rank = 2166136261
  for (const character of id + seed)
    rank = Math.imul(rank ^ character.charCodeAt(0), 16777619)
  return rank >>> 0
}

export function useLocalJournalFilters({
  defaultOrder = 'random',
}: { defaultOrder?: JournalSort } = {}) {
  const [search, onSearch] = useState('')
  const [order, setOrder] = useState(() =>
    readSortPreference(
      journalSortKey,
      ['random', 'newest', 'oldest', 'title'] as const,
      defaultOrder,
    ),
  )
  const [mood, setMood] = useState('All moods')
  const { search: queryString } = useLocation()
  const [date, setDate] = useState(() => {
    const selected = new URLSearchParams(queryString).get('date')
    return selected && /^\d{4}-\d{2}-\d{2}$/.test(selected) ? selected : ''
  })
  const [seed] = useState(createUuid)

  function onApply(nextOrder: JournalSort, nextMood: string, nextDate: string) {
    setOrder(nextOrder)
    setMood(nextMood)
    setDate(nextDate)
    saveSortPreference(journalSortKey, nextOrder)
  }

  function visiblePages<T>(
    rows: readonly T[],
    pageOf: (row: T) => SearchablePage,
  ) {
    const query = search.trim().toLocaleLowerCase()
    return rows
      .map((row) => {
        const page = pageOf(row)
        return {
          row,
          page,
          rank: order === 'random' ? shuffleRank(seed, page.id) : 0,
        }
      })
      .filter(
        ({ page }) =>
          (mood === 'All moods' || page.mood === mood) &&
          (!date || page.entry_date === date) &&
          (!query ||
            [page.title, page.body, page.entry_date, ...(page.tags ?? [])]
              .join(' ')
              .toLocaleLowerCase()
              .includes(query)),
      )
      .sort((a, b) => {
        const pinned = (b.page.pinnedAt ?? '').localeCompare(
          a.page.pinnedAt ?? '',
        )
        if (pinned) return pinned
        if (order === 'random')
          return a.rank - b.rank || a.page.id.localeCompare(b.page.id)
        if (order === 'title') return a.page.title.localeCompare(b.page.title)
        return (
          a.page.entry_date.localeCompare(b.page.entry_date) *
          (order === 'oldest' ? 1 : -1)
        )
      })
      .map(({ row }) => row)
  }

  return {
    toolbar: { search, onSearch, order, mood, date, onApply },
    visiblePages,
  }
}
