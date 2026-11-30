import type { Appearance } from '../appearance/appearance'
import { studioPolishEnabled, writingFonts } from '../rich-editor/studioPolish'
import { VoiceNotes } from '../audio/VoiceNotes'
import { AudioReservationEstimate } from '../settings/StorageUsage'
import { voiceNotesEnabled } from '../audio/audio'
import { uploadVoice } from '../audio/audioApi'
import { MoodPicker } from './MoodPicker'
import { journalCategories } from './entryMetadata'
import { uploadEntryPhoto } from './entryPhotoUpload'
import { WritingMusic } from '../music/WritingMusic'
import { persistentMusicEnabled } from '../music/music'
import { entryIcon } from '../rich-editor/emojis'
import { EntryDetails } from './EntryDetails'
import {
  proposedPublicationPlan,
  defaultPublicationPlan,
  publicationTags,
  type PublicationPlan,
} from './publicationPlan'
import { mediaEnabled, documentAssetIds } from '../media/mediaApi'
import { useAppearance } from '../appearance/AppearanceProvider'
import { PageAppearance } from '../rich-editor/PageAppearance'
import { PageCover } from '../rich-editor/PageCover'
import { useWritingFocus } from '../rich-editor/useWritingFocus'
import { LoadingState } from '../../components/Shared'
import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { communityEnabled, myProfile } from '../community/communityApi'
import type { PublicProfile } from '../community/communityApi'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Eye, LockKeyhole, X } from 'lucide-react'
import { Modal, PageHeading } from '../../components/Shared'
import { useJournalEntry } from './useJournalEntry'
import { draftOf, entryTitle } from './journalApi'
import { richEditorEnabled } from '../rich-editor/config'
const RichWriter = lazy(() =>
  import('../rich-editor/RichWriter').then((module) => ({
    default: module.RichWriter,
  })),
)
import { RichRead } from '../rich-editor/RichRead'
import { documentFromText, documentText } from '../rich-editor/document'
import {
  deleteDeviceDraft,
  deviceTransferId,
  getDeviceDraft,
} from './localDrafts'

