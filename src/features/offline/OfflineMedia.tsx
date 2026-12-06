import { createContext, useContext, useEffect, useState } from 'react'
import type { OfflineJournal } from './database'

export const OfflineMediaContext = createContext<OfflineJournal | null>(null)

export function useOfflineMedia(id: string | undefined) {
  const journal = useContext(OfflineMediaContext)
  const [loaded, setLoaded] = useState<{
    journal: OfflineJournal
    id: string
    url: string
  }>()
  useEffect(() => {
    if (!id || !journal) return
    let active = true
    let url: string | undefined
    void journal
      .readMedia(id)
      .then((blob) => {
        if (!active || !blob) return
        url = URL.createObjectURL(blob)
        setLoaded({ journal, id, url })
      })
      .catch(() => {})
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [id, journal])
  return {
    local: !!journal,
    url:
      loaded?.journal === journal && loaded?.id === id
        ? loaded?.url
        : undefined,
  }
}
