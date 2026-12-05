import { DeviceRecovery } from './DeviceRecovery'
import { DeletionRequest } from './DeletionRequest'
import { useEffect, useRef, useState } from 'react'
import { PageHeading } from '../../components/Shared'
import { useAuth } from '../auth/AuthProvider'
import { listEntries } from '../journal/journalApi'
import {
  downloadJSON,
  myProfile,
  storyFields,
  type CommunityStory,
} from './communityApi'
export default function AccountPrivacy() {
  const { client, session } = useAuth()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const backup = useRef<AbortController | null>(null)
  const [progress, setProgress] = useState('')
  useEffect(() => () => backup.current?.abort(), [session?.user.id])
  async function exportAccount(portable: false | 'file' | 'browser' = false) {
    if (!client || !session || busy) return
    setBusy(true)
    const controller = new AbortController()
    const { signal } = controller
    if (portable) backup.current = controller
    setMessage('')
    let file: WritableStream<Uint8Array> | undefined
    const filename = 'deardaily-backup.zip'
    try {
      if (portable) {
        const picker = (
          window as Window & {
            showSaveFilePicker?: (options: {
              suggestedName: string
              types: { description: string; accept: Record<string, string[]> }[]
            }) => Promise<{
              createWritable(): Promise<WritableStream<Uint8Array>>
            }>
          }
        ).showSaveFilePicker
        if (picker && portable === 'file') {
          const handle = await picker.call(window, {
            suggestedName: filename,
            types: [
              {
                description: 'ZIP archive',
                accept: { 'application/zip': ['.zip'] },
              },
            ],
          })
          file = await handle.createWritable()
        }
        setProgress('Collecting journal entries…')
      }
      signal.throwIfAborted()
      const entries = await listEntries(
        client,
        session.user.id,
        portable ? signal : undefined,
      )
      const profile = await client
        .from('profiles')
        .select('display_name')
        .maybeSingle()
      const settings = await client
        .from('user_settings')
        .select('theme_id')
        .maybeSingle()
      if (profile.error || settings.error) throw new Error()
      const publicProfile = await myProfile(client)
      const stories: CommunityStory[] = []
      for (let i = 0; i < entries.length; i += 50) {
        signal.throwIfAborted()
        const result = await client
          .from('public_stories')
          .select<string, CommunityStory>(storyFields)
          .in(
            'id',
            entries.slice(i, i + 50).map((e) => e.id),
          )
        if (result.error) throw new Error()
        stories.push(...result.data)
      }
      const snapshot = {
        exported_at: new Date().toISOString(),
        private_profile: profile.data,
        settings: settings.data,
        public_profile: publicProfile,
        entries: entries.map(({ user_id, ...entry }) => {
          void user_id
          return entry
        }),
        published_stories: stories,
      }
      if (portable) {
        const { readBackupMedia, writePortableBackup } =
          await import('./portableBackup')
        const writer = file?.getWriter()
        try {
          const blob = await writePortableBackup(
            snapshot,
            (asset, signal) => readBackupMedia(client, asset, signal),
            {
              signal,
              progress: (done, total) =>
                setProgress(`Preparing backup · ${done} of ${total} files`),
              destination:
                writer &&
                new WritableStream({ write: (chunk) => writer.write(chunk) }),
            },
          )
          signal.throwIfAborted()
          if (writer) await writer.close()
          if (blob) {
            const url = URL.createObjectURL(blob)
            const link = document.createElement('a')
            link.href = url
            link.download = filename
            link.click()
            window.setTimeout(() => URL.revokeObjectURL(url), 1000)
          }
        } finally {
          writer?.releaseLock()
        }
        setMessage(
          'Private backup ready. Keep it somewhere only you can access.',
        )
      } else {
        downloadJSON(snapshot)
        setMessage(
          'Private account export downloaded. Keep it somewhere only you can access.',
        )
      }
    } catch (error) {
      await file?.abort().catch(() => {})
      setMessage(
        signal.aborted ||
          (error instanceof DOMException && error.name === 'AbortError')
          ? 'Backup canceled.'
          : error instanceof Error &&
              error.message === 'Backup exceeds the browser download size limit'
            ? 'This backup is too large for this browser. Retry in a browser that can save directly to a file.'
            : 'Export failed. Check your connection and retry. An unavailable file prevents a complete backup.',
      )
    } finally {
      backup.current = null
      setProgress('')
      setBusy(false)
    }
  }
  return (
    <div className="page">
      <PageHeading
        eyebrow="Privacy / Your choices"
        title="Your words belong to you."
      />
      <section className="panel">
        <h2>Download your data</h2>
        <p>
          Download a ZIP with your journal, published copies, photos, recordings
          and settings. Choose JSON for a lightweight export with media
          references.
        </p>
        <button
          className="button"
          disabled={busy}
          onClick={() => void exportAccount('file')}
        >
          Download journal backup
        </button>
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => void exportAccount('browser')}
        >
          Download ZIP in browser
        </button>
        {progress && (
          <>
            <p role="status">{progress}</p>
            <button
              className="button secondary"
              onClick={() => backup.current?.abort()}
            >
              Cancel backup
            </button>
          </>
        )}
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => void exportAccount()}
        >
          Export account data
        </button>
      </section>
      {session && (
        <DeviceRecovery key={session.user.id} userId={session.user.id} />
      )}
      <DeletionRequest key={session?.user.id} />
      <p role="status">{message}</p>
    </div>
  )
}
