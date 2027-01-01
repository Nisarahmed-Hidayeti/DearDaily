import { loadRichWriter } from '../../app/routeModules'
import { WritingMusic } from '../music/WritingMusic'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Feather, X } from 'lucide-react'
import { formatLocalDate } from '../../lib/dates'
import { createUuid } from '../../lib/uuid'
import { Modal, LoadingState } from '../../components/Shared'
import { downloadPublicStory } from './publicExport'
import { entryTitle, exportMarkdown, newDraft, publicStoryTitle } from './journalApi'
import type { Draft } from './journalApi'
import {
  getDeviceDraft,
  getDeviceDraftStorageRecoveryCopy,
  getDeviceDraftStorageSnapshot,
  saveDeviceDraftIfUnchanged,
  deviceTransferId,
} from './localDrafts'
import type { DeviceDraft } from './localDrafts'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { authConfig } from '../../lib/supabase/client'
import { useAppearance } from '../appearance/AppearanceProvider'
import {
  EntryDetails,
  DetailsTrigger,
  useSuppressSavePage,
} from './EntryDetails'
import { MoodPicker } from './MoodPicker'
import { journalCategories } from './entryMetadata'
import { richEditorEnabled } from '../rich-editor/config'
import { PageAppearance } from '../rich-editor/PageAppearance'
import { documentFromText, documentText } from '../rich-editor/document'
import { entryIcon } from '../rich-editor/emojis'
import '../rich-editor/write-experience.css'
import { JournalTitle } from './JournalTitle'
import { JournalPrompt } from './JournalPrompt'
const RichWriter = lazy(() =>
  loadRichWriter().then((module) => ({
    default: module.RichWriter,
  })),
)

function downloadRecoveryFile(filename: string, contents: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function exportCurrentRecovery(draft: Draft) {
  downloadRecoveryFile(
    'deardaily-current-draft-recovery.json',
    JSON.stringify({ version: 1, draft }, null, 2),
    'application/json;charset=utf-8',
  )
}

function exportStoredRecovery() {
  const raw = getDeviceDraftStorageRecoveryCopy()
  if (raw !== null)
    downloadRecoveryFile(
      'deardaily-browser-drafts-recovery.txt',
      raw,
      'text/plain;charset=utf-8',
    )
}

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
    draft.mood !== null ||
    draft.category !== 'Personal' ||
    draft.page_icon ||
    (draft.cover_preset && draft.cover_preset !== 'none') ||
    draft.writing_document?.page ||
    hasRichContent,
  )
}
export default function Editor() {
  const { id: savedId } = useParams()
  const location = useLocation()
  const routeId = savedId ?? deviceTransferId(location.search)
  // The first save gives this entry a URL. Keep its editor, caret and undo
  // history mounted, but give a subsequent blank entry a fresh identity.
  const [entry, setEntry] = useState(() => ({
    routeId,
    id: routeId ?? createUuid(),
  }))
  if (entry.routeId !== routeId) {
    setEntry({ routeId, id: routeId ?? createUuid() })
  }
  return <DeviceEditor key={entry.id} id={entry.id} routeId={routeId} />
}

