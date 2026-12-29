import { VoiceNotes } from '../audio/VoiceNotes'
import { AudioReservationEstimate } from '../settings/StorageUsage'
import { voiceNotesEnabled, type VoiceNote } from '../audio/audio'
import { createUuid } from '../../lib/uuid'
import { uploadVoice } from '../audio/audioApi'
import { MoodPicker } from './MoodPicker'
import { journalCategories } from './entryMetadata'
import { publicCategories } from './publicationPlan'
import { uploadEntryPhoto } from './entryPhotoUpload'
import { WritingMusic } from '../music/WritingMusic'
import { persistentMusicEnabled } from '../music/music'
import { entryIcon } from '../rich-editor/emojis'
import {
  EntryDetails,
  DetailsTrigger,
  useSuppressSavePage,
} from './EntryDetails'
import {
  proposedPublicationPlan,
  defaultPublicationPlan,
  publicationTags,
  type PublicationPlan,
} from './publicationPlan'
import { mediaEnabled, documentAssetIds } from '../media/mediaApi'
import { useAppearance } from '../appearance/AppearanceProvider'
import { PageAppearance } from '../rich-editor/PageAppearance'
import { LoadingState } from '../../components/Shared'
import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { communityEnabled, myProfile } from '../community/communityApi'
import type { PublicProfile } from '../community/communityApi'
import { CommentChoices } from '../community/CommentChoices'
import { usePublicationComments } from './usePublicationComments'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { AtSign, Music, Mic, Smile, X } from 'lucide-react'
import { Modal } from '../../components/Shared'
import { useJournalEntry } from './useJournalEntry'
import { entryTitle } from './journalApi'
import { JournalTitle } from './JournalTitle'
import { JournalPrompt } from './JournalPrompt'
import '../rich-editor/write-experience.css'
import { richEditorEnabled } from '../rich-editor/config'
const RichWriter = lazy(() =>
  import('../rich-editor/RichWriter').then((module) => ({
    default: module.RichWriter,
  })),
)
import {
  documentFromText,
  documentText,
  type WritingDocument,
} from '../rich-editor/document'
import { deviceTransferId } from './localDrafts'

export default function CloudEditor() {
  const { id } = useParams()
  const location = useLocation()
  if (!id && deviceTransferId(location.search)) return <LegacyTransferNotice />
  return <CloudEditorForm id={id} />
}

function CloudEditorForm({ id }: { id?: string }) {
  const location = useLocation()
  // Adopt the saved URL without replacing the live editor or upload dialog.
  // A different existing entry still receives an independent component lifetime.
  const [entry, setNewPage] = useState(() => {
    return {
      newId: createUuid(),
      routeKey: location.key,
    }
  })
  if (!id && entry.routeKey !== location.key) {
    setNewPage({
      newId: createUuid(),
      routeKey: location.key,
    })
  }
  return (
    <EntryForm key={id ?? entry.newId} existingId={id} newId={entry.newId} />
  )
}

function LegacyTransferNotice() {
  return (
    <section className="page" aria-labelledby="legacy-transfer-title">
      <h1 id="legacy-transfer-title">Your local journal is still here.</h1>
      <p role="status">
        This old transfer link is disabled. Your local original remains in this
        browser. Sign out to return to your local journal.
      </p>
      <Link className="button secondary" to="/account">
        Go to your account
      </Link>
    </section>
  )
}

