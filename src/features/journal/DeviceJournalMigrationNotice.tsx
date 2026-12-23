import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import {
  approvedDeviceJournalMigrationAvailable,
  confirmDeclinedDeviceJournalSignup,
  copyDeviceJournalToAccount,
  currentDeviceJournalId,
  pendingDeviceJournalMigration,
  type DeviceJournalMigrationProgress,
} from './deviceJournalMigration'
import { listDeviceDrafts } from './localDrafts'

export function DeviceJournalMigrationNotice() {
  const { client, session, recovery } = useAuth()
  const [intent] = useState(pendingDeviceJournalMigration)
  const [available, setAvailable] = useState(false)
  const [done, setDone] = useState(false)
  const [progress, setProgress] =
    useState<DeviceJournalMigrationProgress | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const drafts = listDeviceDrafts()
  const journalId = intent?.journalId ?? currentDeviceJournalId()
  const sourceCount = intent?.expectedCount ?? drafts.length

  useEffect(() => {
    if (
      !client ||
      !session ||
      recovery ||
      !journalId ||
      !sourceCount ||
      intent?.state === 'complete' ||
      (intent?.accountId && intent.accountId !== session.user.id)
    )
      return
    let active = true
    if (intent?.copyRequested === false) {
      void confirmDeclinedDeviceJournalSignup(client, session.user.id, journalId)
      return () => {
        active = false
      }
    }
    void approvedDeviceJournalMigrationAvailable(client, journalId).then((approved) => {
      if (active) setAvailable(approved)
    })
    return () => {
      active = false
    }
  }, [client, intent, journalId, recovery, session, sourceCount])

  async function resume() {
    if (busy || !client || !session || recovery || !journalId) return
    setBusy(true)
    setMessage('')
    setProgress({ completed: 0, total: sourceCount })
    const result = await copyDeviceJournalToAccount(
      client,
      session.user.id,
      journalId,
      setProgress,
    )
    if (result.ok) {
      setDone(true)
      setAvailable(false)
      setMessage(
        `${result.copied} entries copied to your account. Your original journal remains in this browser.${
          result.additionalLocal
            ? ` ${result.additionalLocal} newer local entries were left on this device.`
            : ''
        }${
          result.localEditsAfterSnapshot
            ? ` ${result.localEditsAfterSnapshot} entries edited during copying also remain local.`
            : ''
        }`,
      )
    } else setMessage(result.message)
    setBusy(false)
  }

  if ((!available && !done) || !sourceCount || !client || !session)
    return null

  return (
    <section
      className="device-migration-notice"
      aria-label="Copy local journal"
    >
      <div>
        <strong>
          {done ? 'Local journal copy complete' : 'Local journal copy'}
        </strong>
        <p>
          {done
            ? 'Your account copy and browser originals are now independent.'
            : `${sourceCount} entries were approved for a one-time copy. Continue only for the account that reserved it; your local originals stay independent.`}
        </p>
      </div>
      {busy && progress && (
        <p role="status">
          Verifying entries {Math.min(progress.completed, progress.total)} of{' '}
          {progress.total}…
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {!busy && available && (
        <button
          className="button secondary small"
          onClick={() => void resume()}
        >
          Continue approved copy
        </button>
      )}
    </section>
  )
}