function DeviceEditor({ id, routeId }: { id: string; routeId?: string }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [initialDraft] = useState<DeviceDraft | null>(
    () => getDeviceDraft(routeId ?? id) ?? null,
  )
  const [draft, setDraft] = useState<Draft>(() => initialDraft ?? newDraft())
  const latestDraft = useRef(draft)
  const persistedDraft = useRef(draft)
  const expectedDraft = useRef<DeviceDraft | null>(initialDraft)
  const persistenceQueue = useRef<Promise<void>>(Promise.resolve())
  const { title, body, mood, tags } = draft
  const [tag, setTag] = useState('')
  const [detailsOpen, setDetailsOpen] = useState(false)
  useSuppressSavePage()
  const { appearance } = useAppearance()
  const [reviewPublic, setReviewPublic] = useState(false)
  const [publishGate, setPublishGate] = useState(false)
  const signupAvailable =
    authConfig?.allowSignup === true && !!authConfig.captchaSiteKey
  const [storageIssue, setStorageIssue] = useState<
    'conflict' | 'unavailable' | null
  >(() => {
    const status = getDeviceDraftStorageSnapshot().status
    return status === 'valid' || status === 'missing' ? null : 'unavailable'
  })
  const [localSaveState, setLocalSaveState] = useState<
    'saving' | 'saved' | 'error'
  >(() => (storageIssue === 'unavailable' ? 'error' : 'saved'))
  const hasDraftContent = hasMeaningfulDraft(draft)

  const persistDraft = useCallback((current: Draft) => {
    const save = async () => {
      if (persistedDraft.current === current) return
      try {
        const result = await saveDeviceDraftIfUnchanged(
          current,
          id,
          expectedDraft.current,
        )
        if (result.ok) {
          expectedDraft.current = result.draft
          persistedDraft.current = current
          if (latestDraft.current === current) {
            setLocalSaveState('saved')
            setStorageIssue(null)
          }
          if (!routeId)
            navigate(`/app/write/${id}${location.search}`, { replace: true })
        } else if (latestDraft.current === current) {
          setLocalSaveState('error')
          setStorageIssue(
            result.reason === 'conflict' ? 'conflict' : 'unavailable',
          )
        }
      } catch {
        if (latestDraft.current === current) {
          setLocalSaveState('error')
          setStorageIssue('unavailable')
        }
      }
    }
    const task = persistenceQueue.current.then(save, save)
    persistenceQueue.current = task.then(
      () => undefined,
      () => undefined,
    )
    return task
  }, [id, location.search, navigate, routeId])
  useEffect(() => {
    if (!hasDraftContent && !routeId) return
    const timer = window.setTimeout(() => {
      void persistDraft(draft)
    }, 900)
    return () => window.clearTimeout(timer)
  }, [draft, hasDraftContent, persistDraft, routeId])
  useEffect(() => {
    const checkpoint = () => {
      const current = latestDraft.current
      if (
        persistedDraft.current !== current &&
        (hasMeaningfulDraft(current) || routeId)
      ) void persistDraft(current)
    }
    const whenHidden = () => {
      if (document.visibilityState === 'hidden') checkpoint()
    }
    window.addEventListener('pagehide', checkpoint)
    document.addEventListener('visibilitychange', whenHidden)
    return () => {
      window.removeEventListener('pagehide', checkpoint)
      document.removeEventListener('visibilitychange', whenHidden)
      checkpoint()
    }
  }, [persistDraft, routeId])
  useEffect(() => {
    if (!hasDraftContent || persistedDraft.current === latestDraft.current)
      return
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    const beforeNavigation = (event: MouseEvent) => {
      const anchor = (event.target as Element).closest?.('a[href]')
      if (
        !anchor ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        (anchor as HTMLAnchorElement).target === '_blank' ||
        (anchor as HTMLAnchorElement).origin !== window.location.origin
      )
        return
      event.preventDefault()
      event.stopPropagation()
      const destination = new URL(
        (anchor as HTMLAnchorElement).href,
        window.location.href,
      )
      const finishNavigation = (url: URL) =>
        navigate(`${url.pathname}${url.search}${url.hash}`)
      void (async () => {
        let current = latestDraft.current
        while (true) {
          try {
            await persistDraft(current)
          } catch {
            // The editor remains open if the storage operation rejects.
          }
          if (persistedDraft.current === current) {
            if (latestDraft.current === current) {
              finishNavigation(destination)
              return
            }
            current = latestDraft.current
            continue
          }
          if (latestDraft.current !== current) {
            current = latestDraft.current
            continue
          }
          const recoveryMessage = storageIssue
            ? 'This writing is not saved on this device. Export a recovery copy before leaving. Leave anyway?'
            : 'This writing could not be saved on this device. Leave this page?'
          if (window.confirm(recoveryMessage)) finishNavigation(destination)
          return
        }
      })()
    }
    window.addEventListener('beforeunload', beforeUnload)
    document.addEventListener('click', beforeNavigation, true)
    return () => {
      window.removeEventListener('beforeunload', beforeUnload)
      document.removeEventListener('click', beforeNavigation, true)
    }
  }, [hasDraftContent, navigate, persistDraft, storageIssue])
  const changeDraft = (updates: Partial<typeof draft>) => {
    const next = { ...latestDraft.current, ...updates }
    latestDraft.current = next
    setLocalSaveState('saving')
    setDraft(next)
  }
  function addTag() {
    const value = tag.trim().replace(/^#/, '')
    if (value && !tags.includes(value)) changeDraft({ tags: [...tags, value] })
    setTag('')
  }
  const details = (
    <>
      <section className="panel">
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
        <MoodPicker
          value={mood}
          onChange={(value) => changeDraft({ mood: value })}
        />
      </section>
    </>
  )
  const sharing = (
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
      <button
        className="button publication-action"
        disabled={!body.trim()}
        onClick={() => setPublishGate(true)}
      >
        Publish
      </button>
    </div>
  )
  const detailsTrigger = (
    <DetailsTrigger
      open={detailsOpen}
      onToggle={() => setDetailsOpen(!detailsOpen)}
    />
  )
  return (
    <div
      data-font={appearance.font}
      data-width={appearance.width}
      className={`page editor-page device-editor ${richEditorEnabled ? 'editor-lab notion-editor' : ''} ${detailsOpen ? 'details-open' : ''}`}
    >
      <header className="writer-topbar">
        <Link to="/app/journal" className="writer-breadcrumb">
          Journal <span>/</span> <span>Private page</span>
        </Link>
        <div className="writer-storage-state">
          <span
            className="writer-save-status"
            data-save-state={localSaveState}
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            <span className="writer-save-indicator" aria-hidden="true" />
            {localSaveState === 'saving'
              ? 'Saving…'
              : localSaveState === 'error'
                ? 'Couldn’t save'
                : 'Saved in this browser'}
          </span>
          <details>
            <summary>About browser storage</summary>
            <p>
              Guest entries stay in this browser profile on this device. Anyone
              with access to the profile may be able to read them, and clearing
              site data can remove them. They are not uploaded or synced.
            </p>
          </details>
        </div>
      </header>
      <JournalPrompt
        onUseCover={
          routeId
            ? undefined
            : (cover) => {
                const document = draft.writing_document ?? documentFromText(body)
                changeDraft({
                  writing_document: {
                    ...document,
                    page: { ...document.page, cover, position: document.page?.position ?? 50 },
                  },
                  cover_preset: null,
                })
              }
        }
      />
      {storageIssue && (
        <div className="auth-notice guest-recovery-notice" role="alert">
          <p>
            {storageIssue === 'conflict'
              ? 'This entry changed in another tab. Your current words are still here, and the other saved copy is preserved. Export this version before reloading.'
              : 'This browser could not safely update its saved drafts. Your current words remain here. Export a recovery copy before leaving.'}
          </p>
          <button
            className="button secondary"
            onClick={() => exportCurrentRecovery(draft)}
          >
            Export current writing
          </button>
          {getDeviceDraftStorageRecoveryCopy() !== null && (
            <button
              className="button secondary"
              onClick={exportStoredRecovery}
            >
              Export original browser storage
            </button>
          )}
        </div>
      )}
      <div className="editor-layout">
        <section className="writing-paper">
          {!richEditorEnabled && (
            <div className="row spread paper-meta">
              <span>{formatLocalDate(new Date())}</span>
              <Feather size={20} />
            </div>
          )}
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
          <div className="editor-canvas">
            <div className="editor-title-row">
              <label className="sr-only" htmlFor="entry-title">
                Entry title
              </label>
              <JournalTitle
                placeholder={entryTitle('', draft.entry_date)}
                value={title === entryTitle('', draft.entry_date) ? '' : title}
                onChange={(title) => changeDraft({ title })}
              />
              <WritingMusic
                value={draft.music}
                onChange={(music) => changeDraft({ music })}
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
                  footerAction={detailsTrigger}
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
                placeholder="Start writing…"
                value={body}
                onChange={(e) => changeDraft({ body: e.target.value })}
              />
            )}
            {!richEditorEnabled && (
              <div className="writer-bottom-controls">{detailsTrigger}</div>
            )}
          </div>
        </section>
        <EntryDetails
          sharing={sharing}
          open={detailsOpen}
          onClose={() => setDetailsOpen(false)}
        >
          {details}
        </EntryDetails>
      </div>
      {reviewPublic && (
        <Modal
          className="publication-confirmation"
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
              downloadPublicStory(
                publicStoryTitle(title, draft.entry_date),
                body,
              )
              setReviewPublic(false)
            }}
          >
            Confirm public export
          </button>
        </Modal>
      )}
      {publishGate && (
        <Modal
          className="publication-confirmation"
          title="Sign in to publish"
          onClose={() => setPublishGate(false)}
        >
          <p>
            Your writing saves automatically on this device. Sign in to an
            existing account to publish a story.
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
