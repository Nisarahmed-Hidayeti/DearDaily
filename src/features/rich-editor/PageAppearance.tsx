import { EmojiPicker } from './EmojiPicker'
import { compatibleLegacyIcon, entryIcon } from './emojis'
import { useId, useRef, useState } from 'react'
import { Modal } from '../../components/Shared'
import {
  documentFromText,
  validateDocument,
  type WritingDocument,
  type CoverPreset,
} from './document'
import { photographicCovers, coverThumbnail, type PhotoCoverId } from './covers'
import { PageCover } from './PageCover'
export function PageAppearance({
  document,
  preset,
  icon,
  onApply,
  disabled = false,
  onUpload,
  showCover = false,
  offline = false,
}: {
  document?: WritingDocument | null
  preset?: CoverPreset | null
  icon?: string | null
  onApply: (style: {
    document: WritingDocument
    preset: CoverPreset | null
    icon: string | null
  }) => void
  disabled?: boolean
  onUpload?: (file: File) => Promise<string>
  showCover?: boolean
  offline?: boolean
}) {
  const [open, setOpen] = useState(false),
    [draft, setDraft] = useState<WritingDocument>(
      document ?? documentFromText(''),
    ),
    [cover, setCover] = useState<CoverPreset | null>(preset ?? null),
    [emoji, setEmoji] = useState(entryIcon(document, icon) ?? ''),
    [uploading, setUploading] = useState(false),
    [error, setError] = useState(''),
    [success, setSuccess] = useState(false)
  const uploadHelpId = useId()
  const inFlight = useRef(false)
  let unsupported = false
  try {
    if (document) validateDocument(document)
  } catch {
    unsupported = true
  }
  const hasAppearance = !!(
    entryIcon(document, icon) ||
    document?.page ||
    (preset && preset !== 'none')
  )
  const commitStyle = (
    nextDraft: WritingDocument,
    nextCover: CoverPreset | null,
    nextEmoji: string,
  ) => {
    const next = {
      ...nextDraft,
      content: document?.content ?? nextDraft.content,
    }
    if (nextEmoji) next.icon = nextEmoji
    else delete next.icon
    onApply({
      document: validateDocument(next),
      preset: nextCover,
      icon: compatibleLegacyIcon(nextEmoji),
    })
  }
  const choosePhoto = (id: PhotoCoverId) => {
    setSuccess(false)
    setError('')
    const next = { ...draft, page: { cover: id, position: 50 } }
    setDraft(next)
    setCover(null)
    commitStyle(next, null, emoji)
  }
  const chooseColor = (id: CoverPreset) => {
    setSuccess(false)
    setError('')
    const next = { ...draft }
    delete next.page
    setDraft(next)
    setCover(id)
    commitStyle(next, id, emoji)
  }
  const openAppearance = () => {
    setDraft(document ?? documentFromText(''))
    setCover(preset ?? null)
    setEmoji(entryIcon(document, icon) ?? '')
    if (!inFlight.current) {
      setError('')
      setSuccess(false)
    }
    setOpen(true)
  }
  return (
    <>
      {showCover && (document?.page || (preset && preset !== 'none')) && (
        <button
          type="button"
          className="editor-cover-action"
          aria-label="Change or remove cover"
          title="Change, remove or reposition cover"
          disabled={disabled || unsupported}
          onClick={openAppearance}
        >
          <PageCover
            privateMedia
            size={offline ? 'thumbnail' : 'full'}
            document={document}
            preset={preset}
          />
        </button>
      )}
      <div className="page-appearance-controls">
        <button
          type="button"
          className={hasAppearance ? 'page-style-icon' : undefined}
          title="Cover & page icon"
          aria-label={`${entryIcon(document, icon) || '＋'} Cover & page icon`}
          disabled={disabled || unsupported}
          onClick={openAppearance}
        >
          <span>
            {entryIcon(document, icon) || (hasAppearance ? '✧' : '＋')}
          </span>
          <span className={hasAppearance ? 'sr-only' : undefined}>
            {' '}
            Cover & page icon
          </span>
        </button>
        {open && (
          <Modal
            title="Make this page yours"
            className="page-style-dialog"
            onClose={() => setOpen(false)}
          >
            <div className="page-style-body">
              <p className="cover-upload-hint">
                The gallery contains shared DearDaily cover images. Uploaded
                covers stay private to your account.
                {!onUpload && ' Private cover uploads are not enabled here.'}
              </p>
              <div className="cover-upload-field">
                <label className="cover-upload">
                  Upload cover
                  <input
                    type="file"
                    accept="image/*"
                    aria-describedby={uploadHelpId}
                    disabled={disabled || !onUpload || uploading || offline}
                    onChange={async (e) => {
                      const f = e.target.files?.[0]
                      e.currentTarget.value = ''
                      if (
                        !f ||
                        !onUpload ||
                        disabled ||
                        offline ||
                        inFlight.current
                      )
                        return
                      inFlight.current = true
                      setUploading(true)
                      setError('')
                      setSuccess(false)
                      try {
                        const id = await onUpload(f)
                        const next = {
                          ...draft,
                          page: {
                            cover: 'upload' as const,
                            assetId: id,
                            position: 50,
                          },
                        }
                        commitStyle(next, null, emoji)
                        setDraft(next)
                        setCover(null)
                        setSuccess(true)
                      } catch (failure) {
                        setError(
                          (failure instanceof Error
                            ? failure.message
                            : 'Cover upload failed.') +
                            ' Your previous cover is unchanged.',
                        )
                      } finally {
                        inFlight.current = false
                        setUploading(false)
                      }
                    }}
                  />
                </label>
                <small id={uploadHelpId} className="cover-upload-hint">
                  {offline
                    ? 'Reconnect to upload a private cover.'
                    : !onUpload
                      ? 'Private cover uploads are unavailable here.'
                      : 'Choose a JPEG, PNG or WebP photo (up to 20 MiB, 24 MP).'}
                </small>
              </div>
              {uploading && (
                <p role="status" className="cover-upload-message">
                  Preparing and uploading private cover…
                </p>
              )}
              {error && (
                <p role="alert" className="cover-upload-message">{error}</p>
              )}
              {success && !uploading && (
                <p role="status" className="cover-upload-message">
                  Cover uploaded. Changes save with your page.
                </p>
              )}
              <div className="appearance-cover-adjustments">
                <button
                  type="button"
                  className="text-button"
                  disabled={uploading}
                  onClick={() => chooseColor('none')}
                >
                  Remove cover
                </button>
                {draft.page && (
                  <label className="cover-position" aria-label="Cover position">
                    <input
                      type="range"
                      disabled={uploading}
                      aria-label="Cover position"
                      min="0"
                      max="100"
                      value={draft.page.position}
                      onChange={(e) => {
                        const next = {
                          ...draft,
                          page: {
                            ...draft.page!,
                            position: Number(e.target.value),
                          },
                        }
                        setDraft(next)
                        commitStyle(next, cover, emoji)
                      }}
                    />
                  </label>
                )}
              </div>
              <section
                className="page-icon-picker"
                aria-label="Page icon selection"
              >
                <EmojiPicker
                  value={emoji}
                  disabled={uploading}
                  onChange={(nextEmoji) => {
                    setEmoji(nextEmoji)
                    commitStyle(draft, cover, nextEmoji)
                  }}
                />
              </section>
              <fieldset className="cover-browser">
                <legend className="sr-only">Cover gallery</legend>
                <div
                  className="cover-collections"
                  role="region"
                  aria-label="Cover collections"
                  tabIndex={0}
                >
                  {[...new Set(photographicCovers.map((c) => c.collection))].map(
                    (group) => (
                      <section
                        className="cover-collection"
                        key={group}
                        aria-label={group}
                      >
                        <h4>{group}</h4>
                        <div className="cover-gallery">
                          {photographicCovers
                            .filter((c) => c.collection === group)
                            .map((c) => (
                              <button
                                type="button"
                                key={c.id}
                                disabled={uploading}
                                title={`${c.name} · ${c.credit}`}
                                aria-label={c.name}
                                aria-pressed={draft.page?.cover === c.id}
                                onClick={() => choosePhoto(c.id)}
                              >
                                <img
                                  src={coverThumbnail(c)}
                                  alt=""
                                  loading="lazy"
                                />
                                <span className="sr-only">{c.name}</span>
                              </button>
                            ))}
                        </div>
                      </section>
                    ),
                  )}
                </div>
              </fieldset>
            </div>
          </Modal>
        )}
      </div>
    </>
  )
}