function EntryForm({
  existingId,
  newId,
}: {
  existingId?: string
  newId: string
}) {
  const location = useLocation()
  const state = useJournalEntry(existingId, newId)
  const { draft, setDraft, ready, error, dirty, row, published } = state
  useSuppressSavePage()
  const { appearance } = useAppearance()
  const font = appearance.font
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [detailsInitialPage, setDetailsInitialPage] = useState<
    'details' | 'share'
  >('details')
  const width = appearance.width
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
  const comments = usePublicationComments(
    state.id,
    published,
    state.publicationStatus === 'ready' &&
      (detailsOpen || confirmation === 'publish'),
  )
  const busy = state.busy || comments.saving
  const needsConfirmation = comments.reopening && !comments.current?.confirmed
  const commentOptions = comments.enabled && (
    <section
      className="publication-comments-settings"
      aria-label="Comments after publishing"
    >
      {comments.current ? (
        <>
          <CommentChoices
            {...comments.current.selected}
            disabled={busy}
            onMode={(mode) => comments.choose({ mode })}
          />
          {comments.reopening && (
            <label className="reopen-consent">
              <input
                type="checkbox"
                checked={comments.current.confirmed}
                disabled={busy}
                onChange={(event) => comments.confirm(event.target.checked)}
              />
              I understand that previous comments may become visible again.
            </label>
          )}
          {detailsOpen && published && comments.changed && (
            <button
              className="text-link save-comments-only"
              type="button"
              disabled={busy || needsConfirmation}
              onClick={() => void comments.save(false)}
            >
              Save comment settings only
            </button>
          )}
        </>
      ) : (
        <p role="status">
          {comments.loading
            ? 'Checking comment settings…'
            : published
              ? 'Comments unavailable. The current settings will stay unchanged.'
              : 'Comments unavailable. This story will publish with comments off.'}
        </p>
      )}
    </section>
  )
  const handledQuickAction = useRef<string | null>(null)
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
    const requested = new URLSearchParams(location.search).get('quickAction')
    const marker = `${existingId ?? ''}:${requested ?? ''}`
    if (
      !existingId ||
      !state.ready ||
      !['publish', 'unpublish', 'delete'].includes(requested ?? '') ||
      handledQuickAction.current === marker
    )
      return
    handledQuickAction.current = marker
    setConfirmation(requested as 'publish' | 'unpublish' | 'delete')
  }, [existingId, location.search, state.ready])

  function finishJournalQuickAction() {
    const navState = location.state as {
      journalQuickAction?: boolean
      returnTo?: string
      returnScrollY?: number
    } | null
    if (!navState?.journalQuickAction) {
      navigate('/app')
      return
    }
    const returnTo = navState.returnTo?.startsWith('/app/journal')
      ? navState.returnTo
      : '/app/journal'
    navigate(returnTo, {
      replace: true,
      state: { restoreJournalScroll: navState.returnScrollY ?? 0 },
    })
  }
  function dismissQuickAction() {
    const quickAction = Boolean(
      (location.state as { journalQuickAction?: boolean } | null)
        ?.journalQuickAction,
    )
    if (quickAction) finishJournalQuickAction()
    else setConfirmation(null)
  }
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
          shareMood: !!state.publicMetadata.public_mood,
        }
      : communityEnabled
        ? {
            ...proposedPublicationPlan(),
            byline: defaults.byline ?? false,
          }
        : defaultPublicationPlan)
  const { byline } = plan
  const shareVoiceNotes = plan.voiceNotes ?? false
  const shareMood = plan.shareMood ?? false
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
    if (next && published) comments.reset()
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
    publicationTags(plan.tags)
  } catch {
    invalidPublicTags = true
  }
  const detailsTrigger = (
    <DetailsTrigger open={detailsOpen} onToggle={toggleDetails} />
  )
  const uploadRecording = client
    ? async (blob: Blob) => {
        if (!navigator.onLine)
          throw Error(
            'Reconnect to add this recording. You can download a backup now.',
          )
        const confirmed = row ?? (await state.save())
        if (!confirmed)
          throw Error(
            'Your entry could not sync. Reconnect before adding audio.',
          )
        return uploadVoice(client, confirmed.id, blob)
      }
    : undefined
  const voiceNotes =
    voiceNotesEnabled && !richEditorEnabled ? (
      <VoiceNotes
        notes={draft.voice_notes ?? []}
        disabled={!ready}
        onChange={(voice_notes) => patch({ voice_notes })}
        onUpload={uploadRecording}
      />
    ) : null
  const attachRecording = (note: VoiceNote, document?: WritingDocument) =>
    setDraft((current) => ({
      ...current,
      ...(document
        ? {
            writing_document: {
              ...current.writing_document,
              version: 1,
              content: document.content,
            },
            body: documentText(document),
          }
        : {}),
      voice_notes: [...(current.voice_notes ?? []), note],
    }))
  return (
    <div
      className={`page editor-page ${richEditorEnabled ? 'editor-lab notion-editor' : ''} ${detailsOpen ? 'details-open' : ''}`}
      data-unsaved-writing={dirty || busy}
      data-font={font}
      data-width={width}
    >
      <header className="writer-topbar">
        <Link to="/app/journal" className="writer-breadcrumb">
          Journal <span>/</span> <span>Private page</span>
        </Link>
      </header>
      <JournalPrompt
        onUseCover={
          existingId
            ? undefined
            : (cover) =>
                setDraft((current) => {
                  const document =
                    current.writing_document ?? documentFromText(current.body)
                  return {
                    ...current,
                    writing_document: {
                      ...document,
                      page: {
                        ...document.page,
                        cover,
                        position: document.page?.position ?? 50,
                      },
                    },
                    cover_preset: null,
                  }
                })
        }
      />
      {!online && dirty && (
        <p className="draft-notice" role="status">
          {state.savedLocally
            ? 'Offline. Changes are on this device.'
            : 'Offline. Export your changes before leaving.'}
        </p>
      )}
      {ready &&
        state.recovery &&
        state.recovery.version !== (row?.version ?? null) && (
          <div className="auth-notice" role="status">
            <p>
              This entry changed elsewhere. Copy the recovered text before
              discarding it.
            </p>
            <textarea
              readOnly
              aria-label="Recovered writing"
              value={state.recovery.draft.body}
            />
            <button
              className="button secondary"
              onClick={state.discardRecovery}
            >
              Discard recovery copy
            </button>
          </div>
        )}
      {error && (
        <div role="alert" className="auth-notice">
          <p>{error}</p>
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
      {comments.message && !detailsOpen && (
        <p className="auth-notice" role="status">
          {comments.message}
        </p>
      )}
      <div className="editor-layout">
        <section className="writing-paper">
          {richEditorEnabled && (
            <PageAppearance
              showCover
              offline={!online}
              onUpload={
                mediaEnabled && client && online
                  ? (file) =>
                      uploadEntryPhoto(
                        client,
                        file,
                        documentAssetIds(draft.writing_document).length,
                        row,
                        () => state.save(),
                        'cover',
                      )
                  : undefined
              }
              disabled={!ready}
              document={draft.writing_document ?? documentFromText(draft.body)}
              preset={draft.cover_preset}
              icon={entryIcon(draft.writing_document, draft.page_icon)}
              onApply={({ document, preset, icon }) =>
                setDraft((current) => {
                  const writingDocument = {
                    ...(current.writing_document ??
                      documentFromText(current.body)),
                  }
                  if (document.page) writingDocument.page = document.page
                  else delete writingDocument.page
                  if (document.icon) writingDocument.icon = document.icon
                  else delete writingDocument.icon
                  return {
                    ...current,
                    writing_document: writingDocument,
                    cover_preset: preset,
                    page_icon: icon,
                  }
                })
              }
            />
          )}
          <div className="editor-canvas">
            <div className="editor-title-row">
              <label className="sr-only" htmlFor="entry-title">
                Entry title
              </label>
              <JournalTitle
                placeholder={entryTitle('', draft.entry_date)}
                value={
                  draft.title === entryTitle('', draft.entry_date)
                    ? ''
                    : draft.title
                }
                disabled={!ready}
                onChange={(title) => patch({ title })}
              />
              <WritingMusic
                value={persistentMusicEnabled ? draft.music : undefined}
                disabled={!ready}
                onChange={
                  persistentMusicEnabled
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
                  voice={
                    voiceNotesEnabled
                      ? {
                          notes: draft.voice_notes ?? [],
                          onUpload: uploadRecording,
                          uploadAvailable: online,
                          onAttach: attachRecording,
                          onRename: (id, title) =>
                            setDraft((current) => ({
                              ...current,
                              voice_notes: (current.voice_notes ?? []).map(
                                (note) =>
                                  note.id === id ? { ...note, title } : note,
                              ),
                            })),
                          onRemove: (id) =>
                            setDraft((current) => ({
                              ...current,
                              voice_notes: (current.voice_notes ?? []).filter(
                                (note) => note.id !== id,
                              ),
                            })),
                        }
                      : undefined
                  }
                  footerAction={detailsTrigger}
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
                placeholder="/"
                value={draft.body}
                maxLength={100000}
                disabled={!ready}
                onChange={(e) => patch({ body: e.target.value })}
              />
            )}
            {!richEditorEnabled && (
              <>
                {voiceNotes}
                <div className="writer-bottom-controls">{detailsTrigger}</div>
              </>
            )}
          </div>
        </section>
        <EntryDetails
          open={detailsOpen}
          splitDesktop
          initialPage={detailsInitialPage}
          onClose={() => {
            if (!busy) setDetailsOpen(false)
          }}
          sharing={
            <div className="details-sharing">
              {communityEnabled && (
                <section
                  aria-label="Public story settings"
                  className="public-story-settings"
                >
                  <p className="muted">
                    Choose public details separately. Your private category,
                    tags and journal date stay private.
                  </p>
                  <label htmlFor="public-category">Public category</label>
                  <select
                    id="public-category"
                    value={plan.category}
                    disabled={!ready || busy}
                    onChange={(event) =>
                      patchPlan({ category: event.target.value })
                    }
                  >
                    {publicCategories.map((category) => (
                      <option key={category}>{category}</option>
                    ))}
                  </select>
                  <label htmlFor="public-tags">Public tags</label>
                  <input
                    id="public-tags"
                    value={plan.tags}
                    maxLength={154}
                    disabled={!ready || busy}
                    onChange={(event) =>
                      patchPlan({ tags: event.target.value })
                    }
                    placeholder="Optional, up to five"
                  />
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
                      <AtSign size={16} aria-hidden="true" />
                      <span>Attribute this story to @{profile.username}</span>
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
                        <Music size={16} aria-hidden="true" />
                        <span>Include this music</span>
                      </label>
                    )}
                  {voiceNotesEnabled &&
                    (draft.voice_notes?.length ?? 0) > 0 && (
                      <label className="publication-check">
                        <input
                          type="checkbox"
                          checked={shareVoiceNotes}
                          disabled={
                            !ready ||
                            busy ||
                            (draft.voice_notes?.length ?? 0) === 0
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
                        <Mic size={16} aria-hidden="true" />
                        <span>Include a copy of voice notes in public</span>
                      </label>
                    )}
                  {communityEnabled && (
                    <label className="publication-check">
                      <input
                        type="checkbox"
                        checked={shareMood}
                        disabled={!ready || busy}
                        onChange={(event) =>
                          patchPlan({ shareMood: event.target.checked })
                        }
                      />
                      <Smile size={16} aria-hidden="true" />
                      <span>Share this mood publicly</span>
                    </label>
                  )}
                  {detailsOpen && commentOptions}
                  {voiceNotesEnabled &&
                    (published || !!draft.voice_notes?.length) && (
                      <p className="tiny muted">
                        Live voice notes:{' '}
                        {published ? state.publicVoiceCount : 0}. Changes apply
                        when you publish.
                      </p>
                    )}
                </section>
              )}
              {invalidPublicTags && (
                <p role="alert">
                  Choose up to five public tags, each under 31 characters.
                  Private saving is still available.
                </p>
              )}
              {comments.message && (
                <p className="comments-message" role="status">
                  {comments.message}
                </p>
              )}
              <div className="save-panel">
                {state.publicationStatus === 'error' && (
                  <div role="status">
                    <p>
                      Could not check this story’s visibility. Your private
                      entry is still available.
                    </p>
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => void state.refreshPublication()}
                    >
                      Retry visibility check
                    </button>
                  </div>
                )}
                {state.publicationStatus === 'loading' && (
                  <p role="status">Checking story visibility…</p>
                )}
                <button
                  className="button publication-action"
                  disabled={
                    !row ||
                    state.publicationStatus !== 'ready' ||
                    busy ||
                    dirty ||
                    !draft.body.trim() ||
                    invalidPublicTags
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
                      ? 'Your entry needs to sync before publishing.'
                      : dirty
                        ? 'Wait for your latest edits to save before publishing.'
                        : !draft.body.trim()
                          ? 'Add some words before publishing.'
                          : ''}
                  </p>
                )}
                {published && state.publicationStatus === 'ready' && (
                  <>
                    <Link
                      className="text-link story-option"
                      to={`/explore/published/${state.id}`}
                    >
                      View public story
                    </Link>
                    <button
                      className="text-link story-option unpublish-option"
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
                    className="text-link story-option delete-option"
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
            </div>
          }
        >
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
          </section>
        </EntryDetails>
      </div>
      {confirmation && (
        <Modal
          className="publication-confirmation"
          title={
            confirmation === 'publish'
              ? 'Ready to publish?'
              : confirmation === 'unpublish'
                ? 'Unpublish this story?'
                : 'Delete this entry?'
          }
          onClose={() => {
            if (!busy) dismissQuickAction()
          }}
        >
          <p>
            {confirmation === 'publish'
              ? 'Publish this snapshot with only your chosen details and media. Your journal date and account data stay private.'
              : confirmation === 'unpublish'
                ? 'Remove the public copy from DearDaily. Your private entry stays saved. This cannot remove copies already saved by other people.'
                : 'Permanently delete your entry and its public copy, if any. Export a copy first if you need it.'}
          </p>
          {confirmation === 'publish' && (
            <div>
              <div className="review-publication">
                <button
                  type="button"
                  disabled={busy}
                  className="text-link"
                  onClick={() => {
                    setConfirmation(null)
                    setDetailsInitialPage('share')
                    setDetailsOpen(true)
                  }}
                >
                  Review sharing choices
                </button>
                {shareMood && (
                  <p>
                    Public mood: <strong>{draft.mood}</strong>
                  </p>
                )}
              </div>
              {commentOptions}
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
                  unpublishing. Downloaded copies cannot be recalled.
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
              onClick={dismissQuickAction}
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
                (confirmation === 'publish' &&
                  (invalidPublicTags ||
                    comments.loading ||
                    needsConfirmation ||
                    state.publicationStatus !== 'ready'))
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
                        public_category: plan.category,
                        public_tags: publicationTags(plan.tags),
                        share_voice_notes: shareVoiceNotes,
                        share_mood: shareMood,
                      }
                    : undefined,
                )
                const commentSaveConfirmed =
                  !done || kind !== 'publish' || (await comments.save(true))
                if (
                  done &&
                  (kind === 'unpublish' ||
                    (kind === 'publish' && commentSaveConfirmed))
                )
                  comments.reset()
                if (done) setConfirmation(null)
                if (done && (kind === 'publish' || kind === 'unpublish'))
                  window.dispatchEvent(new Event('deardaily:public-stories'))
                const quickAction = Boolean(
                  (location.state as { journalQuickAction?: boolean } | null)
                    ?.journalQuickAction,
                )
                if (
                  done &&
                  quickAction &&
                  commentSaveConfirmed &&
                  (kind === 'publish' || kind === 'unpublish')
                )
                  finishJournalQuickAction()
                if (done && kind === 'delete') finishJournalQuickAction()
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