export default function CloudEditor() {
  const { id } = useParams()
  const location = useLocation()
  // Adopt the saved URL without replacing the live editor or upload dialog.
  // A different existing entry still receives an independent component lifetime.
  const [entry, setNewPage] = useState(() => {
    const transfer = id ? undefined : deviceTransferId(location.search)
    return {
      newId: transfer ?? crypto.randomUUID(),
      routeKey: location.key,
      transfer,
    }
  })
  if (!id && entry.routeKey !== location.key) {
    const transfer = deviceTransferId(location.search)
    setNewPage({
      newId: transfer ?? crypto.randomUUID(),
      routeKey: location.key,
      transfer,
    })
  }
  return (
    <EntryForm
      key={id ?? entry.newId}
      existingId={id}
      newId={entry.newId}
      deviceDraftId={entry.transfer}
    />
  )
}
function EntryForm({
  existingId,
  newId,
  deviceDraftId,
}: {
  existingId?: string
  newId: string
  deviceDraftId?: string
}) {
  const state = useJournalEntry(existingId, newId, deviceDraftId !== undefined)
  const { draft, setDraft, ready, busy, error, dirty, row, published } = state
  const importedDeviceDraft = useRef<string | null>(null)
  useEffect(() => {
    if (
      !ready ||
      existingId ||
      !deviceDraftId ||
      importedDeviceDraft.current === deviceDraftId
    )
      return
    const localDraft = getDeviceDraft(deviceDraftId)
    if (!localDraft) return
    setDraft(draftOf(localDraft))
    importedDeviceDraft.current = deviceDraftId
  }, [ready, existingId, deviceDraftId, setDraft])
  useEffect(() => {
    if (!row || !importedDeviceDraft.current) return
    deleteDeviceDraft(importedDeviceDraft.current)
    importedDeviceDraft.current = null
  }, [row])
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        event.key.toLowerCase() === 's'
      ) {
        event.preventDefault()
        if (!event.repeat && !event.isComposing && ready && !busy && dirty)
          void state.save(true)
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [state, ready, busy, dirty])
  const [preview, setPreview] = useState(false)
  const selection = useRef<Range | null>(null)
  const togglePreview = () => {
    if (!preview) {
      const current = document.getSelection()
      if (
        current?.rangeCount &&
        current.anchorNode?.parentElement?.closest('.tiptap')
      )
        selection.current = current.getRangeAt(0).cloneRange()
    }
    setPreview(!preview)
    if (preview)
      requestAnimationFrame(() => {
        const body = document.querySelector<HTMLElement>(
          '.editor-canvas .tiptap, .editor-canvas textarea',
        )
        body?.focus({ preventScroll: true })
        if (selection.current?.startContainer.isConnected) {
          const current = document.getSelection()
          current?.removeAllRanges()
          current?.addRange(selection.current)
        }
      })
  }
  const { focus, setFocus } = useWritingFocus()
  const {
    appearance,
    save: saveAppearance,
    status: appearanceStatus,
  } = useAppearance()
  const [appearanceError, setAppearanceError] = useState('')
  const savePagePreference = async (next: Partial<Appearance>) => {
    setAppearanceError('')
    if (!(await saveAppearance({ ...appearance, ...next }, appearance)))
      setAppearanceError(
        'Writing preference not synced. Your words are unchanged. Retry in Appearance settings.',
      )
  }
  const [fontChoice, setFont] = useState<string | null>(null)
  const font = fontChoice ?? appearance.font
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [widthChoice, setWidth] = useState<string | null>(null)
  const width = widthChoice ?? appearance.width
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  const [tag, setTag] = useState('')
  const [confirmation, setConfirmation] = useState<
    'publish' | 'unpublish' | 'delete' | null
  >(null)
  const navigate = useNavigate()
  const { client, session } = useAuth()
  const preferenceKey = session?.user.id
    ? `deardaily.publish-defaults.${session.user.id}`
    : null
  const [defaults, setDefaults] = useState<
    Partial<Record<'byline' | 'music', boolean>>
  >(() => {
    try {
      const saved = preferenceKey
        ? JSON.parse(localStorage.getItem(preferenceKey) ?? '{}')
        : {}
      return { byline: saved?.byline === true, music: saved?.music === true }
    } catch {
      return {}
    }
  })
  function rememberDefault(name: 'byline' | 'music', checked: boolean) {
    const next = { ...defaults, [name]: checked }
    setDefaults(next)
    try {
      if (preferenceKey)
        localStorage.setItem(preferenceKey, JSON.stringify(next))
    } catch {
      // The preference can still be used in the current editor.
    }
  }
  const [profile, setProfile] = useState<PublicProfile | null>(null)
  const photoApprovalKey = documentAssetIds(row?.writing_document)
    .sort()
    .join(',')
  const [approvedPhotosKey, setApprovedPhotosKey] = useState<string | null>(
    null,
  )
  const approvePhotos =
    Boolean(photoApprovalKey) && approvedPhotosKey === photoApprovalKey
  useEffect(() => {
    let active = true
    if (communityEnabled && client)
      void myProfile(client)
        .then((p) => {
          if (active) setProfile(p)
        })
        .catch(() => {})
    return () => {
      active = false
    }
  }, [client])
  const count = draft.body.trim() ? draft.body.trim().split(/\s+/).length : 0
  const patch = (values: Partial<typeof draft>) =>
    setDraft((current) => ({ ...current, ...values }))
  const plan =
    draft.writing_document?.publication ??
    (state.publicMetadata
      ? {
          category: state.publicMetadata.public_category ?? 'Uncategorized',
          tags: state.publicMetadata.public_tags?.join(', ') ?? '',
          byline: !!state.publicMetadata.public_username,
          voiceNotes: false,
        }
      : communityEnabled
        ? {
            ...proposedPublicationPlan(draft),
            byline: defaults.byline ?? false,
          }
        : defaultPublicationPlan)
  const { byline } = plan
  const shareVoiceNotes = plan.voiceNotes ?? false
  useEffect(() => {
    if (!shareVoiceNotes) return
    setDraft((current) => {
      const notes = current.voice_notes ?? []
      if (!notes.length || notes.every((note) => note.share === true))
        return current
      // Older deployed voice gateways still read this per-note approval flag.
      // The single Share setting now grants approval for every attached note.
      return {
        ...current,
        voice_notes: notes.map((note) => ({ ...note, share: true })),
      }
    })
  }, [shareVoiceNotes, draft.voice_notes, setDraft])
  const patchPlan = (values: Partial<PublicationPlan>) =>
    setDraft((current) => ({
      ...current,
      writing_document: {
        ...(current.writing_document ?? documentFromText(current.body)),
        publication: { ...plan, ...values },
      },
    }))
  const toggleDetails = () => {
    const next = !detailsOpen
    // Lazily retain choices from an older published copy when its editor is opened.
    if (
      next &&
      richEditorEnabled &&
      !draft.writing_document?.publication &&
      state.publicMetadata
    )
      patchPlan({})
    setDetailsOpen(next)
  }
  let invalidPublicTags = false
  try {
    publicationTags(draft.tags.join(','))
  } catch {
    invalidPublicTags = true
  }
  return (
    <div
      className={`page editor-page ${richEditorEnabled ? 'editor-lab notion-editor' : ''} ${focus ? 'writer-focus' : ''} ${detailsOpen ? 'details-open' : ''}`}
      data-unsaved-writing={dirty || busy}
      data-font={font}
      data-width={width}
    >
      {richEditorEnabled ? (
        <header className="writer-topbar">
          <Link to="/app/journal" className="writer-breadcrumb">
            Journal <span>/</span> <span>Private page</span>
          </Link>
          <div className="row">
            <button
              className="quiet"
              disabled={!ready || busy}
              onClick={() => void state.save(true)}
            >
              {busy ? 'Saving…' : 'Save now'}
            </button>
            <button
              className="quiet"
              aria-pressed={preview}
              onMouseDown={(e) => e.preventDefault()}
              onClick={togglePreview}
            >
              {preview ? 'Edit' : 'Preview'}
            </button>
            <button
              className="quiet"
              aria-expanded={detailsOpen}
              onClick={toggleDetails}
            >
              Share & details
            </button>
            <details className="writer-page-options">
              <summary>Page options</summary>
              <div className="writer-preferences">
                <label>
                  Writing font
                  <select
                    value={font}
                    disabled={appearanceStatus === 'saving'}
                    onChange={(e) => {
                      const font = e.target.value as Appearance['font']
                      setFont(font)
                      void savePagePreference({ font })
                    }}
                  >
                    {(studioPolishEnabled
                      ? writingFonts
                      : writingFonts.slice(0, 2)
                    ).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Page width
                  <select
                    value={width}
                    disabled={appearanceStatus === 'saving'}
                    onChange={(e) => {
                      const width = e.target.value as Appearance['width']
                      setWidth(width)
                      void savePagePreference({ width })
                    }}
                  >
                    <option value="narrow">Narrow</option>
                    <option value="standard">Standard</option>
                    <option value="wide">Wide</option>
                  </select>
                </label>
              </div>
            </details>
            <button
              className="focus-exit"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setFocus(false)}
            >
              Exit Focus Mode <kbd>Esc</kbd>
            </button>
          </div>
        </header>
      ) : (
        <>
          <PageHeading
            eyebrow="Your private journal"
            title="Make room for your thoughts."
          >
            <button
              className="button secondary"
              aria-pressed={preview}
              onMouseDown={(e) => e.preventDefault()}
              onClick={togglePreview}
            >
              <Eye size={16} />
              {preview ? 'Edit' : 'Preview'}
            </button>
          </PageHeading>
        </>
      )}
      <p
        className="draft-notice"
        data-save-state={
          busy ? 'saving' : dirty ? 'unsaved' : row ? 'saved' : 'new'
        }
        role="status"
        hidden={ready && !busy && !dirty && !row && !error && online}
      >
        {busy || !ready ? (
          <span className="loading-orbit" aria-hidden="true" />
        ) : (
          <LockKeyhole size={14} />
        )}
        {!online
          ? state.savedLocally
            ? 'Offline · changes saved on this device'
            : 'Offline · export unsaved writing before leaving'
          : busy
            ? 'Saving or confirming your action…'
            : !ready
              ? 'Loading your entry…'
              : error
                ? state.savedLocally
                  ? 'Saved on this device · cloud save not confirmed'
                  : 'Not confirmed — keep or export your words.'
                : dirty
                  ? 'Unsaved changes · autosave pending'
                  : row
                    ? 'Saved to your private account'
                    : ''}
      </p>
      {ready && state.recovery && (
        <div className="auth-notice" role="status">
          <p>Unsynced writing was found on this device.</p>
          {state.recovery.version === (row?.version ?? null) ? (
            <button
              className="button secondary"
              onClick={state.restoreRecovery}
            >
              Restore unsynced writing
            </button>
          ) : (
            <p>
              The cloud entry has changed. Copy the recovered text before
              discarding it.
            </p>
          )}
          {state.recovery.version !== (row?.version ?? null) && (
            <textarea
              readOnly
              aria-label="Recovered writing"
              value={state.recovery.draft.body}
            />
          )}
          <button className="button secondary" onClick={state.discardRecovery}>
            Discard recovery copy
          </button>
        </div>
      )}
      {appearanceError && <p role="alert">{appearanceError}</p>}
      {error && (
        <div role="alert" className="auth-notice">
          <p>{error}</p>
          <button
            className="button secondary"
            disabled={busy}
            onClick={() => void state.save()}
          >
            Retry save
          </button>
          {row || existingId ? (
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    'Reload the server version? Unsaved edits will be replaced. Export them first.',
                  )
                )
                  void state.reload()
              }}
            >
              Reload server version
            </button>
          ) : null}
        </div>
      )}
      <div className="editor-layout">
        <section className="writing-paper">
          {richEditorEnabled && (
            <>
              {preview && (
                <PageCover
                  priority
                  privateMedia
                  document={draft.writing_document}
                  preset={draft.cover_preset}
                />
              )}
              {!preview && (
                <PageAppearance
                  showCover
                  onUpload={
                    mediaEnabled && client
                      ? (file) =>
                          uploadEntryPhoto(
                            client,
                            file,
                            documentAssetIds(draft.writing_document).length,
                            row,
                            () => state.save(),
                          )
                      : undefined
                  }
                  disabled={!ready}
                  document={
                    draft.writing_document ?? documentFromText(draft.body)
                  }
                  preset={draft.cover_preset}
                  icon={entryIcon(draft.writing_document, draft.page_icon)}
                  onApply={(style) =>
                    patch({
                      writing_document: {
                        ...style.document,
                        content: (
                          draft.writing_document ?? documentFromText(draft.body)
                        ).content,
                      },
                      cover_preset: style.preset,
                      page_icon: style.icon,
                    })
                  }
                />
              )}
            </>
          )}
          {preview && (
            <article className="entry-preview">
              <div className="editor-title-row">
                <h2>{entryTitle(draft.title, draft.entry_date)}</h2>
                <WritingMusic
                  value={persistentMusicEnabled ? draft.music : undefined}
                />
              </div>
              <RichRead
                privateMedia
                document={draft.writing_document}
                fallback={draft.body || 'Your words will appear here.'}
              />
            </article>
          )}
          <div className="editor-canvas" hidden={preview}>
            <div className="editor-title-row">
              <label className="sr-only" htmlFor="entry-title">
                Entry title
              </label>
              <input
                id="entry-title"
                className="title-input"
                placeholder={entryTitle('', draft.entry_date)}
                value={
                  draft.title === entryTitle('', draft.entry_date)
                    ? ''
                    : draft.title
                }
                maxLength={200}
                disabled={!ready}
                onChange={(e) => patch({ title: e.target.value })}
              />
              <WritingMusic
                value={persistentMusicEnabled ? draft.music : undefined}
                disabled={!ready || preview}
                onChange={
                  persistentMusicEnabled && !preview
                    ? (music) =>
                        patch({
                          music:
                            music?.provider === 'youtube' &&
                            music.id !== draft.music?.id
                              ? { ...music, share: defaults.music ?? false }
                              : music,
                        })
                    : undefined
                }
              />
            </div>
            <label className="sr-only" htmlFor="entry-body">
              Journal body
            </label>
            {richEditorEnabled ? (
              <Suspense
                fallback={
                  <LoadingState>Preparing your writing space…</LoadingState>
                }
              >
                <RichWriter
                  onUpload={
                    mediaEnabled && client
                      ? (file) =>
                          uploadEntryPhoto(
                            client,
                            file,
                            documentAssetIds(draft.writing_document).length,
                            row,
                            () => state.save(),
                          )
                      : undefined
                  }
                  disabled={!ready}
                  value={draft.writing_document ?? documentFromText(draft.body)}
                  onChange={(document) =>
                    patch({
                      writing_document: document,
                      body: documentText(document),
                    })
                  }
                />
              </Suspense>
            ) : (
              <textarea
                id="entry-body"
                placeholder="What’s on your mind today? Take your time. This space is yours."
                value={draft.body}
                maxLength={100000}
                disabled={!ready}
                onChange={(e) => patch({ body: e.target.value })}
              />
            )}
          </div>
          {voiceNotesEnabled && (
            <VoiceNotes
              notes={draft.voice_notes ?? []}
              disabled={!ready}
              onChange={
                preview ? undefined : (voice_notes) => patch({ voice_notes })
              }
              onUpload={
                !preview && client
                  ? async (blob) => {
                      const confirmed = row ?? (await state.save())
                      if (!confirmed)
                        throw Error(
                          'Save your private page before uploading audio',
                        )
                      return uploadVoice(client, confirmed.id, blob)
                    }
                  : undefined
              }
            />
          )}
          <div className="paper-footer">
            <output aria-live="polite">
              {count} {count === 1 ? 'word' : 'words'}
            </output>
          </div>
        </section>
        <EntryDetails
          open={!richEditorEnabled || detailsOpen}
          onClose={() => setDetailsOpen(false)}
        >
          {richEditorEnabled && (
            <button
              className="button mobile-details-save"
              disabled={!ready || busy}
              onClick={() => void state.save(true)}
            >
              {busy ? 'Saving…' : 'Save details'}
            </button>
          )}
          <section className="panel">
            <label htmlFor="tags">Tags</label>
            <form
              className="tag-form"
              onSubmit={(e) => {
                e.preventDefault()
                const value = tag.trim().replace(/^#/, '')
                if (
                  value &&
                  draft.tags.length < 10 &&
                  !draft.tags.includes(value)
                )
                  patch({ tags: [...draft.tags, value] })
                setTag('')
              }}
            >
              <input
                id="tags"
                value={tag}
                maxLength={30}
                disabled={!ready}
                onChange={(e) => setTag(e.target.value)}
                placeholder="Add a little context"
              />
              <button aria-label="Add tag" disabled={!ready}>
                +
              </button>
            </form>
            <div className="tag-list">
              {draft.tags.map((t) => (
                <span className="tag" key={t}>
                  #{t}
                  <button
                    aria-label={`Remove ${t} tag`}
                    onClick={() =>
                      patch({ tags: draft.tags.filter((x) => x !== t) })
                    }
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
            <label htmlFor="category">Journal category</label>
            <select
              id="category"
              disabled={!ready}
              value={draft.category}
              onChange={(e) => patch({ category: e.target.value })}
            >
              {journalCategories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <MoodPicker
              value={draft.mood}
              onChange={(mood) => patch({ mood })}
              disabled={!ready}
            />
            {communityEnabled && (
              <section
                aria-label="Public story settings"
                className="public-story-settings"
              >
                <h2>Public story</h2>
                {profile?.visible && (
                  <label className="publication-check">
                    <input
                      type="checkbox"
                      checked={byline}
                      disabled={!ready || busy}
                      onChange={(event) => {
                        patchPlan({ byline: event.target.checked })
                        rememberDefault('byline', event.target.checked)
                      }}
                    />
                    Attribute this story to @{profile.username}
                  </label>
                )}
                {persistentMusicEnabled &&
                  draft.music?.provider === 'youtube' && (
                    <label className="publication-check">
                      <input
                        type="checkbox"
                        checked={draft.music.share}
                        disabled={!ready || busy}
                        onChange={(event) => {
                          rememberDefault('music', event.target.checked)
                          patch({
                            music: {
                              ...draft.music!,
                              share: event.target.checked,
                            },
                          })
                        }}
                      />
                      Include this music
                    </label>
                  )}
                {voiceNotesEnabled && (draft.voice_notes?.length ?? 0) > 0 && (
                  <label className="publication-check">
                    <input
                      type="checkbox"
                      checked={shareVoiceNotes}
                      disabled={
                        !ready || busy || (draft.voice_notes?.length ?? 0) === 0
                      }
                      onChange={(event) => {
                        const include = event.target.checked
                        patchPlan({ voiceNotes: include })
                        if (include)
                          patch({
                            voice_notes: (draft.voice_notes ?? []).map(
                              (note) => ({ ...note, share: true }),
                            ),
                          })
                      }}
                    />
                    Include a copy of voice notes in public
                  </label>
                )}
                {voiceNotesEnabled &&
                  (published || !!draft.voice_notes?.length) && (
                    <p className="tiny muted">
                      Live public voice notes:{' '}
                      {published ? state.publicVoiceCount : 0}. The checkbox
                      applies when you publish or update the story.
                    </p>
                  )}
              </section>
            )}
          </section>
          {invalidPublicTags && (
            <p role="alert">
              Choose up to five public tags, each under 31 characters. Private
              saving is still available.
            </p>
          )}
          <div className="save-panel">
            <button
              className="button"
              disabled={!ready || busy}
              onClick={() => void state.save(true)}
            >
              Save entry
            </button>
            <button
              className="button secondary"
              disabled={
                !row || busy || dirty || !draft.body.trim() || invalidPublicTags
              }
              aria-describedby={
                !row || dirty || !draft.body.trim()
                  ? 'publish-explanation'
                  : undefined
              }
              onClick={() => {
                setDetailsOpen(false)
                setApprovedPhotosKey(null)
                if (
                  communityEnabled &&
                  richEditorEnabled &&
                  !draft.writing_document?.publication
                )
                  patchPlan({})
                setConfirmation('publish')
              }}
            >
              {published ? 'Update public story' : 'Publish story'}
            </button>
            {(!row || dirty || !draft.body.trim()) && (
              <p id="publish-explanation" className="tiny muted">
                {!row
                  ? 'Save your entry before publishing.'
                  : dirty
                    ? 'Wait for your latest edits to save before publishing.'
                    : !draft.body.trim()
                      ? 'Add some words before publishing.'
                      : ''}
              </p>
            )}
            {published && (
              <>
                <Link
                  className="text-link"
                  to={`/explore/published/${state.id}`}
                >
                  View public story
                </Link>
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() => {
                    setDetailsOpen(false)
                    setConfirmation('unpublish')
                  }}
                >
                  Unpublish story
                </button>
              </>
            )}
            {row && (
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => {
                  setDetailsOpen(false)
                  setConfirmation('delete')
                }}
              >
                Delete entry
              </button>
            )}
          </div>
        </EntryDetails>
      </div>
      {confirmation && (
        <Modal
          title={
            confirmation === 'publish'
              ? 'Ready to publish?'
              : confirmation === 'unpublish'
                ? 'Unpublish this story?'
                : 'Delete this entry?'
          }
          onClose={() => {
            if (!busy) setConfirmation(null)
          }}
        >
          <p>
            {confirmation === 'publish'
              ? 'Publish this snapshot with only the category, tags, identity and photos you approve below. Your mood, journal date and account data stay private.'
              : confirmation === 'unpublish'
                ? 'Remove the public copy from DearDaily. Your private entry stays saved. This cannot remove copies already saved by other people.'
                : 'Permanently delete your entry and its public copy, if any. Export a copy first if you need it.'}
          </p>
          {confirmation === 'publish' && (
            <div>
              {voiceNotesEnabled &&
                shareVoiceNotes &&
                !!row?.voice_notes?.length && (
                  <section aria-label="Voice notes to publish">
                    <p>
                      These voice notes will be included in the public story:
                    </p>
                    <ul>
                      {row.voice_notes.map((note) => (
                        <li key={note.id}>{note.title || 'Voice note'}</li>
                      ))}
                    </ul>
                    <AudioReservationEstimate
                      key={`${row.id}:${row.version}`}
                      entryId={row.id}
                      version={row.version}
                    />
                  </section>
                )}
              {documentAssetIds(row?.writing_document).length > 0 && (
                <label className="publication-check">
                  <input
                    type="checkbox"
                    checked={approvePhotos}
                    onChange={(e) =>
                      setApprovedPhotosKey(
                        e.target.checked ? photoApprovalKey : null,
                      )
                    }
                  />
                  I approve publishing these photos and their alt text. Public
                  links may remain valid for up to 60 seconds after
                  unpublishing; downloaded copies cannot be recalled.
                </label>
              )}
            </div>
          )}
          {invalidPublicTags && confirmation === 'publish' && (
            <p role="alert">
              Choose up to five public tags, each under 31 characters.
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="row confirmation-actions">
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => setConfirmation(null)}
            >
              Cancel
            </button>
            <button
              className="button"
              disabled={
                busy ||
                (confirmation === 'publish' &&
                  (dirty ||
                    (documentAssetIds(row?.writing_document).length > 0 &&
                      !approvePhotos))) ||
                (confirmation === 'publish' && invalidPublicTags)
              }
              onClick={async () => {
                const kind = confirmation
                if (
                  kind === 'publish' &&
                  documentAssetIds(row?.writing_document).length > 0 &&
                  !approvePhotos
                )
                  return
                const done = await state.action(
                  kind,
                  communityEnabled && kind === 'publish'
                    ? {
                        public_username:
                          byline && profile?.visible ? profile.username : null,
                        public_category: draft.category,
                        public_tags: publicationTags(draft.tags.join(',')),
                        share_voice_notes: shareVoiceNotes,
                      }
                    : undefined,
                )
                if (done) setConfirmation(null)
                if (done && (kind === 'publish' || kind === 'unpublish'))
                  window.dispatchEvent(new Event('deardaily:public-stories'))
                if (done && kind === 'delete')
                  navigate('/app', { replace: true })
              }}
            >
              {confirmation === 'publish'
                ? busy
                  ? 'Publishing…'
                  : dirty
                    ? 'Saving choices…'
                    : 'Publish now'
                : `Confirm ${confirmation}`}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
