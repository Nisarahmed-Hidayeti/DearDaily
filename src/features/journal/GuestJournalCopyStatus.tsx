import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import {
  guestJournalCopyPendingEvent,
  resumeGuestJournalCopy,
  type GuestCopyRunResult,
} from './guestJournalCopy'

export default function GuestJournalCopyStatus() {
  const { client, session } = useAuth()
  const [attempt, setAttempt] = useState(0)
  const [completion, setCompletion] = useState<{
    key: string
    result: GuestCopyRunResult | null
  } | null>(null)
  const userId = session?.user.id
  const key = `${userId ?? 'guest'}:${attempt}`

  useEffect(() => {
    const retry = () => setAttempt((value) => value + 1)
    window.addEventListener(guestJournalCopyPendingEvent, retry)
    return () => window.removeEventListener(guestJournalCopyPendingEvent, retry)
  }, [])

  useEffect(() => {
    let active = true
    if (!client || !userId) return
    void resumeGuestJournalCopy(client, userId).then((next) => {
      if (active)
        setCompletion({
          key,
          result: next.kind === 'none' ? null : next,
        })
    })
    return () => {
      active = false
    }
  }, [client, key, userId])

  const result = completion?.key === key ? completion.result : null
  if (!result) return null
  const message =
    result.kind === 'copied'
      ? `${result.count} ${result.count === 1 ? 'entry' : 'entries'} copied to your private account. Your original journal remains in this browser.`
      : result.kind === 'kept-local'
        ? 'Your local journal remains separate and readable in this browser.'
        : result.kind === 'blocked'
          ? result.reason === 'changed'
            ? 'Your local journal changed after signup. No more entries were copied, and your local originals remain unchanged. Review the account for any entries already copied.'
            : result.reason === 'unsupported'
              ? 'Some local writing needs a secure attachment transfer first. Your originals remain unchanged. Review the account for entries already copied.'
              : 'The private copy could not be fully verified. Your local originals remain unchanged; review the account and retry when your connection is ready.'
          : 'The private copy is paused. Your local originals remain unchanged.'

  return (
    <p className="account-strip guest-copy-status" role="status">
      {message}
      {(result.kind === 'failed' ||
        (result.kind === 'blocked' && result.reason === 'incomplete')) && (
        <button type="button" onClick={() => setAttempt((value) => value + 1)}>
          Retry
        </button>
      )}
    </p>
  )
}
