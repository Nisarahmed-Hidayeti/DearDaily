import { downloadJSON } from '../community/communityApi'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { useOffline } from './OfflineProvider'

export function OfflineAccess({ fullPage = false }: { fullPage?: boolean }) {
  const offline = useOffline()
  const { session } = useAuth()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [storage, setStorage] = useState<StorageEstimate>()
  const [persistenceResult, setPersistenceResult] = useState<{
    account: string
    value: boolean | undefined
  }>()
  const device = offline?.device
  const changed = offline?.changed
  const persistent =
    device && persistenceResult?.account === device.account
      ? persistenceResult.value
      : undefined
  useEffect(() => {
    if (!device) return
    let active = true
    void navigator.storage
      ?.persisted?.()
      .then((value) => {
        if (active) setPersistenceResult({ account: device.account, value })
      })
      .catch(() => {
        if (active)
          setPersistenceResult({ account: device.account, value: undefined })
      })
    return () => {
      active = false
    }
  }, [device])
  useEffect(() => {
    if (!device) return
    let active = true
    void navigator.storage
      ?.estimate?.()
      .then((estimate) => {
        if (active) setStorage(estimate)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [device, changed])
  if (!offline || !offline.ready) return null
  if (!offline.device && !session) {
    return fullPage ? (
      <main className="page">
        <h1>Offline journal</h1>
        <p>Connect and sign in to download your journal on this device.</p>
      </main>
    ) : null
  }

  async function perform(action: () => void | Promise<void>) {
    setBusy(true)
    setNotice('')
    try {
      await action()
    } catch (error) {
      setNotice(
        error instanceof Error && error.name === 'Error'
          ? error.message
          : 'Could not open or update the offline journal. Check your passphrase and device storage.',
      )
    } finally {
      setBusy(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const passphrase = String(
      new FormData(form).get('offline-passphrase') ?? '',
    )
    form.reset()
    if (!offline) return
    void perform(() =>
      offline.device ? offline.unlock(passphrase) : offline.enable(passphrase),
    )
  }

  return (
    <section
      className={fullPage ? 'page' : 'panel'}
      aria-labelledby="offline-access"
    >
      {fullPage ? (
        <h1 id="offline-access">Offline journal</h1>
      ) : (
        <h2 id="offline-access">Offline access</h2>
      )}
      {!offline.device ? (
        <p>
          Use a separate passphrase of at least 16 characters to keep encrypted
          journal text on this trusted device. Browser storage may still be
          cleared by browser settings or device cleanup. A forgotten passphrase
          can make unsynced writing unrecoverable.
        </p>
      ) : (
        <p>
          {offline.device.complete
            ? 'Journal text downloaded.'
            : 'Journal download incomplete.'}{' '}
          Download photos and recordings separately for offline use.
        </p>
      )}
      {device && persistent === undefined && (
        <p role="note">
          Browser storage may be removed by browser settings or device cleanup.
          Keep the journal synced and export unsynced writing.
        </p>
      )}
      {device && persistent === true && (
        <p role="note">
          Persistent browser storage is enabled. You can still remove this data
          by clearing browser site data.
        </p>
      )}
      {device && persistent === false && (
        <p role="note">
          Persistent storage was not granted. Your browser may remove this data
          while cleaning storage. Keep the journal synced and export unsynced
          writing.
        </p>
      )}
      {!offline.journal && (
        <form onSubmit={submit}>
          <label htmlFor="offline-passphrase">Offline passphrase</label>
          <input
            id="offline-passphrase"
            name="offline-passphrase"
            type="password"
            autoComplete={offline.device ? 'current-password' : 'new-password'}
            required
            minLength={offline.device ? undefined : 16}
          />
          <button
            className="button"
            disabled={busy || (!offline.device && !offline.online)}
          >
            {offline.device
              ? 'Unlock offline journal'
              : 'Make my journal available offline'}
          </button>
        </form>
      )}
      {offline.journal && (
        <div className="row">
          <Link className="button" to="/app/journal" onClick={offline.open}>
            Open offline journal
          </Link>
          {offline.localMode && offline.online && session && (
            <Link
              className="button secondary"
              to="/app/journal"
              onClick={offline.openCloud}
            >
              Open cloud journal
            </Link>
          )}

          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={() => void perform(offline.lock)}
          >
            Lock journal
          </button>
          <button
            type="button"
            className="button secondary"
            disabled={busy || !offline.online || !session}
            onClick={() => void perform(offline.refresh)}
          >
            Refresh journal download
          </button>
          <button
            type="button"
            className="button secondary"
            disabled={busy || !offline.online || !session}
            onClick={() =>
              void perform(async () => {
                const count = await offline.downloadMedia()
                setNotice(
                  count
                    ? 'Downloaded photos and recordings are available offline.'
                    : 'There are no photos or recordings to download.',
                )
              })
            }
          >
            Download photos and recordings
          </button>
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={() =>
              void perform(async () => {
                const entries = (await offline.journal!.list()).map(
                  ({ id, copy }) => ({ id, ...copy }),
                )
                downloadJSON(
                  {
                    scope: 'downloaded-journal-text',
                    exported_at: new Date().toISOString(),
                    entries,
                    includes_media: false,
                  },
                  'deardaily-offline-journal.json',
                )
              })
            }
          >
            Export downloaded writing (JSON)
          </button>
          <button
            className="button secondary"
            type="button"
            disabled={busy}
            onClick={() =>
              void perform(async () => {
                const journal = offline.journal!
                const { writePortableBackup } =
                  await import('../community/portableBackup')
                const entries = (await journal.list()).map(({ id, copy }) => ({
                  id,
                  ...copy.draft,
                }))
                const archive = await writePortableBackup(
                  {
                    entries,
                    published_stories: [],
                    exported_at: new Date().toISOString(),
                  },
                  async ({ id, kind }) => {
                    const blob =
                      kind === 'cover' ? undefined : await journal.readMedia(id)
                    if (!blob) throw new Error('Media unavailable offline')
                    return blob
                  },
                  {
                    signal: AbortSignal.timeout(60_000),
                    progress: () => {},
                    allowMissingMedia: true,
                  },
                )
                if (!archive)
                  throw new Error('Could not prepare the offline archive.')
                const url = URL.createObjectURL(archive)
                const link = document.createElement('a')
                link.href = url
                link.download = 'deardaily-offline-journal.zip'
                link.click()
                window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
              })
            }
          >
            Export downloaded writing and available media (ZIP)
          </button>

          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  'Remove the downloaded journal from this device? Cloud entries will remain.',
                )
              )
                void perform(offline.remove)
            }}
          >
            Remove offline data
          </button>
        </div>
      )}
      {device &&
        storage?.usage !== undefined &&
        storage.quota !== undefined && (
          <p>
            DearDaily browser storage {Math.ceil(storage.usage / 1024 / 1024)}{' '}
            MiB used. Browser limit {Math.floor(storage.quota / 1024 / 1024)}{' '}
            MiB.
          </p>
        )}
      {offline.lastSync && (
        <p>Last sync {offline.lastSync.toLocaleTimeString()}</p>
      )}
      {busy && <p role="status">Preparing offline access…</p>}
      {(notice || offline.message) && (
        <p role="alert">{notice || offline.message}</p>
      )}
    </section>
  )
}
