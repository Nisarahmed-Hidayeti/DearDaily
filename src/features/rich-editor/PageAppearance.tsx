import { Check, Image, Smile, Upload } from 'lucide-react'
import { EmojiPicker } from './EmojiPicker'
import { compatibleLegacyIcon, entryIcon } from './emojis'
import { useId, useRef, useState } from 'react'
import { useSheetViewport } from '../../components/useSheetViewport'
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
  const [panel, setPanel] = useState<'cover' | 'emoji'>('cover')
  const [showAllCovers, setShowAllCovers] = useState(false)
  const { style: sheetStyle } = useSheetViewport(open)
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
  const openAppearance = (section: 'cover' | 'emoji') => {
    setPanel(section)
    setShowAllCovers(false)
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
          onClick={() => openAppearance('cover')}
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
          onClick={() =>
            openAppearance(entryIcon(document, icon) ? 'emoji' : 'cover')
          }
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
            style={sheetStyle}
            onClose={() => setOpen(false)}
          >
            <div
              className="appearance-pages"
              role="group"
              aria-label="Choose page style"
            >
              <button
                type="button"
                aria-pressed={panel === 'cover'}
                onClick={() => setPanel('cover')}
              >
                <Image size={16} aria-hidden="true" /> Cover
              </button>
              <button
                type="button"
                aria-pressed={panel === 'emoji'}
                onClick={() => setPanel('emoji')}
              >
                {emoji ? (
                  <span aria-hidden="true">{emoji}</span>
                ) : (
                  <Smile size={16} aria-hidden="true" />
                )}{' '}
                Emoji
              </button>
            </div>
            <div className="page-style-body" key={panel}>
              {panel === 'cover' ? (
                <>
                  <div className="cover-upload-field">
                    <label className="cover-upload">
                      <Upload size={16} aria-hidden="true" /> Upload cover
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
                    {(draft.page || (cover && cover !== 'none')) && (
                      <button
                        type="button"
                        className="text-link"
                        disabled={uploading}
                        onClick={() => chooseColor('none')}
                      >
                        Remove cover
                      </button>
                    )}
                  </div>
                  <small id={uploadHelpId} className="cover-upload-hint">
                    {offline
                      ? 'Reconnect to upload a private cover.'
                      : !onUpload
                        ? 'The gallery contains shared DearDaily cover images. Private cover uploads are not enabled here.'
                        : 'Private upload · JPEG, PNG or WebP · Up to 20 MiB, 24 MP'}
                  </small>
                  {uploading && (
                    <p role="status" className="cover-upload-message">
                      Preparing and uploading private cover…
                    </p>
                  )}
                  {error && (
                    <p role="alert" className="cover-upload-message">
                      {error}
                    </p>
                  )}
                  {success && !uploading && (
                    <p role="status" className="cover-upload-message">
                      Cover uploaded. Changes save with your page.
                    </p>
                  )}
                  {draft.page && (
                    <div className="appearance-cover-adjustments">
                      <div aria-hidden="true" className="cover-crop-preview">
                        <PageCover
                          privateMedia
                          size="thumbnail"
                          document={draft}
                          fallback={<span />}
                        />
                      </div>
                      <label className="cover-position">
                        Position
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
                    </div>
                  )}
                  <fieldset className="cover-browser">
                    <legend className="sr-only">Cover gallery</legend>
                    <button
                      type="button"
                      className="quiet"
                      aria-expanded={showAllCovers}
                      onClick={() => setShowAllCovers((current) => !current)}
                    >
                      {showAllCovers ? 'Show selected covers' : 'Browse all covers'}
                    </button>
                    <div
                      className="cover-collections"
                      role="region"
                      aria-label="Cover collections"
                      tabIndex={0}
                    >
                      {[
                        ...new Set(photographicCovers.map((c) => c.collection)),
                      ].map((group) => (
                        <section
                          className="cover-collection"
                          key={group}
                          aria-label={group}
                        >
                          <h4>{group}</h4>
                          <div className="cover-gallery">
                            {(showAllCovers
                              ? photographicCovers
                              : photographicCovers.filter((c) =>
                                  [
                                    'met-oxbow',
                                    'met-lake-george',
                                    'met-landers-peak',
                                    'met-beeches',
                                    'forest-light',
                                    'pacific-dusk',
                                    'cafe-memory',
                                    'quiet-lake',
                                    'golden-hour',
                                    'soft-blossoms',
                                    'city-after-dark',
                                    'star-road',
                                  ].includes(c.id),
                                )
                            )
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
                                  {draft.page?.cover === c.id && (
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
                  </fieldset>
                </>
              ) : (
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
              )}
            </div>
          </Modal>
        )}
      </div>
    </>
  )
}
