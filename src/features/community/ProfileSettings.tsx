import { profileImagesEnabled } from '../profile-images/api'
import { ProfilePhotos } from '../profile-images/ProfilePhotos'
import PublicProfilePreview from './PublicProfilePreview'
import { emptyProfilePanel } from './profilePanel'
import { coverCollections, photographicCovers } from '../rich-editor/covers'
import { useEffect, useState } from 'react'
import { Modal } from '../../components/Shared'
import {
  Aperture,
  ArrowLeft,
  ArrowRight,
  Bird,
  BookOpen,
  Check,
  Cloud,
  Compass,
  Coffee,
  Eye as EyeIcon,
  Eye,
  Feather,
  Flame,
  Flower2,
  Globe2,
  Heart,
  Image,
  ImagePlus,
  Infinity as InfinityIcon,
  Leaf,
  Link2,
  Moon,
  Mountain,
  Music2,
  Orbit,
  PenLine,
  Shell,
  Sparkles,
  Star,
  Sun,
  Smile,
  Upload,
  UserRound,
  Waves,
  Zap,
  Tags,
  Text,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { rhythmActivity } from './publicRhythm'
import './edit-profile.css'
import { useAuth } from '../auth/AuthProvider'
import { avatars, validUsername, myProfile, saveProfile } from './communityApi'
import type { PublicProfile } from './communityApi'
const avatarIcons = {
  person: UserRound,
  leaf: Leaf,
  moon: Moon,
  sun: Sun,
  book: BookOpen,
  sparkles: Sparkles,
  heart: Heart,
  star: Star,
  flower: Flower2,
  feather: Feather,
  pen: PenLine,
  mountain: Mountain,
  waves: Waves,
  cloud: Cloud,
  flame: Flame,
  music: Music2,
  compass: Compass,
  infinity: InfinityIcon,
  orbit: Orbit,
  shell: Shell,
  aperture: Aperture,
  bird: Bird,
  coffee: Coffee,
  eye: EyeIcon,
  zap: Zap,
} as const
const empty: PublicProfile = {
  cover_id: null,
  username: '',
  display_name: '',
  bio: '',
  avatar: 'person',
  visible: true,
  joined_month: null,
  public_panel: emptyProfilePanel,
}
export default function ProfileSettings() {
  const { client, session } = useAuth()
  const [preview, setPreview] = useState(false)
  const [coverPicker, setCoverPicker] = useState(false)
  const [coverPanel, setCoverPanel] = useState<'cover' | 'emoji'>('cover')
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
          const initial = p ? { ...p, visible: true } : empty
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
      const p = await saveProfile(client, { ...form, visible: true }, previous)
      const publicProfile = { ...p, visible: true }
      setForm(publicProfile)
      setSavedProfile(publicProfile)
      setPrevious(p.username)
      let streakMessage = ''
      if (
        !previous &&
        newAccountDefaults &&
        (writingDefaults.streak || writingDefaults.calendar)
      ) {
        const timeZone =
          Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
        const rhythm = await client.rpc('set_public_writing_visibility', {
          show_streak: writingDefaults.streak,
          show_calendar: writingDefaults.calendar,
          zone: timeZone,
        })
        if (
          rhythm.error ||
          !rhythm.data ||
          (writingDefaults.streak &&
            (!Number.isInteger(rhythm.data.public_streak) ||
              rhythm.data.public_streak < 0)) ||
          (!writingDefaults.streak && rhythm.data.public_streak !== null) ||
          (writingDefaults.calendar &&
            !rhythmActivity(rhythm.data.public_rhythm)) ||
          (!writingDefaults.calendar && rhythm.data.public_rhythm !== null)
        ) {
          streakMessage =
            ' Your profile is saved, but automatic streak sharing could not be enabled.'
        } else {
          const liveProfile = {
            ...publicProfile,
            public_activity_live: true,
            public_streak: rhythm.data.public_streak,
            public_rhythm: rhythm.data.public_rhythm,
          }
          setForm(liveProfile)
          setSavedProfile(liveProfile)
          streakMessage =
            ' Your writing streak and calendar now update automatically.'
        }
      }
      setMessage(`Profile updated.${streakMessage}`)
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
  const banner = photographicCovers.find((c) => c.id === form.cover_id)?.src
  const canPreview = validUsername(form.username)
  const AvatarIcon =
    avatarIcons[form.avatar as keyof typeof avatarIcons] ?? UserRound
  const pictureHint = profileImagesEnabled
    ? 'Choose an icon or upload a photo.'
    : 'Choose an icon for your profile.'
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
        {ready && !previous && (
          <p className="profile-intro">
            Your profile is public. Your journal stays private.
          </p>
        )}
        <div className="profile-cover-control">
          <button
            type="button"
            className={`profile-cover-open${banner ? '' : ' is-empty'}`}
            disabled={!ready || busy}
            aria-label={banner ? 'Change profile cover' : 'Add profile cover'}
            onClick={() => {
              setCoverPanel('cover')
              setCoverPicker(true)
            }}
          >
            {banner && <img src={banner} alt="Current profile cover" />}
            <span className="profile-cover-open-label">
              <ImagePlus size={16} aria-hidden="true" />
              {banner ? 'Change cover' : 'Add cover'}
            </span>
          </button>
          <button
            type="button"
            className="profile-avatar-settings"
            aria-label="Choose icon"
            aria-describedby="profile-picture-hint"
            disabled={!ready || busy}
            onClick={() => {
              setCoverPanel('emoji')
              setCoverPicker(true)
            }}
          >
            <span className="profile-icon-preview" aria-hidden="true">
              <AvatarIcon size={29} strokeWidth={1.65} />
            </span>
            <span className="profile-picture-copy">
              <strong>Profile picture</strong>
              <span id="profile-picture-hint">{pictureHint}</span>
            </span>
            <span className="profile-avatar-choose">Choose icon</span>
          </button>
          {coverPicker && (
            <Modal
              title="Make this page yours"
              className="page-style-dialog profile-cover-dialog"
              onClose={() => setCoverPicker(false)}
            >
              <div
                className="appearance-pages"
                role="group"
                aria-label="Profile appearance"
              >
                <button
                  type="button"
                  aria-pressed={coverPanel === 'cover'}
                  onClick={() => setCoverPanel('cover')}
                >
                  <Image size={16} aria-hidden="true" /> Cover
                </button>
                <button
                  type="button"
                  aria-pressed={coverPanel === 'emoji'}
                  onClick={() => setCoverPanel('emoji')}
                >
                  <Smile size={16} aria-hidden="true" /> Profile picture
                </button>
              </div>
              <div className="page-style-body" key={coverPanel}>
                {coverPanel === 'cover' ? (
                  <>
                    <div className="cover-upload-field">
                      <button
                        type="button"
                        className="cover-upload"
                        disabled={!profileImagesEnabled || !ready || busy}
                        onClick={() => {
                          window.dispatchEvent(
                            new CustomEvent('deardaily:edit-profile-photo', {
                              detail: { slot: 'banner' },
                            }),
                          )
                        }}
                      >
                        <Upload size={16} aria-hidden="true" /> Upload cover
                      </button>
                      {form.cover_id && (
                        <button
                          type="button"
                          className="text-link"
                          disabled={!ready || busy}
                          onClick={() => {
                            patch({ cover_id: null })
                            setCoverPicker(false)
                          }}
                        >
                          Remove cover
                        </button>
                      )}
                    </div>
                    {!profileImagesEnabled && (
                      <small className="cover-upload-hint">
                        Photo uploads are not enabled yet.
                      </small>
                    )}
                    <div
                      className="cover-collections profile-cover-collections"
                      role="region"
                      aria-label="Cover collections"
                      tabIndex={0}
                    >
                      {coverCollections.map(({ group, covers }) => (
                        <section
                          className="cover-collection"
                          key={group}
                          aria-label={group}
                        >
                          <h4>{group}</h4>
                          <div className="cover-gallery">
                            {covers.map((cover) => (
                              <button
                                type="button"
                                key={cover.id}
                                title={`${cover.name} · ${cover.credit}`}
                                aria-label={cover.name}
                                aria-pressed={form.cover_id === cover.id}
                                disabled={!ready || busy}
                                onClick={() => {
                                  patch({ cover_id: cover.id })
                                  setCoverPicker(false)
                                }}
                              >
                                <img
                                  src={cover.thumbnail}
                                  alt=""
                                  loading="lazy"
                                />
                                {form.cover_id === cover.id && (
                                  <span
                                    className="cover-selected"
                                    aria-hidden="true"
                                  >
                                    <Check size={13} strokeWidth={3} />
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        </section>
                      ))}
                    </div>
                  </>
                ) : (
                  <section
                    className="profile-cover-emoji-panel"
                    aria-label="Profile picture"
                  >
                    <div className="profile-icon-preview-row">
                      <span className="profile-icon-preview" aria-hidden="true">
                        <AvatarIcon size={27} strokeWidth={1.65} />
                      </span>
                      <div>
                        <strong>Profile picture</strong>
                        <p>{pictureHint}</p>
                      </div>
                      <button
                        type="button"
                        className="profile-icon-photo-upload"
                        disabled={!profileImagesEnabled || !ready || busy}
                        onClick={() => {
                          window.dispatchEvent(
                            new CustomEvent('deardaily:edit-profile-photo', {
                              detail: { slot: 'avatar' },
                            }),
                          )
                        }}
                      >
                        <ImagePlus size={16} aria-hidden="true" />
                        Upload profile picture
                      </button>
                    </div>
                    <div
                      className="profile-avatar-choices"
                      role="group"
                      aria-label="Choose a profile icon"
                    >
                      {Object.entries(avatarIcons).map(([key, Icon]) => (
                        <button
                          type="button"
                          key={key}
                          aria-label={
                            key === 'person'
                              ? 'Profile man icon'
                              : `${key} icon`
                          }
                          aria-pressed={form.avatar === key}
                          disabled={!ready || busy}
                          onClick={() => {
                            patch({ avatar: key })
                            setCoverPicker(false)
                          }}
                        >
                          <Icon size={21} strokeWidth={1.7} />
                          {form.avatar === key && (
                            <Check
                              className="profile-icon-selected"
                              size={13}
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      ))}
                    </div>
                    {!profileImagesEnabled && (
                      <small className="profile-icon-upload-hint">
                        Photo uploads are not available yet.
                      </small>
                    )}
                  </section>
                )}
              </div>
            </Modal>
          )}
          {profileImagesEnabled && (
            <div className="profile-photo-upload-provider">
              <ProfilePhotos
                key={`${session?.user.id}:${newAccountDefaults}`}
                compact
                showSharingControls={false}
                fallback={avatars[form.avatar]}
                preset={banner}
                publicVisible={!!previous && savedProfile.visible}
                shareByDefault={newAccountDefaults}
                shareDefaults={photoDefaults}
              />
            </div>
          )}
        </div>
        <form
          id="public-profile-details-form"
          className="writer-fields"
          onSubmit={(e) => {
            e.preventDefault()
            if (hasProfileChanges && ready && !busy) setConfirm(true)
          }}
        >
          <fieldset disabled={!ready || busy}>
            <label className="profile-core-field">
              <span>Display name</span>
              <input
                aria-label="Public display name"
                required
                maxLength={80}
                value={form.display_name}
                placeholder="Name or pen name"
                autoComplete="nickname"
                onChange={(e) => patch({ display_name: e.target.value })}
              />
            </label>
            <label className="profile-core-field profile-username">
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
              Start with a letter. Use 3–24 letters, numbers or underscores.
            </small>
            <label className="profile-core-field profile-bio">
              <span>
                Bio <small>Optional</small>
                <span className="profile-character-count" aria-hidden="true">
                  {form.bio.length}/300
                </span>
              </span>
              <textarea
                aria-label="Bio"
                maxLength={300}
                rows={2}
                value={form.bio}
                placeholder="Tell readers a little about yourself"
                onChange={(e) => patch({ bio: e.target.value })}
              />
            </label>
            <label className="profile-core-field">
              <span>
                Interests <small>Optional</small>
              </span>
              <span className="profile-input">
                <Tags size={16} aria-hidden="true" />
                <input
                  maxLength={245}
                  placeholder="Books, music"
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
              </span>
            </label>
            <label className="profile-core-field">
              <span>
                Website <small>Optional</small>
              </span>
              <span className="profile-input">
                <Link2 size={16} aria-hidden="true" />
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
              </span>
            </label>
            <section
              className="profile-extra"
              aria-labelledby="profile-stats-title"
            >
              <h2 id="profile-stats-title">Show on profile</h2>
              {(
                [
                  ['show_count', 'Story count', BookOpen],
                  ['show_words', 'Word count', Text],
                  ['show_streak', 'Writing streak', Sparkles],
                ] as const
              ).map(([key, label, Icon]) => (
                <label className="profile-setting-toggle" key={key}>
                  <Icon size={17} aria-hidden="true" />
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={form.public_panel?.[key] ?? true}
                    aria-label={`Show ${label.toLowerCase()}`}
                    onChange={(e) =>
                      patch({
                        public_panel: {
                          ...emptyProfilePanel,
                          ...form.public_panel,
                          [key]: e.target.checked,
                        },
                      })
                    }
                  />
                </label>
              ))}
            </section>
          </fieldset>
          {message && <p role="status">{message}</p>}
          <div className="profile-save">
            {hasProfileChanges && (
              <button
                type="button"
                className="profile-cancel"
                disabled={!ready || busy}
                onClick={() => {
                  setForm(savedProfile)
                  setMessage('')
                }}
              >
                Cancel
              </button>
            )}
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
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
        </form>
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
              <Globe2 size={17} />@{form.username} · Public
            </strong>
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
                  {writingDefaults.streak && writingDefaults.calendar
                    ? 'Your writing streak and calendar are shared and update automatically.'
                    : writingDefaults.streak
                      ? 'Your writing streak is shared and updates automatically. Your writing calendar stays private.'
                      : writingDefaults.calendar
                        ? 'Your writing calendar is shared and updates automatically. Your streak stays private.'
                        : 'Writing activity stays private.'}
                </li>
              </ul>
            )}
            <p>
              Journal entries, titles, moods and text stay private. Stories are
              not published by this setting. You choose the byline when
              publishing.
            </p>
            {previous && !savedProfile.visible && (
              <p>
                {previous === form.username
                  ? `Story bylines saved for @${form.username} will return under your name.`
                  : 'Changing your username means saved story bylines will not return automatically.'}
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
