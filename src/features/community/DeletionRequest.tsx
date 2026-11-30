import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Modal } from '../../components/Shared'
import { useAuth } from '../auth/AuthProvider'

export function DeletionRequest() {
  const { client, session } = useAuth()
  const userId = session?.user.id
  const [status, setStatus] = useState<{
    requestedAt: string | null
    userId: string
  }>()
  const [readFailed, setReadFailed] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!client || !userId) return
    const controller = new AbortController()
    void (async () => {
      try {
        const { data, error } = await client
          .rpc('my_account_deletion_request')
          .abortSignal(controller.signal)
        if (error || (data !== null && typeof data !== 'string')) throw Error()
        if (!controller.signal.aborted) {
          setStatus({ requestedAt: data, userId })
          setReadFailed(false)
        }
      } catch {
        if (!controller.signal.aborted) setReadFailed(true)
      }
    })()
    return () => controller.abort()
  }, [client, userId, refresh])

  const current = status && status.userId === userId ? status : undefined
  const requestedAt = current?.requestedAt
  return (
    <section className="panel" aria-labelledby="account-deletion-title">
      <h2 id="account-deletion-title">Account deletion</h2>
      <p>
        Deletion requests are reviewed manually. Your account and public stories
        remain available during review.
      </p>
      <p>
        Download your backup above if you want to keep a copy. You can{' '}
        <Link to="/app/published">unpublish your stories</Link> while you wait.
      </p>
      {requestedAt ? (
        <p role="status">
          Request recorded on {new Date(requestedAt).toLocaleDateString()}.
          Awaiting owner review.
        </p>
      ) : (
        <button
          className="button secondary"
          type="button"
          disabled={busy}
          onClick={() => setConfirm(true)}
        >
          Request account deletion
        </button>
      )}
      {!current && !readFailed && !notice && (
        <p role="status">Checking for a previous request…</p>
      )}
      {readFailed && (
        <button
          className="button secondary"
          type="button"
          onClick={() => setRefresh((value) => value + 1)}
        >
          Refresh request status
        </button>
      )}
      {notice && !requestedAt && <p role="status">{notice}</p>}
      {confirm && (
        <Modal
          title="Request account deletion?"
          onClose={() => {
            if (!busy) setConfirm(false)
          }}
        >
          <p>
            This records a request for the project owner. It does not delete
            your account, entries, profile or media today.
          </p>
          <div className="row">
            <button
              className="button secondary"
              type="button"
              disabled={busy}
              onClick={() => setConfirm(false)}
            >
              Cancel
            </button>
            <button
              className="button"
              type="button"
              disabled={busy}
              onClick={async () => {
                if (!client) return
                setBusy(true)
                setNotice('')
                try {
                  const { error } = await client.rpc('request_account_deletion')
                  if (error) throw error
                  setNotice('Deletion request recorded.')
                } catch {
                  setNotice(
                    'The response did not confirm the request. Check the request status. You can safely retry if needed.',
                  )
                } finally {
                  setRefresh((value) => value + 1)
                  setConfirm(false)
                  setBusy(false)
                }
              }}
            >
              {busy ? 'Recording request…' : 'Confirm deletion request'}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
