import { useEffect, useState } from 'react'
import { localDay } from '../journal/journalApi'

export function useLocalDay() {
  const [today, setToday] = useState(() => localDay())
  useEffect(() => {
    let timer: number
    function update() {
      window.clearTimeout(timer)
      const now = new Date()
      setToday(localDay(now))
      const midnight = new Date(now)
      midnight.setHours(24, 0, 0, 0)
      timer = window.setTimeout(update, midnight.getTime() - now.getTime())
    }
    update()
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return today
}
