import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Eye, LockKeyhole, Feather, X } from 'lucide-react'
import { formatLocalDate } from '../../lib/dates'
import { PageHeading, Modal, LoadingState } from '../../components/Shared'
import { downloadPublicStory } from './publicExport'
import { entryTitle, exportMarkdown, localDay, newDraft } from './journalApi'
import type { Draft } from './journalApi'
import { getDeviceDraft, saveDeviceDraft } from './localDrafts'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { authConfig } from '../../lib/supabase/client'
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
    if (!hasDraftContent) return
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
      if (hasMeaningfulDraft(current)) saveDeviceDraft(current, id)
    },
    [id],
  )
  const changeDraft = (updates: Partial<typeof draft>) => {
    const next = { ...latestDraft.current, ...updates }
    latestDraft.current = next
    setSaveStatus('editing')
    setDraft(next)
  }
  const count = body.trim() ? body.trim().split(/\s+/).length : 0
  function addTag() {
    const value = tag.trim().replace(/^#/, '')
    if (value && !tags.includes(value)) changeDraft({ tags: [...tags, value] })
    setTag('')
  }
  return (
    <div className="page editor-page">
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
      <p className="draft-notice">
        <LockKeyhole size={14} />
        <span>Private writing · Saved on this device as you type.</span>
        <span className="device-save-status" aria-live="polite">
          {saveStatus === 'editing'
            ? 'Saving…'
            : saveStatus === 'saved'
              ? 'Saved'
              : 'Could not save here'}
        </span>
      </p>
      <div className="editor-layout">
        <section className="writing-paper">
          <div className="row spread paper-meta">
            <span>{formatLocalDate(new Date())}</span>
            <Feather size={20} />
          </div>
          {richEditorEnabled && (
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
          {preview ? (
            <article className="entry-preview">
              {richEditorEnabled && hasAppearance && (
                <PageCover
                  priority
                  document={draft.writing_document}
                  preset={draft.cover_preset}
                />
              )}
              <h2>{entryTitle(title, localDay())}</h2>
              {richEditorEnabled && draft.writing_document ? (
                <RichRead
                  document={draft.writing_document}
                  fallback={body || 'Your words will appear here.'}
                />
              ) : (
                <p>{body || 'Your words will appear here.'}</p>
              )}
            </article>
          ) : (
            <>
              <label className="sr-only" htmlFor="entry-title">
                Entry title
              </label>
              <input
                id="entry-title"
                className="title-input"
                placeholder={entryTitle('', draft.entry_date)}
                value={title === entryTitle('', draft.entry_date) ? '' : title}
                onChange={(e) => changeDraft({ title: e.target.value })}
              />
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
            </>
          )}
          <div className="paper-footer">
            <span>Let the words come as they are.</span>
            <output aria-live="polite">
              {count} {count === 1 ? 'word' : 'words'}
            </output>
          </div>
        </section>
        <aside className="entry-settings">
          <section className="panel">
            <p className="guest-private-note">
              <LockKeyhole size={16} />
              Private on this device
            </p>
            <p className="tiny muted">
              This page stays in this browser. Sign in to sync it or publish a
              public story.
            </p>
            <MoodPicker
              value={mood}
              onChange={(value) => changeDraft({ mood: value })}
            />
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
          </section>
          <div className="save-panel">
            <p>Your words stay in this browser until you choose to publish.</p>
            <span className="tiny muted">
              This draft saves automatically on this device. Sign in to publish
              it.
            </span>
            <button
              className="button secondary"
              onClick={() =>
                exportMarkdown({
                  title,
                  body,
                  mood,
                  tags,
                  category: 'Personal',
                  entry_date: localDay(),
                  status: 'draft',
                })
              }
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
            <button
              className="button"
              onClick={() => {
                saveDeviceDraft(draft, id)
                setSaveStatus('saved')
              }}
            >
              Save now
            </button>
            <button
              className="button secondary"
              disabled={!body.trim()}
              onClick={() => setPublishGate(true)}
            >
              Publish
            </button>
          </div>
        </aside>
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
          <h3>{entryTitle(title, localDay())}</h3>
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
              downloadPublicStory(entryTitle(title, localDay()), body)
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
