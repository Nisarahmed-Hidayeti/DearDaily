import { useState } from 'react'
import { Pin } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import './pins.css'

export async function updatePinnedState(
  client: NonNullable<ReturnType<typeof useAuth>['client']>,
  id: string,
  pinned: boolean,
  scope: 'journal' | 'profile',
) {
  const { error } = await client.rpc(
    scope === 'journal' ? 'set_journal_pin' : 'set_profile_story_pin',
    { target: id, pinned },
  )
  if (error?.code === '54000') return false
  if (error) throw error
  return true
}

export function PinControl({
  id,
  label,
  pinned,
  scope,
  onChange,
}: {
  id: string
  label: string
  pinned: boolean
  scope: 'journal' | 'profile'
  onChange: () => void
}) {
  const { client } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <div className="pin-control" data-pinned={pinned}>
      <button
        type="button"
        className="pin-button"
        aria-label={`${pinned ? 'Unpin' : 'Pin'} ${label}`}
        title={pinned ? 'Unpin' : 'Pin'}
        disabled={busy}
        onClick={async () => {
          if (!client || busy) return
          setBusy(true)
          setError('')
          try {
            const updated = await updatePinnedState(client, id, !pinned, scope)
            if (!updated) {
              setError(
                scope === 'journal'
                  ? 'Could not update this pin. Try again.'
                  : 'You can pin up to six profile stories.',
              )
              return
            }
            onChange()
          } catch {
            setError('Pin change could not be confirmed. Try again.')
          } finally {
            setBusy(false)
          }
        }}
      >
        <Pin
          size={16}
          fill={pinned ? 'currentColor' : 'none'}
          aria-hidden="true"
        />
      </button>
      {error && (
        <p className="pin-error" role="status">
          {error}
        </p>
      )}
    </div>
  )
}

export function PinnedStoryMark() {
  return (
    <span className="pinned-story-mark" aria-label="Pinned story" role="img">
      <Pin size={15} fill="currentColor" aria-hidden="true" />
    </span>
  )
}
