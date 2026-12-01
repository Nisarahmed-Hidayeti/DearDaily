import { WritingMusic } from '../music/WritingMusic'
import { persistentMusicEnabled } from '../music/music'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Eye, LockKeyhole, Feather, X } from 'lucide-react'
import { formatLocalDate } from '../../lib/dates'
import { PageHeading, Modal, LoadingState } from '../../components/Shared'
import { downloadPublicStory } from './publicExport'
import { entryTitle, exportMarkdown, newDraft } from './journalApi'
import type { Draft } from './journalApi'
import { getDeviceDraft, saveDeviceDraft } from './localDrafts'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { authConfig } from '../../lib/supabase/client'
import { useAppearance } from '../appearance/AppearanceProvider'
import { WriterPageOptions } from './WriterPageOptions'
import { EntryDetails } from './EntryDetails'
import { MoodPicker } from './MoodPicker'
import { journalCategories } from './entryMetadata'
import { richEditorEnabled } from '../rich-editor/config'
import { PageAppearance } from '../rich-editor/PageAppearance'
import { PageCover } from '../rich-editor/PageCover'
import { RichRead } from '../rich-editor/RichRead'
import { documentFromText, documentText } from '../rich-editor/document'
import { entryIcon } from '../rich-editor/emojis'
const RichWriter = lazy(() =>
  import('../rich-editor/RichWriter').then((module) => ({
    default: module.RichWriter,
  })),
)
function hasMeaningfulDraft(draft: Draft) {
  const hasRichContent = Boolean(
    draft.writing_document &&
    JSON.stringify(draft.writing_document.content) !==
      JSON.stringify(documentFromText('').content),
  )
  return Boolean(
    draft.title.trim() ||
    draft.body.trim() ||
    draft.tags.length ||
    draft.music ||
    draft.mood !== 'Calm' ||
    draft.category !== 'Personal' ||
    draft.page_icon ||
    (draft.cover_preset && draft.cover_preset !== 'none') ||
    draft.writing_document?.page ||
    hasRichContent,
  )
}
export default function Editor() {
  const { id: routeId } = useParams()
  const navigate = useNavigate()
  const [id] = useState(() => routeId ?? crypto.randomUUID())
  const [draft, setDraft] = useState<Draft>(
    () => getDeviceDraft(routeId ?? id) ?? newDraft(),
  )
  const latestDraft = useRef(draft)
  const { title, body, mood, tags } = draft
  const [tag, setTag] = useState('')
  const [preview, setPreview] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const {
    appearance,
    save: saveAppearance,
    status: appearanceStatus,
  } = useAppearance()
  const [appearanceError, setAppearanceError] = useState(false)
  const [reviewPublic, setReviewPublic] = useState(false)
  const [publishGate, setPublishGate] = useState(false)
  const signupAvailable =
    authConfig?.allowSignup === true && !!authConfig.captchaSiteKey
  const [saveStatus, setSaveStatus] = useState<
    'editing' | 'saved' | 'unavailable'
  >('saved')
  const hasAppearance = Boolean(
    draft.page_icon ||
    (draft.cover_preset && draft.cover_preset !== 'none') ||
    draft.writing_document?.page,
  )
  const hasDraftContent = hasMeaningfulDraft(draft)
  useEffect(() => {
    if (!hasDraftContent && !routeId) return
    const timer = window.setTimeout(() => {
      if (saveDeviceDraft(draft, id)) {
        setSaveStatus('saved')
        if (!routeId) navigate(`/app/write/${id}`, { replace: true })
      } else setSaveStatus('unavailable')
    }, 900)
    return () => window.clearTimeout(timer)
  }, [draft, hasDraftContent, id, navigate, routeId])
  useEffect(
    () => () => {
      const current = latestDraft.current
      if (hasMeaningfulDraft(current) || routeId) saveDeviceDraft(current, id)
    },
    [id, routeId],
  )
  const changeDraft = (updates: Partial<typeof draft>) => {
    const next = { ...latestDraft.current, ...updates }
    latestDraft.current = next
    setSaveStatus('editing')
    setDraft(next)
  }
  const count = body.trim() ? body.trim().split(/\s+/).length : 0
  function saveNow() {
    if (!hasDraftContent && !routeId) return
    const saved = saveDeviceDraft(latestDraft.current, id)
    setSaveStatus(saved ? 'saved' : 'unavailable')
    if (saved && !routeId) navigate(`/app/write/${id}`, { replace: true })
  }
  function addTag() {
    const value = tag.trim().replace(/^#/, '')
    if (value && !tags.includes(value)) changeDraft({ tags: [...tags, value] })
    setTag('')
  }
  const details = (
    <>
      <section className="panel">
        <label htmlFor="tags">Tags</label>
        <form
          className="tag-form"
          onSubmit={(e) => {
            e.preventDefault()
            addTag()
          }}
        >
          <input
            id="tags"
            placeholder="Add a little context"
            value={tag}
            maxLength={30}
            onChange={(e) => setTag(e.target.value)}
          />
          <button aria-label="Add tag" type="submit">
            +
          </button>
        </form>
        <div className="tag-list">
          {tags.map((item) => (
            <span className="tag" key={item}>
              #{item}
              <button
                aria-label={`Remove ${item} tag`}
                onClick={() =>
                  changeDraft({ tags: tags.filter((t) => t !== item) })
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
          value={draft.category}
          onChange={(e) => changeDraft({ category: e.target.value })}
        >
          {journalCategories.map((category) => (
            <option key={category}>{category}</option>
          ))}
        </select>
        <MoodPicker
          value={mood}
          onChange={(value) => changeDraft({ mood: value })}
        />
      </section>
      <div className="save-panel">
        <p className="tiny muted">
          Sign in to sync this page to your account or publish it.
        </p>
        <button
          className="button secondary"
          onClick={() => exportMarkdown(draft)}
        >
          Export private copy
        </button>
        <button
          className="button secondary"
          disabled={!body.trim()}
          onClick={() => setReviewPublic(true)}
        >
          Review public export
        </button>
        {!richEditorEnabled && (
          <button
            className="button"
            disabled={!hasDraftContent && !routeId}
            onClick={saveNow}
          >
            Save now
          </button>
        )}
        <button
          className="button secondary"
          disabled={!body.trim()}
          onClick={() => setPublishGate(true)}
        >
          Publish
        </button>
      </div>
    </>
  )
  return (
    <div
      data-font={appearance.font}
      data-width={appearance.width}
      className={`page editor-page ${richEditorEnabled ? 'editor-lab notion-editor' : ''} ${detailsOpen ? 'details-open' : ''}`}
    >
      {richEditorEnabled ? (
        <header className="writer-topbar">
          <Link to="/app/journal" className="writer-breadcrumb">
            Journal <span>/</span> <span>Private page</span>
          </Link>
          <div className="row">
            <button
              className="quiet"
              disabled={!hasDraftContent && !routeId}
              onClick={saveNow}
            >
              Save now
            </button>
            <button
              className="quiet"
              aria-pressed={preview}
              onClick={() => setPreview(!preview)}
            >
              {preview ? 'Edit' : 'Preview'}
            </button>
            <button
              className="quiet"
              aria-expanded={detailsOpen}
              onClick={() => setDetailsOpen(!detailsOpen)}
            >
              Share &amp; details
            </button>
            <WriterPageOptions
              font={appearance.font}
              width={appearance.width}
              saving={appearanceStatus === 'saving'}
              onChange={async (choice) => {
                setAppearanceError(
                  !(await saveAppearance(
                    { ...appearance, ...choice },
                    appearance,
                  )),
                )
              }}
            />
          </div>
        </header>
      ) : (
        <PageHeading
          eyebrow="Your journal / A blank canvas"
          title="Make room for your thoughts."
        >
          <button
            className="button secondary"
            aria-pressed={preview}
            onClick={() => setPreview(!preview)}
          >
            <Eye size={16} />
            {preview ? 'Keep writing' : 'Preview'}
          </button>
        </PageHeading>
      )}
      <p className="draft-notice" role="status">
        <LockKeyhole size={14} />
        <span>Private on this device</span>
        <span className="device-save-status">
          {saveStatus === 'editing'
            ? 'Saving…'
            : saveStatus === 'saved'
              ? hasDraftContent || routeId
                ? 'Saved'
                : 'Saves as you type'
              : 'Could not save here'}
        </span>
      </p>
      {appearanceError && (
        <p role="alert">
          Could not save your writing preference on this device.
        </p>
      )}
      <div className="editor-layout">
        <section className="writing-paper">
          {!richEditorEnabled && (
            <div className="row spread paper-meta">
              <span>{formatLocalDate(new Date())}</span>
              <Feather size={20} />
            </div>
          )}
          {richEditorEnabled && !preview && (
            <PageAppearance
              showCover
              document={draft.writing_document ?? documentFromText(body)}
              preset={draft.cover_preset}
              icon={entryIcon(draft.writing_document, draft.page_icon)}
              onApply={({ document, preset, icon }) =>
                changeDraft({
                  writing_document: {
                    ...document,
                    content: (draft.writing_document ?? documentFromText(body))
                      .content,
                  },
                  cover_preset: preset,
                  page_icon: icon,
                })
              }
            />
          )}
          {preview && richEditorEnabled && hasAppearance && (
            <PageCover
              priority
              document={draft.writing_document}
              preset={draft.cover_preset}
            />
          )}
          {preview && (
            <article className="entry-preview">
              <div className="editor-title-row">
                <h2>{entryTitle(title, draft.entry_date)}</h2>
                {persistentMusicEnabled && <WritingMusic value={draft.music} />}
              </div>
              {richEditorEnabled && draft.writing_document ? (
                <RichRead
                  document={draft.writing_document}
                  fallback={body || 'Your words will appear here.'}
                />
              ) : (
                <p>{body || 'Your words will appear here.'}</p>
              )}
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
                maxLength={200}
                placeholder={entryTitle('', draft.entry_date)}
                value={title === entryTitle('', draft.entry_date) ? '' : title}
                onChange={(e) => changeDraft({ title: e.target.value })}
              />
              {richEditorEnabled && persistentMusicEnabled && !preview && (
                <WritingMusic
                  value={draft.music}
                  onChange={(music) => changeDraft({ music })}
                />
              )}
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
                  value={draft.writing_document ?? documentFromText(body)}
                  onChange={(document) =>
                    changeDraft({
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
                value={body}
                onChange={(e) => changeDraft({ body: e.target.value })}
              />
            )}
          </div>
          <div className="paper-footer">
            <output aria-live="polite">
              {count} {count === 1 ? 'word' : 'words'}
            </output>
          </div>
        </section>
        {richEditorEnabled ? (
          <EntryDetails
            open={detailsOpen}
            onClose={() => setDetailsOpen(false)}
          >
            {details}
          </EntryDetails>
        ) : (
          <aside className="entry-settings">{details}</aside>
        )}
      </div>
      {reviewPublic && (
        <Modal
          title="Review a public story export"
          onClose={() => setReviewPublic(false)}
        >
          <p>
            This downloads a standalone public story page. It does not publish
            online. Review every word below; only the title and text are
            included. Keep your private export separate.
          </p>
          <h3>{entryTitle(title, draft.entry_date)}</h3>
          <p
            style={{
              whiteSpace: 'pre-wrap',
              maxHeight: '40vh',
              overflow: 'auto',
            }}
          >
            {body}
          </p>
          <button
            className="button"
            onClick={() => {
              downloadPublicStory(entryTitle(title, draft.entry_date), body)
              setReviewPublic(false)
            }}
          >
            Confirm public export
          </button>
        </Modal>
      )}
      {publishGate && (
        <Modal title="Sign in to publish" onClose={() => setPublishGate(false)}>
          <p>
            Your private draft is saved on this device. Sign in to an existing
            account to publish a story.
            {signupAvailable
              ? ' You can also create an account.'
              : ' New account registration is currently closed.'}
          </p>
          <div className="row">
            <Link
              className="button"
              to={`/auth/sign-in?next=${encodeURIComponent('/app/journal')}`}
            >
              Sign in
            </Link>
            {signupAvailable && (
              <Link
                className="button secondary"
                to={`/auth/sign-up?next=${encodeURIComponent('/app/journal')}`}
              >
                Create account
              </Link>
            )}
          </div>
        </Modal>
      )}
    </div>
  )
}
