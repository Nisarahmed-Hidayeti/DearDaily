import WritingVisibilityControl from './WritingVisibilityControl'
import { liveRhythmEnabled } from './liveRhythm'
import PublicRhythmControl from './PublicRhythmControl'
import { profileImagesEnabled } from '../profile-images/api'
import { ProfilePhotos } from '../profile-images/ProfilePhotos'
import PublicProfilePreview from './PublicProfilePreview'
import { studioPolishEnabled } from '../rich-editor/studioPolish'
import { emptyProfilePanel } from './profilePanel'
import PublicStreakControl from './PublicStreakControl'
import { appearanceEnabled } from '../appearance/appearance'
import { profileCovers } from '../rich-editor/covers'
import { useEffect, useState } from 'react'
import { Modal } from '../../components/Shared'
import {
  ArrowLeft,
  Eye,
  Globe2,
  LockKeyhole,
  PenLine,
  ChevronDown,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { publicStreaksEnabled } from './publicStreakConfig'
import { publicRhythmEnabled } from './publicRhythm'
import './edit-profile.css'
import { useAuth } from '../auth/AuthProvider'
import {
  avatars,
  validUsername,
  myProfile,
  saveProfile,
} from './communityApi'
import type { PublicProfile } from './communityApi'
const empty: PublicProfile = {
  ...(appearanceEnabled ? { cover_id: null } : {}),
  username: '',
  display_name: '',
  bio: '',
  avatar: 'leaf',
  visible: false,
  joined_month: null,
}
export default function ProfileSettings() {
  const { client, session } = useAuth()
  const [preview, setPreview] = useState(false)
  const [form, setForm] = useState(empty)
  const [savedProfile, setSavedProfile] = useState(empty)
  const [previous, setPrevious] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [newAccountDefaults, setNewAccountDefaults] = useState(false)
  const [photoDefaults, setPhotoDefaults] = useState({
    avatar: false,
    banner: false,
  })
  const [writingDefaults, setWritingDefaults] = useState({
    streak: false,
    calendar: false,
  })
  useEffect(() => {
    let active = true
    if (!client) return
    void Promise.all([
      myProfile(client),
      client.rpc('my_new_account_sharing_defaults'),
      client.rpc('my_new_account_photo_defaults'),
      client.rpc('my_new_account_writing_defaults'),
    ])
      .then(([p, defaults, photos, writing]) => {
        if (active) {
          const enabledForNewAccount = !defaults.error && defaults.data === true
          const photoValues = photos.data as {
            enabled?: boolean
            avatar?: boolean
            banner?: boolean
          } | null
          setPhotoDefaults(
            enabledForNewAccount
              ? !photos.error && photoValues?.enabled === true
                ? {
                    avatar: photoValues.avatar === true,
                    banner: photoValues.banner === true,
                  }
                : { avatar: true, banner: true }
              : { avatar: false, banner: false },
          )
          const writingValues = writing.data as {
            enabled?: boolean
            streak?: boolean
            calendar?: boolean
          } | null
          setWritingDefaults(
            enabledForNewAccount
              ? !writing.error && writingValues?.enabled === true
                ? {
                    streak: writingValues.streak === true,
                    calendar: writingValues.calendar === true,
                  }
                : { streak: true, calendar: true }
              : { streak: false, calendar: false },
          )
          const initial =
            p ?? (enabledForNewAccount ? { ...empty, visible: true } : empty)
          setForm(initial)
          setSavedProfile(initial)
          setPrevious(p?.username ?? null)
          setNewAccountDefaults(enabledForNewAccount)
          setReady(true)
        }
      })
      .catch(() => {
        if (active) setMessage('Could not load profile. Reload to retry.')
      })
    return () => {
      active = false
    }
  }, [client, session?.user.id])
  const patch = (p: Partial<PublicProfile>) => {
    setMessage('')
    setForm((f) => ({ ...f, ...p }))
  }
  async function save() {
    if (!client || busy) return
    setBusy(true)
    try {
      const p = await saveProfile(client, form, previous)
      setForm(p)
      setSavedProfile(p)
      setPrevious(p.username)
      setMessage('Profile updated.')
      // The preview may have queried stories while the visibility change was
      // still pending. Refresh it after the database confirms the new profile.
      window.dispatchEvent(new Event('deardaily:public-stories'))
    } catch (e) {
      setMessage((e as Error).message)
    } finally {
      setBusy(false)
      setConfirm(false)
    }
  }
  const hasProfileChanges =
    JSON.stringify(form) !== JSON.stringify(savedProfile)
  const banner =
    profileCovers.find((c) => c.id === form.cover_id)?.src ??
    '/covers/misty-reflection.jpg'
  const canPreview = validUsername(form.username)
  return (
    <div className="page profile-settings profile-editor">
      <header className="profile-editor-heading">
        <Link to="/account" aria-label="Back to account">
          <ArrowLeft size={21} />
        </Link>
        <h1>
          {preview ? 'Preview' : previous ? 'Edit profile' : 'Set up profile'}
        </h1>
        <button
          type="button"
          disabled={!canPreview}
          onClick={() => setPreview(!preview)}
        >
          {preview ? (
            <>
              <PenLine size={16} />
              Edit
            </>
          ) : (
            <>
              <Eye size={17} />
              Preview
            </>
          )}
        </button>
      </header>
      {preview && (
        <PublicProfilePreview profile={form} savedUsername={previous} />
      )}
      <div hidden={preview} className="profile-edit-body">
        {profileImagesEnabled ? (
          <div className="profile-photo-settings">
            <ProfilePhotos
              key={`${session?.user.id}:${newAccountDefaults}`}
              fallback={avatars[form.avatar]}
              preset={banner}
              publicVisible={!!previous && savedProfile.visible}
              shareByDefault={newAccountDefaults}
              shareDefaults={photoDefaults}
              onShareDefaultsChange={setPhotoDefaults}
            />
          </div>
        ) : (
          <div className="profile-icon-header">
            <img src={banner} alt="" />
            <div className="profile-icon-row">
              <span aria-hidden="true">{avatars[form.avatar]}</span>
              <div role="group" aria-label="Choose a profile icon">
                {Object.entries(avatars).map(([key, icon]) => (
                  <button
                    type="button"
                    key={key}
                    aria-label={key + ' icon'}
                    title={key}
                    aria-pressed={form.avatar === key}
                    disabled={!ready || busy}
                    onClick={() => patch({ avatar: key })}
                  >
                    {icon}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        <form
          id="public-profile-details-form"
          className="writer-fields"
          onSubmit={(e) => {
            e.preventDefault()
            if (hasProfileChanges && ready && !busy) setConfirm(true)
          }}
        >
          <fieldset disabled={!ready || busy}>
            <label>
              <span>Display name</span>
              <input
                aria-label="Public display name"
                required
                maxLength={80}
                value={form.display_name}
                placeholder="Your name or pen name"
                autoComplete="nickname"
                onChange={(e) => patch({ display_name: e.target.value })}
              />
            </label>
            <label>
              <span>Username</span>
              <span className="profile-handle">
                <span aria-hidden="true">@</span>
                <input
                  aria-label="Username"
                  required
                  minLength={3}
                  maxLength={24}
                  pattern="[a-z][a-z0-9_]{2,23}"
                  value={form.username}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="your_username"
                  aria-describedby="handle-hint"
                  onChange={(e) =>
                    patch({
                      username: e.target.value.toLowerCase().replace(/^@/, ''),
                    })
                  }
                />
              </span>
            </label>
            <small id="handle-hint">
              3–24 letters, numbers or underscores. Start with a letter.
            </small>
            <label>
              <span>
                Bio <small>Optional</small>
              </span>
              <textarea
                aria-label="Bio"
                maxLength={300}
                rows={2}
                value={form.bio}
                placeholder="What inspires you?"
                onChange={(e) => patch({ bio: e.target.value })}
              />
            </label>
            {(profileImagesEnabled || studioPolishEnabled) && (
              <details className="profile-extra">
                <summary>
                  {studioPolishEnabled
                    ? 'More profile details'
                    : 'Default avatar icon'}{' '}
                  <ChevronDown size={16} />
                </summary>
                {profileImagesEnabled && (
                  <label>
                    Default avatar icon
                    <select
                      value={form.avatar}
                      onChange={(e) => patch({ avatar: e.target.value })}
                    >
                      {Object.entries(avatars).map(([key, icon]) => (
                        <option key={key} value={key}>
                          {icon} {key}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {studioPolishEnabled && (
                  <>
                    <label>
                      Interests
                      <input
                        maxLength={245}
                        placeholder="Books, travel, music"
                        value={form.public_panel?.interests.join(',') ?? ''}
                        onChange={(e) =>
                          patch({
                            public_panel: {
                              ...emptyProfilePanel,
                              ...form.public_panel,
                              interests: e.target.value.split(',').slice(0, 6),
                            },
                          })
                        }
                      />
                    </label>
                    <label className="profile-website-field">
                      Website · optional
                      <input
                        type="url"
                        placeholder="https://"
                        maxLength={300}
                        value={form.public_panel?.link ?? ''}
                        onChange={(e) =>
                          patch({
                            public_panel: {
                              ...emptyProfilePanel,
                              ...form.public_panel,
                              link: e.target.value || null,
                            },
                          })
                        }
                      />
                    </label>
                  </>
                )}
              </details>
            )}
          </fieldset>
          <label className="profile-visibility-choice">
            {form.visible ? <Globe2 size={19} /> : <LockKeyhole size={19} />}
            <span>
              Make my profile public
              <small>
                {form.visible
                  ? 'Off hides your profile and anonymizes story bylines. Turn it back on to restore them.'
                  : 'Only you can see your profile. Turn it back on to restore saved bylines for this username.'}
              </small>
            </span>
            <input
              type="checkbox"
              aria-label="Make my profile public"
              checked={form.visible}
              disabled={!ready || busy}
              onChange={(e) => patch({ visible: e.target.checked })}
            />
          </label>
          {message && <p role="status">{message}</p>}
          <div className="profile-save">
            <button
              type="submit"
              className="button"
              disabled={
                !ready ||
                busy ||
                !hasProfileChanges ||
                !form.display_name.trim() ||
                !form.username
              }
            >
              Review profile changes
            </button>
            {hasProfileChanges && (
              <button
                type="button"
                className="button secondary"
                disabled={!ready || busy}
                onClick={() => {
                  setForm(savedProfile)
                  setMessage('')
                }}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
        {(liveRhythmEnabled || publicRhythmEnabled || publicStreaksEnabled) && (
          <details className="profile-extra">
            <summary>
              Writing activity sharing <ChevronDown size={16} />
            </summary>
            <div className="profile-sharing-group">
              {liveRhythmEnabled ? (
                <WritingVisibilityControl
                  key={`${previous}:visibility`}
                  saved={!!previous}
                  initial={savedProfile}
                  defaultOn={newAccountDefaults}
                  defaultValues={writingDefaults}
                  onDefaultsChange={setWritingDefaults}
                />
              ) : (
                <>
                  <PublicRhythmControl
                    key={`${previous}:calendar`}
                    saved={!!previous}
                    initial={savedProfile.public_rhythm}
                  />
                  <PublicStreakControl
                    key={`${previous}:count`}
                    saved={!!previous}
                    initial={savedProfile.public_streak}
                  />
                </>
              )}
            </div>
          </details>
        )}
      </div>
      {confirm && (
        <Modal
          title="Apply profile changes?"
          className="profile-review"
          onClose={() => {
            if (!busy) setConfirm(false)
          }}
        >
          <div className="profile-review-content">
            <strong>
              {form.visible ? <Globe2 size={17} /> : <LockKeyhole size={17} />}@
              {form.username} · {form.visible ? 'Public' : 'Private'}
            </strong>
            {form.visible ? (
              <>
                <p>Your name, username and bio will be public.</p>
                {newAccountDefaults && (
                  <ul>
                    <li>
                      {photoDefaults.avatar
                        ? 'Profile photos you add will be public by default.'
                        : 'Profile photos stay private.'}
                    </li>
                    <li>
                      {photoDefaults.banner
                        ? 'Banners you add will be public by default.'
                        : 'Banners stay private.'}
                    </li>
                    <li>
                      {writingDefaults.streak || writingDefaults.calendar
                        ? 'Writing activity stays hidden until its separate confirmation.'
                        : 'Writing activity stays private.'}
                    </li>
                  </ul>
                )}
                <p>
                  Journal entries, titles, moods and text stay private. Stories
                  are not published by this setting. You choose the byline when
                  publishing.
                </p>
                {previous && !savedProfile.visible && (
                  <p>
                    {previous === form.username
                      ? `Story bylines saved for @${form.username} will return under your name.`
                      : 'Changing your username means saved story bylines will not return automatically.'}
                  </p>
                )}
              </>
            ) : (
              <p>
                {!previous
                  ? 'Only you will see this profile. You can make it public later.'
                  : 'Your profile will be hidden and its story bylines will become anonymous. Published story text stays public. Reopen this profile with the same username to restore your bylines.'}
              </p>
            )}
          </div>
          <button
            className="button"
            disabled={busy}
            onClick={() => void save()}
          >
            Apply profile changes
          </button>
        </Modal>
      )}
    </div>
  )
}
