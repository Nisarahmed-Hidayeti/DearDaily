import { DeviceRecovery } from './DeviceRecovery'
import { DeletionRequest } from './DeletionRequest'
import { useEffect, useRef, useState } from 'react'
import { Modal, PageHeading } from '../../components/Shared'
import { useAuth } from '../auth/AuthProvider'
import { listEntries } from '../journal/journalApi'
import {
  downloadJSON,
  myProfile,
  storyFields,
  type CommunityStory,
} from './communityApi'
import { commentsFeatureEnabled } from './commentsApi'
import './comments.css'
export default function AccountPrivacy() {
  const { client, session } = useAuth()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const backup = useRef<AbortController | null>(null)
  const [progress, setProgress] = useState('')
  const [commentBlocks, setCommentBlocks] = useState<
    { receipt: string; created_at: string }[]
  >([])
  const [commentSubscriptions, setCommentSubscriptions] = useState<
    { story_id: string; story_title: string; notifications_enabled: boolean; mode: string }[]
  >([])
  const [commentActionBusy, setCommentActionBusy] = useState(false)
  const [eraseCommentsConfirm, setEraseCommentsConfirm] = useState(false)
  useEffect(() => () => backup.current?.abort(), [session?.user.id])
  useEffect(() => {
    if (!commentsFeatureEnabled || !client || !session || session.user.is_anonymous)
      return
    let active = true
    void Promise.all([
      client.rpc('dd_my_comment_blocks'),
      client.rpc('dd_my_comment_subscriptions'),
    ]).then(([blocks, subscriptions]) => {
      if (!active) return
      if (!blocks.error && Array.isArray(blocks.data))
        setCommentBlocks(blocks.data as { receipt: string; created_at: string }[])
      if (!subscriptions.error && Array.isArray(subscriptions.data))
        setCommentSubscriptions(subscriptions.data as {
          story_id: string
          story_title: string
          notifications_enabled: boolean
          mode: string
        }[])
    }).catch(() => {})
    return () => {
      active = false
    }
  }, [client, session])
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
      let comments: unknown = null
      if (commentsFeatureEnabled && !session.user.is_anonymous) {
        const result = await client.rpc('dd_export_my_comments')
        if (result.error || !result.data) throw new Error()
        comments = result.data
      }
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
        comments,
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
  async function eraseComments(confirmed = false) {
    if (
      !commentsFeatureEnabled || !client || !session ||
      session.user.is_anonymous || commentActionBusy
    ) return
    if (!confirmed) {
      setEraseCommentsConfirm(true)
      return
    }
    setCommentActionBusy(true)
    try {
      const { error } = await client.rpc('dd_delete_all_my_comments')
      if (error) throw Error()
      setMessage('Your comments were erased. Replies and neutral placeholders may remain in conversations.')
    } catch {
      setMessage('Comment deletion was not confirmed. Refresh and retry before assuming it completed.')
    } finally {
      setCommentActionBusy(false)
    }
  }
  async function removeCommentBlock(receipt: string) {
    if (!client || commentActionBusy) return
    setCommentActionBusy(true)
    try {
      const { error } = await client.rpc('dd_unblock_comment_author', {
        p_receipt: receipt,
      })
      if (error) throw Error()
      setCommentBlocks((current) => current.filter((block) => block.receipt !== receipt))
      setMessage('Block removed.')
    } catch {
      setMessage('The block change was not confirmed. Refresh before retrying.')
    } finally {
      setCommentActionBusy(false)
    }
  }
  async function muteStoryNotifications(storyId: string) {
    if (!client || commentActionBusy) return
    setCommentActionBusy(true)
    try {
      const { error } = await client.rpc('dd_set_comment_subscription', {
        p_story_id: storyId,
        p_enabled: false,
      })
      if (error) throw Error()
      setCommentSubscriptions((current) => current.filter((item) => item.story_id !== storyId))
      setMessage('Story notifications muted.')
    } catch {
      setMessage('Notification settings were not confirmed. Refresh and retry.')
    } finally {
      setCommentActionBusy(false)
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
      {commentsFeatureEnabled && session && !session.user.is_anonymous && (
        <section className="panel account-comment-privacy">
          <h2>Comments and public identity</h2>
          <p>Your private export includes the link between your account and comments you posted anonymously. Keep that file private.</p>
          <button className="button secondary" disabled={busy || commentActionBusy} onClick={() => void eraseComments()}>
            Erase all my comments
          </button>
          <h3>Story notifications</h3>
          <p>Only stories you own appear here. Muting a story stops future in-app notifications and does not change its comments.</p>
          {!commentSubscriptions.length ? <p>No story notifications are enabled.</p> : (
            <ul>
              {commentSubscriptions.map((item) => (
                <li key={item.story_id}>
                  {item.story_title}{' '}
                  <button type="button" className="text-link" disabled={commentActionBusy} onClick={() => void muteStoryNotifications(item.story_id)}>Mute notifications</button>
                </li>
              ))}
            </ul>
          )}
          <h3>Blocked accounts</h3>
          {!commentBlocks.length ? <p>No blocked accounts.</p> : (
            <ul>
              {commentBlocks.map((block) => (
                <li key={block.receipt}>
                  Blocked {new Date(block.created_at).toLocaleDateString()}{' '}
                  <button type="button" className="text-link" disabled={commentActionBusy} onClick={() => void removeCommentBlock(block.receipt)}>Undo block</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {eraseCommentsConfirm && (
        <Modal title="Erase all your comments?" onClose={() => { if (!commentActionBusy) setEraseCommentsConfirm(false) }}>
          <p>This erases the text and public attribution for every comment you wrote, including anonymous comments. Replies by other people may remain with a neutral placeholder. This cannot be undone.</p>
          <div className="comments-confirm-actions">
            <button className="button secondary" type="button" onClick={() => setEraseCommentsConfirm(false)}>Cancel</button>
            <button className="button" type="button" disabled={commentActionBusy} onClick={() => { setEraseCommentsConfirm(false); void eraseComments(true) }}>Erase comments</button>
          </div>
        </Modal>
      )}
      {session && (
        <DeviceRecovery key={`device-recovery-${session.user.id}`} userId={session.user.id} />
      )}
      <DeletionRequest key={`deletion-request-${session?.user.id ?? 'guest'}`} />
      <p role="status">{message}</p>
    </div>
  )
}
