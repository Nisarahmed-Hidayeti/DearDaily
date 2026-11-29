import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'

interface Usage {
  private_audio_bytes: number
  private_recordings: number
  public_audio_reserved_bytes: number
  public_copies: number
  audio_limit_bytes: number
  audio_remaining_bytes: number
  recording_limit: number
  copy_limit: number
  private_photo_bytes: number
  public_photo_bytes: number
  photo_limit_bytes: number
  profile_image_bytes: number
}

export function formatStorage(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  const mib = bytes >= 1024 * 1024
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(bytes / (mib ? 1024 * 1024 : 1024))} ${mib ? 'MiB' : 'KiB'}`
}

export function StorageUsage() {
  const { client, session } = useAuth()
  const userId = session?.user.id
  const [refresh, setRefresh] = useState(0)
  const [result, setResult] = useState<{
    userId: string
    refresh: number
    usage: Usage | null
  }>()
  useEffect(() => {
    if (!client || !userId) return
    const controller = new AbortController()
    void (async () => {
      let usage: Usage | null = null
      try {
        const { data, error } = await client
          .rpc('account_storage_usage')
          .abortSignal(controller.signal)
        if (!error) usage = data as Usage | null
      } catch {
        // A retry can recover from an unavailable network connection.
      }
      if (!controller.signal.aborted) setResult({ userId, refresh, usage })
    })()
    return () => controller.abort()
  }, [client, userId, refresh])
  if (!client || !userId) return null
  const current =
    result?.userId === userId && result.refresh === refresh ? result : undefined
  const usage = current?.usage
  return (
    <section className="panel" aria-labelledby="storage-usage-title">
      <h2 id="storage-usage-title">Storage usage</h2>
      {!current && <p role="status">Checking your storage…</p>}
      {current && !usage && <p role="status">Storage usage is unavailable.</p>}
      {usage && (
        <>
          <dl>
            <dt>Private recordings</dt>
            <dd>
              {formatStorage(usage.private_audio_bytes)} ·{' '}
              {usage.private_recordings} of {usage.recording_limit} recordings
            </dd>
            <dt>Public audio reservations</dt>
            <dd>
              {formatStorage(usage.public_audio_reserved_bytes)} ·{' '}
              {usage.public_copies} of {usage.copy_limit} copies
            </dd>
            <dt>Audio remaining on your account</dt>
            <dd>
              {formatStorage(usage.audio_remaining_bytes)} of{' '}
              {formatStorage(usage.audio_limit_bytes)}
            </dd>
            <dt>Private photos and uploaded covers</dt>
            <dd>
              {formatStorage(usage.private_photo_bytes)} of{' '}
              {formatStorage(usage.photo_limit_bytes)}
            </dd>
            <dt>Public photo copies</dt>
            <dd>
              {formatStorage(usage.public_photo_bytes)} of{' '}
              {formatStorage(usage.photo_limit_bytes)}
            </dd>
            <dt>Profile images</dt>
            <dd>{formatStorage(usage.profile_image_bytes)}</dd>
          </dl>
          <p>
            Audio copies reserve the original recording’s size, even when you
            publish a shorter clip. A shared site limit can affect uploads
            before your account reaches its limit.
          </p>
        </>
      )}
      <button
        className="button secondary"
        type="button"
        disabled={!current}
        onClick={() => setRefresh((value) => value + 1)}
      >
        {usage ? 'Refresh storage' : 'Retry storage check'}
      </button>
    </section>
  )
}

export function AudioReservationEstimate({
  entryId,
  version,
}: {
  entryId: string
  version: number
}) {
  const { client } = useAuth()
  const [estimate, setEstimate] = useState<number>()
  useEffect(() => {
    if (!client) return
    const controller = new AbortController()
    void (async () => {
      try {
        const { data, error } = await client
          .rpc('account_storage_usage', { estimate_entry: entryId })
          .abortSignal(controller.signal)
        if (
          !error &&
          !controller.signal.aborted &&
          typeof data?.estimated_copy_reservation_bytes === 'number'
        )
          setEstimate(data.estimated_copy_reservation_bytes)
      } catch {
        // Publication still checks actual capacity on the server.
      }
    })()
    return () => controller.abort()
  }, [client, entryId, version])
  return estimate ? (
    <p>
      Publishing these notes can reserve up to {formatStorage(estimate)} of
      additional audio allowance.
    </p>
  ) : null
}
