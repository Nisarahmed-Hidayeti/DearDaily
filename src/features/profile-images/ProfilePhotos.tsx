import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, ImagePlus } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import {
  profileImagesEnabled,
  ownImages,
  emptyImages,
  uploadProfileImage,
  saveImages,
  type ProfileImages,
  type ImageSlot,
} from './api'
import { ProfileImage } from './ProfileImage'
import { ImageCropDialog } from './ImageCropDialog'
import './profile-images.css'
export function ProfilePhotos({
  fallback,
  preset,
  publicVisible,
  shareByDefault = false,
  shareDefaults,
  onShareDefaultsChange,
  compact = false,
  showSharingControls = true,
}: {
  fallback: React.ReactNode
  preset?: string
  publicVisible: boolean
  shareByDefault?: boolean
  shareDefaults?: { avatar: boolean; banner: boolean }
  onShareDefaultsChange?: (defaults: { avatar: boolean; banner: boolean }) => void
  compact?: boolean
  showSharingControls?: boolean
}) {
  const { client, session } = useAuth(),
    who = session?.user.id
  const initialPhotoDefaults =
    shareDefaults ??
    (shareByDefault
      ? { avatar: true, banner: true }
      : { avatar: false, banner: false })
  const [draft, setDraft] = useState<ProfileImages>(emptyImages),
    [saved, setSaved] = useState<ProfileImages>(emptyImages),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [photoDefaults, setPhotoDefaults] = useState(initialPhotoDefaults),
    [attempt, setAttempt] = useState(0),
    [file, setFile] = useState<{ file: File; slot: ImageSlot } | null>(null),
    [reconciliationConflict, setReconciliationConflict] = useState(false)
  const draftRef = useRef(draft),
    savedRef = useRef(saved),
    photoDefaultsRef = useRef(photoDefaults),
    saveTask = useRef<Promise<void> | null>(null),
    visibilityRef = useRef<boolean | null>(null),
    previousVisibility = useRef<boolean | null>(null),
    initialVisibility = useRef(publicVisible),
    reconciliationInProgress = useRef(false),
    reconciliationFailed = useRef(false)
  const avatar = useRef<HTMLInputElement>(null),
    banner = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const openPicker = (event: Event) => {
      const slot = (event as CustomEvent<{ slot?: ImageSlot }>).detail?.slot
      if (slot === 'avatar') avatar.current?.click()
      if (slot === 'banner') banner.current?.click()
    }
    window.addEventListener('deardaily:edit-profile-photo', openPicker)
    return () =>
      window.removeEventListener('deardaily:edit-profile-photo', openPicker)
  }, [])
  useEffect(() => {
    visibilityRef.current = publicVisible
  }, [publicVisible])
  useEffect(() => {
    let active = true
    if (!profileImagesEnabled || !client || !who) return
    void ownImages(client)
      .then((v) => {
        if (active) {
          const next = shareByDefault
            ? {
                ...v,
                share_avatar: photoDefaultsRef.current.avatar,
                share_banner: photoDefaultsRef.current.banner,
              }
            : v
          setDraft(next)
          setSaved(v)
          draftRef.current = next
          savedRef.current = v
          previousVisibility.current = initialVisibility.current
          setReady(true)
          setMessage('')
        }
      })
      .catch((e) => {
        if (active) {
          setReady(false)
          setMessage(e.message)
        }
      })
    return () => {
      active = false
    }
  }, [client, who, attempt, shareByDefault, initialPhotoDefaults.avatar, initialPhotoDefaults.banner])
  useEffect(() => {
    draftRef.current = draft
    savedRef.current = saved
  }, [draft, saved])
  const choose = (candidate: File | undefined, slot: ImageSlot) => {
    if (candidate && !busy) setFile({ file: candidate, slot })
  }
  const patch = (p: Partial<ProfileImages>) => setDraft((v) => ({ ...v, ...p }))
  const reconcileVisibility = useCallback(async () => {
    if (!client || !ready || reconciliationInProgress.current) return
    reconciliationInProgress.current = true
    setBusy(true)
    try {
      const remote = await ownImages(client)
      const baseline = savedRef.current
      const local = draftRef.current
      const editableFields = [
        'avatar_asset',
        'banner_asset',
        'banner_position',
      ] as const
      const conflicted = editableFields.some(
        (field) =>
          local[field] !== baseline[field] &&
          remote[field] !== baseline[field] &&
          local[field] !== remote[field],
      )
      if (conflicted) {
        reconciliationFailed.current = true
        setReconciliationConflict(true)
        setMessage(
          'Profile photos changed in another tab. Reload to review the latest version before editing.',
        )
        return
      }

      const rebased: ProfileImages = {
        ...remote,
        avatar_asset:
          local.avatar_asset === baseline.avatar_asset
            ? remote.avatar_asset
            : local.avatar_asset,
        banner_asset:
          local.banner_asset === baseline.banner_asset
            ? remote.banner_asset
            : local.banner_asset,
        banner_position:
          local.banner_position === baseline.banner_position
            ? remote.banner_position
            : local.banner_position,
        share_avatar: publicVisible
          ? local.share_avatar !== baseline.share_avatar
            ? local.share_avatar
            : shareByDefault
              ? photoDefaultsRef.current.avatar
              : remote.share_avatar
          : shareByDefault
            ? photoDefaultsRef.current.avatar
            : false,
        share_banner: publicVisible
          ? local.share_banner !== baseline.share_banner
            ? local.share_banner
            : shareByDefault
              ? photoDefaultsRef.current.banner
              : remote.share_banner
          : shareByDefault
            ? photoDefaultsRef.current.banner
            : false,
      }
      savedRef.current = remote
      setSaved(remote)
      draftRef.current = rebased
      setDraft(rebased)
      reconciliationFailed.current = false
      setReconciliationConflict(false)
      setMessage('')
    } catch {
      reconciliationFailed.current = true
      setReconciliationConflict(false)
      setMessage('Could not refresh profile photos. Retry when connected.')
    } finally {
      reconciliationInProgress.current = false
      setBusy(false)
    }
  }, [client, publicVisible, ready, shareByDefault])
  useEffect(() => {
    if (!ready || previousVisibility.current === visibilityRef.current) return
    previousVisibility.current = visibilityRef.current
    void reconcileVisibility()
  }, [publicVisible, ready, reconcileVisibility])
  const synchronize = useCallback(() => {
    if (
      !client ||
      !ready ||
      reconciliationInProgress.current ||
      reconciliationFailed.current ||
      saveTask.current
    )
      return saveTask.current
    const task = (async () => {
      setBusy(true)
      try {
        while (true) {
          const current = draftRef.current
          const previous = savedRef.current
          const next = {
            ...current,
            version: previous.version,
            share_avatar:
              visibilityRef.current === true &&
              !!current.avatar_asset &&
              current.share_avatar,
            share_banner:
              visibilityRef.current === true &&
              !!current.banner_asset &&
              current.share_banner,
          }
          if (JSON.stringify(next) === JSON.stringify(previous)) break

          const confirmed = await saveImages(client, next)
          savedRef.current = confirmed
          setSaved(confirmed)
          const latest = draftRef.current
          const latestWithConsent = {
            ...latest,
            share_avatar:
              visibilityRef.current === true
                ? !!latest.avatar_asset && latest.share_avatar
                : shareByDefault && photoDefaultsRef.current.avatar,
            share_banner:
              visibilityRef.current === true
                ? !!latest.banner_asset && latest.share_banner
                : shareByDefault && photoDefaultsRef.current.banner,
          }
          if (JSON.stringify(latestWithConsent) === JSON.stringify(next)) {
            draftRef.current = confirmed
            setDraft(confirmed)
          }
          setMessage('')

          if (
            (previous.avatar_asset && !confirmed.avatar_asset) ||
            (previous.banner_asset && !confirmed.banner_asset)
          ) {
            void client.functions
              .invoke('media-gateway', {
                body: { action: 'profile-cleanup', prune: true },
              })
              .catch(() => {})
          }
        }
      } catch (error) {
        setMessage((error as Error).message)
      } finally {
        setBusy(false)
      }
    })()
    saveTask.current = task
    void task.finally(() => {
      saveTask.current = null
    })
    return task
  }, [client, ready, shareByDefault])
  useEffect(() => {
    if (!ready) return
    const current = {
      ...draft,
      share_avatar:
        publicVisible && !!draft.avatar_asset && draft.share_avatar,
      share_banner:
        publicVisible && !!draft.banner_asset && draft.share_banner,
    }
    if (reconciliationInProgress.current || reconciliationFailed.current) return
    if (JSON.stringify(current) === JSON.stringify(saved)) return
    const timer = window.setTimeout(() => void synchronize(), 650)
    return () => window.clearTimeout(timer)
  }, [draft, saved, ready, publicVisible, synchronize])
  const updatePhotoSharing = async (slot: ImageSlot, enabled: boolean) => {
    const next = {
      ...photoDefaultsRef.current,
      [slot === 'avatar' ? 'avatar' : 'banner']: enabled,
    }
    if (shareByDefault) {
      if (!client) return
      const result = await client.rpc('set_my_new_account_photo_defaults', {
        show_avatar: next.avatar,
        show_banner: next.banner,
      })
      if (result.error || result.data !== true) {
        setMessage('Could not save your photo-sharing choice. Try again.')
        return
      }
      photoDefaultsRef.current = next
      setPhotoDefaults(next)
      onShareDefaultsChange?.(next)
    }
    setMessage('')
    patch(
      slot === 'avatar'
        ? { share_avatar: enabled }
        : { share_banner: enabled },
    )
  }
  if (!profileImagesEnabled) return null
  return (
    <section
      className={`profile-photo-editor${compact ? ' compact' : ''}`}
      aria-label="Profile photos"
    >
      <div
        className="profile-banner-editor"
        onDragOver={(e) => {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
        }}
        onDrop={(e) => {
          e.preventDefault()
          choose(e.dataTransfer.files[0], 'banner')
        }}
      >
        <ProfileImage
          asset={draft.banner_asset}
          position={draft.banner_position}
          className="profile-banner-image"
          fallback={
            preset ? (
              <img src={preset} alt="Preset banner" />
            ) : (
              <span className="profile-banner-empty" />
            )
          }
          alt="Your banner preview"
        />
        <button
          type="button"
          className="profile-photo-action"
          disabled={!ready || busy}
          onClick={() => banner.current?.click()}
        >
          <ImagePlus size={15} />
          {draft.banner_asset ? 'Change banner' : 'Add banner'}
        </button>
      </div>
      <div className="profile-photo-identity">
        <button
          type="button"
          className="profile-avatar-editor"
          aria-label="Change profile photo"
          disabled={!ready || busy}
          onClick={() => avatar.current?.click()}
        >
          <ProfileImage
            asset={draft.avatar_asset}
            fallback={fallback}
            alt="Your avatar preview"
          />
          <span className="profile-camera">
            <Camera size={17} />
          </span>
        </button>
        <div className="profile-photo-actions">
          <button
            type="button"
            className="text-button"
            disabled={!ready || busy}
            onClick={() => avatar.current?.click()}
          >
            Change photo
          </button>
          {draft.avatar_asset && (
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => patch({ avatar_asset: null, share_avatar: false })}
            >
              Remove photo · use icon
            </button>
          )}
        </div>
      </div>
      <input
        ref={avatar}
        hidden
        type="file"
        aria-label="Upload profile photo"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          choose(e.target.files?.[0], 'avatar')
          e.target.value = ''
        }}
      />
      <input
        ref={banner}
        hidden
        type="file"
        aria-label="Upload profile banner"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          choose(e.target.files?.[0], 'banner')
          e.target.value = ''
        }}
      />
      {draft.banner_asset && (
        <div className="profile-banner-adjustments">
          <label>
            Banner position
            <input
              type="range"
              min="0"
              max="100"
              value={draft.banner_position}
              disabled={busy}
              onChange={(e) =>
                patch({ banner_position: Number(e.target.value) })
              }
            />
          </label>
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => patch({ banner_asset: null, share_banner: false })}
          >
            {preset ? 'Restore preset' : 'Remove banner'}
          </button>
        </div>
      )}
      {showSharingControls && <fieldset disabled={busy || !ready} className="profile-photo-consent">
        <label>
          <span>Show my photo publicly</span>
          <input
            type="checkbox"
            disabled={
              (!publicVisible && !shareByDefault) ||
              !ready ||
              busy ||
              (!shareByDefault && !draft.avatar_asset)
            }
            checked={draft.share_avatar}
            onChange={(e) => void updatePhotoSharing('avatar', e.target.checked)}
          />
        </label>
        <label>
          <span>Show my banner publicly</span>
          <input
            type="checkbox"
            disabled={
              (!publicVisible && !shareByDefault) ||
              !ready ||
              busy ||
              (!shareByDefault && !draft.banner_asset)
            }
            checked={draft.share_banner}
            onChange={(e) => void updatePhotoSharing('banner', e.target.checked)}
          />
        </label>
        {!draft.avatar_asset && !draft.banner_asset && (
          <small>These choices apply when you add a photo or banner.</small>
        )}
        {!publicVisible && (draft.avatar_asset || draft.banner_asset) && (
          <small>Make your profile public to share photos.</small>
        )}
      </fieldset>}
      {message && (
        <p role="status">
          {message}{' '}
          <button
            type="button"
            className="text-button"
            onClick={() => {
              if (reconciliationConflict) window.location.reload()
              else if (reconciliationFailed.current) void reconcileVisibility()
              else void synchronize()
            }}
          >
            Retry
          </button>
        </p>
      )}
      {!ready && (
        <button
          type="button"
          className="text-button"
          onClick={() => setAttempt((n) => n + 1)}
        >
          Retry loading photos
        </button>
      )}
      {file && (
        <ImageCropDialog
          file={file.file}
          slot={file.slot}
          publicByDefault={
            shareByDefault &&
            (file.slot === 'avatar'
              ? photoDefaults.avatar
              : photoDefaults.banner)
          }
          onClose={() => setFile(null)}
          onUse={async (blob) => {
            if (!client) throw Error('Sign in again before uploading')
            const id = await uploadProfileImage(client, file.slot, blob)
            patch(
              file.slot === 'avatar'
                ? {
                    avatar_asset: id,
                    share_avatar: shareByDefault
                      ? photoDefaultsRef.current.avatar
                      : draftRef.current.share_avatar,
                  }
                : {
                    banner_asset: id,
                    share_banner: shareByDefault
                      ? photoDefaultsRef.current.banner
                      : draftRef.current.share_banner,
                    banner_position: 50,
                  },
            )
            setFile(null)
          }}
        />
      )}
    </section>
  )
}
