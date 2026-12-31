import { OwnProfileAvatar } from '../profile-images/ProfileImage'
import { communityEnabled } from '../community/communityApi'
import { journalEnabled } from '../journal/journalApi'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from './AuthProvider'
import { Modal } from '../../components/Shared'
import {
  BookOpen,
  ChevronRight,
  KeyRound,
  LogOut,
  Palette,
  ShieldCheck,
  UserRound,
  UserRoundPen,
  FileLock2,
} from 'lucide-react'
import AccountProfile from './AccountProfile'
import './account-profile.css'
import { OwnerControlsLink } from '../admin/OwnerAdmin'
import ModerationNotices from '../admin/ModerationNotices'

export async function saveAccountDisplayName(
  client: SupabaseClient,
  userId: string,
  name: string,
) {
  const displayName = name.trim() || null
  const existing = await client
    .from('profiles')
    .select('id')
    .eq('id', userId)
    .maybeSingle()
  if (existing.error) throw existing.error
  const result = existing.data
    ? await client
        .from('profiles')
        .update({ display_name: displayName })
        .eq('id', userId)
        .select('id')
        .single()
    : await client
        .from('profiles')
        .insert({ id: userId, display_name: displayName })
        .select('id')
        .single()
  if (result.error || result.data?.id !== userId)
    throw new Error('Profile unavailable')
}

export default function Account({ embedded = false }: { embedded?: boolean }) {
  const { client, session, signOut } = useAuth()
  const navigate = useNavigate()
  const userId = session!.user.id
  const [settings, setSettings] = useState(false)
  const [savedName, setSavedName] = useState('')
  const [name, setName] = useState('')
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!client || embedded) return
    let active = true
    const load = async () => {
      const result = await client
        .from('profiles')
        .select('display_name')
        .eq('id', userId)
        .maybeSingle()
      if (result.error) throw result.error
      if (active) {
        setSavedName(result.data?.display_name ?? '')
        setName(result.data?.display_name ?? '')
        setReady(true)
      }
    }
    void load().catch(() => {
      if (active)
        setMessage('Your profile could not load. Reconnect and retry.')
    })
    return () => {
      active = false
    }
  }, [client, userId, attempt, embedded])
  async function save(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!client || !ready || busy) return
    setBusy(true)
    setMessage('')
    try {
      await saveAccountDisplayName(client, userId, name)
      setSavedName(name.trim())
      setMessage('Your display name is saved to your private account.')
    } catch {
      setMessage('Your profile was not saved. Reconnect and try again.')
    } finally {
      setBusy(false)
    }
  }
  async function leave() {
    if (await signOut()) navigate('/', { replace: true })
    else setMessage('Sign-out could not be confirmed. Reconnect and try again.')
  }
  const identity = (
    <dl>
      <dt>Email</dt>
      <dd>{session!.user.email}</dd>
      <dt>Email status</dt>
      <dd>
        {session!.user.email_confirmed_at
          ? 'Confirmed'
          : 'Confirmation pending'}
      </dd>
      {!embedded && (
        <>
          <dt>Member since</dt>
          <dd>
            {new Date(session!.user.created_at).toLocaleDateString(undefined, {
              month: 'long',
              year: 'numeric',
            })}
          </dd>
        </>
      )}
    </dl>
  )
  if (embedded)
    return (
      <div className="account-center account-embedded">
        <h2 className="account-embedded-title">Account</h2>
        <div className="account-overview-grid">
          <section className="panel account-identity">
            <span className="profile-avatar">
              <OwnProfileAvatar fallback="✧" />
            </span>
            <h2>Account</h2>
            {identity}
          </section>
        </div>
        {message && <p role="status">{message}</p>}
        <div className="account-actions">
          <Link className="button secondary" to="/account/privacy">
            Data &amp; privacy
          </Link>
          <button className="button secondary" onClick={leave}>
            Sign out
          </button>
        </div>
      </div>
    )
  return (
    <div className="page writer-account">
      <AccountProfile name={savedName} openSettings={() => setSettings(true)} />
      {settings && (
        <Modal
          className="writer-settings"
          title="Settings"
          onClose={() => setSettings(false)}
        >
          <div className="writer-options">
            <details>
              <summary>
                <UserRound />
                Personal information
                <ChevronRight />
              </summary>
              {identity}
              <form onSubmit={save}>
                <label>
                  Private display name
                  <input
                    value={name}
                    maxLength={80}
                    disabled={!ready || busy}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="nickname"
                  />
                </label>
                <button className="button" disabled={!ready || busy}>
                  {busy ? 'Saving…' : 'Save display name'}
                </button>
              </form>
              {!ready && message && (
                <button
                  className="text-link"
                  onClick={() => setAttempt((n) => n + 1)}
                >
                  Retry profile loading
                </button>
              )}
            </details>
            {message && <p role="status">{message}</p>}
            {communityEnabled && (
              <>
                <Link to="/account/public-profile">
                  <UserRoundPen />
                  Public profile &amp; sharing
                  <ChevronRight />
                </Link>
                <Link to="/app/published">
                  <BookOpen />
                  My published stories
                  <ChevronRight />
                </Link>
              </>
            )}
            <Link to="/app/settings">
              <Palette />
              Settings &amp; appearance
              <ChevronRight />
            </Link>
            <Link to="/auth/forgot-password">
              <KeyRound />
              Password recovery
              <ChevronRight />
            </Link>
            {communityEnabled && (
              <>
                <Link to="/account/privacy">
                  <FileLock2 />
                  Data, export &amp; deletion
                  <ChevronRight />
                </Link>
                <Link to="/moderation">
                  <ShieldCheck />
                  Moderation (authorized accounts only)
                  <ChevronRight />
                </Link>
              </>
            )}
            <OwnerControlsLink />
            <ModerationNotices />
            <button onClick={leave}>
              <LogOut />
              Sign out
            </button>
            <p>
              Sign-out ends this browser session. Other devices remain signed
              in.{' '}
              {journalEnabled &&
                'Your saved entries remain in your account after signing out.'}
            </p>
          </div>
        </Modal>
      )}
    </div>
  )
}
