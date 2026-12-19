import { useEffect, useState } from 'react'
import { Modal } from '../../components/Shared'
import { useAuth } from '../auth/AuthProvider'
import {
  commentsFeatureEnabled,
  loadOwnerCommentSettings,
  restoreCommentDiscussion,
  saveStoryCommentSettings,
  type CommentMode,
  type OwnerCommentSettings,
} from './commentsApi'
import './comments.css'

function isCommentMode(value: unknown): value is CommentMode {
  return value === 'off' || value === 'both' || value === 'named' || value === 'paused'
}

export default function StoryCommentSettings({ storyId, onSaved, knownOwner = false }: { storyId: string; onSaved?: () => void; knownOwner?: boolean }) {
  const { session: outerSession } = useAuth()
  const accountKey = outerSession
    ? `${outerSession.user.id}:${outerSession.user.is_anonymous ? 'temporary' : 'permanent'}`
    : 'guest'
  return <StoryCommentSettingsView key={`${storyId}:${accountKey}`} storyId={storyId} onSaved={onSaved} knownOwner={knownOwner} />
}

function StoryCommentSettingsView({ storyId, onSaved, knownOwner }: { storyId: string; onSaved?: () => void; knownOwner: boolean }) {
  const { client, session } = useAuth()
  const [settings, setSettings] = useState<OwnerCommentSettings | null>(null)
  const [savedMode, setSavedMode] = useState<CommentMode>('off')
  const [mode, setMode] = useState<CommentMode>('off')
  const [savedNotifications, setSavedNotifications] = useState(false)
  const [notifications, setNotifications] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [confirm, setConfirm] = useState<'save' | 'restore' | null>(null)
  const [restoreId, setRestoreId] = useState('')
  const permanent = Boolean(session && !session.user.is_anonymous)
  const changed = mode !== savedMode || notifications !== savedNotifications

  useEffect(() => {
    let active = true
    if (!commentsFeatureEnabled || !permanent || !client) {
      return
    }
    void loadOwnerCommentSettings(client, storyId)
      .then((value) => {
        if (!active) return
        if (!value.is_owner) {
          setSettings(null)
          return
        }
        const nextMode = isCommentMode(value.mode) ? value.mode : 'off'
        const nextNotifications = value.notifications_enabled === true
        setSettings(value)
        setSavedMode(nextMode)
        setMode(nextMode)
        setSavedNotifications(nextNotifications)
        setNotifications(nextNotifications)
        setMessage('')
      })
      .catch(() => {
        if (active) setMessage('Story settings could not be confirmed. Reload to retry.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [client, storyId, permanent])

  if (!commentsFeatureEnabled || !permanent || !client || (!settings && !knownOwner))
    return null

  async function save(confirmed = false) {
    if (!client || !settings || busy) return
    const reopening = savedMode === 'off' && mode !== 'off'
    if (reopening && !confirmed) {
      setConfirm('save')
      return
    }
    setBusy(true)
    setMessage('')
    try {
      await saveStoryCommentSettings(client, storyId, mode, notifications, reopening && confirmed)
      setSavedMode(mode)
      setSavedNotifications(notifications)
      setMessage('Story comment settings saved.')
      const refreshed = await loadOwnerCommentSettings(client, storyId)
      if (refreshed.is_owner) setSettings(refreshed)
      onSaved?.()
    } catch {
      setMessage('Settings were not confirmed. Your previous saved choices remain in effect; reload before retrying.')
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  async function restore(confirmed = false) {
    if (!client || !settings || !restoreId || busy) return
    if (!confirmed) {
      setConfirm('restore')
      return
    }
    setBusy(true)
    setMessage('')
    try {
      await restoreCommentDiscussion(client, storyId, restoreId, mode, notifications, true)
      const refreshed = await loadOwnerCommentSettings(client, storyId)
      if (refreshed.is_owner) setSettings(refreshed)
      setSavedMode(mode)
      setSavedNotifications(notifications)
      setRestoreId('')
      setMessage('The previous conversation was restored with your saved visibility choice.')
      onSaved?.()
    } catch {
      setMessage('Restoration was not confirmed. Your current conversation settings were not changed.')
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  return (
    <section className="comments-owner-settings" aria-label="Story comment settings">
      <details>
        <summary>Comments on this story</summary>
        <p>New public stories start with comments off. Named comments use your visible public profile. Changing these choices affects only this story.</p>
        {loading ? <p role="status">Checking story settings…</p> : settings ? (
          <>
            <label>
              Who can comment
              <select value={mode} disabled={busy} onChange={(event) => setMode(event.target.value as CommentMode)}>
                <option value="off">Off</option>
                <option value="both">Named or anonymous</option>
                <option value="named">Named only</option>
                <option value="paused">Pause comments (read only)</option>
              </select>
            </label>
            <label className="comments-checkbox">
              <input type="checkbox" checked={notifications} disabled={busy} onChange={(event) => setNotifications(event.target.checked)} />
              Send me in-app notifications about new comments
            </label>
            <div className="comments-settings-actions">
              <button type="button" className="button secondary" disabled={busy || !changed} onClick={() => { setMode(savedMode); setNotifications(savedNotifications); setMessage('') }}>Cancel</button>
              <button type="button" className="button" disabled={busy || !changed} onClick={() => void save()}>{busy ? 'Saving…' : 'Save choices'}</button>
            </div>
            {settings.restorable_discussions?.length ? (
              <div className="comments-restore-list">
                <p>Previous conversations from when this story was unpublished:</p>
                {settings.restorable_discussions.map((item) => (
                  <button key={item.id} type="button" className="button secondary" disabled={busy} onClick={() => { setRestoreId(item.id); setConfirm('restore') }}>
                    Restore conversation from {new Date(item.created_at).toLocaleDateString()}
                  </button>
                ))}
              </div>
            ) : null}
          </>
        ) : <p role="status">{message || 'Story settings are unavailable.'}</p>}
        {message && settings && <p role="status">{message}</p>}
      </details>
      {confirm && (
        <Modal title={confirm === 'restore' ? 'Restore this conversation?' : 'Reopen this conversation?'} onClose={() => { if (!busy) { setConfirm(null); setRestoreId('') } }}>
          <p>{confirm === 'restore'
            ? 'The previous comments may become visible beneath this public story. Your selected visibility and notification choices will be saved with the restored conversation.'
            : 'The comments from this story will become visible again under the choices you selected. This does not restore conversations that were removed or permanently deleted.'}</p>
          <div className="comments-confirm-actions">
            <button className="button secondary" type="button" disabled={busy} onClick={() => { setConfirm(null); setRestoreId('') }}>Cancel</button>
            <button className="button" type="button" disabled={busy} onClick={() => void (confirm === 'restore' ? restore(true) : save(true))}>{confirm === 'restore' ? 'Restore conversation' : 'Reopen conversation'}</button>
          </div>
        </Modal>
      )}
    </section>
  )
}
