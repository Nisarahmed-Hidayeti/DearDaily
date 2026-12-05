import { useState } from 'react'
import { Modal } from '../../components/Shared'
import {
  clearAccountRecovery,
  listAccountRecovery,
} from '../journal/recoveryStorage'
import { downloadJSON } from './communityApi'

export function DeviceRecovery({ userId }: { userId: string }) {
  const [confirm, setConfirm] = useState(false)
  const [message, setMessage] = useState('')
  return (
    <section className="panel" aria-labelledby="device-recovery-title">
      <h2 id="device-recovery-title">Recovery copies on this device</h2>
      <p>
        Review unsynced writing before signing out on a shared device. Export
        a private copy before removing local recovery data.
      </p>
      <div className="row">
        <button
          type="button"
          className="button secondary"
          onClick={() => {
            try {
              const entries = listAccountRecovery(userId)
              if (!entries.length) {
                setMessage(
                  'There are no recovery copies for this account on this device.',
                )
                return
              }
              downloadJSON({
                exported_at: new Date().toISOString(),
                recovery_entries: entries,
              })
              setMessage('Recovery copies downloaded. Keep the file private.')
            } catch {
              setMessage('Could not read this browser’s recovery storage.')
            }
          }}
        >
          Download recovery copies
        </button>
        <button
          type="button"
          className="button secondary"
          onClick={() => setConfirm(true)}
        >
          Remove local recovery copies
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      {confirm && (
        <Modal
          title="Remove local recovery copies?"
          onClose={() => setConfirm(false)}
        >
          <p>
            Unsynced writing kept only in these copies will be lost. Entries
            already saved to your account remain available.
          </p>
          <div className="row">
            <button
              type="button"
              className="button secondary"
              onClick={() => setConfirm(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="button"
              onClick={() => {
                try {
                  clearAccountRecovery(userId)
                  setMessage(
                    'Recovery copies for this account were removed from this browser.',
                  )
                } catch {
                  setMessage(
                    'Could not confirm removal. Check this browser’s storage settings.',
                  )
                }
                setConfirm(false)
              }}
            >
              Remove local copies
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
