import { useOffline } from '../offline/OfflineProvider'
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { ArrowRight, BookOpen, Pin, Plus } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { WorkspaceLoading } from '../../components/Shared'
import { formatLocalDate, parseLocalDate } from '../../lib/dates'
import { useAuth } from '../auth/AuthProvider'
import { RequireAccount } from '../auth/AuthGuards'
import { journalEnabled } from '../journal/journalApi'
import { CloudUnavailable } from '../journal/CloudUnavailable'
import { entryTitle } from '../journal/journalApi'
import {
  deviceDraftsChangedEvent,
  setDeviceDraftPin,
  listDeviceDrafts,
  getDeviceDraft,
  saveDeviceDraftIfUnchanged,
  type DeviceDraft,
} from '../journal/localDrafts'
import { PageCover } from '../rich-editor/PageCover'
import { entryIcon } from '../rich-editor/emojis'
import { HomeSanctuary } from './HomeSanctuary'
import type { HomeMemory } from './homeMemories'
import type { PhotoCoverId } from '../rich-editor/covers'
import { JournalFilters } from './JournalFilters'
import { useLocalJournalFilters } from './useLocalJournalFilters'
import {
  EntryQuickActions,
  EntryQuickActionsProvider,
} from './EntryQuickActions'
import { PrivateEntryBadge } from './PrivateEntryBadge'

const OfflineDashboard = lazy(() =>
  import('../offline/OfflinePages').then((module) => ({
    default: module.OfflineDashboard,
  })),
)
const CloudDashboard = lazy(() => import('./CloudDashboard'))

function DevicePinControl({
  id,
  label,
  pinned,
}: {
  id: string
  label: string
  pinned: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  return (
    <div className="pin-control" data-pinned={pinned}>
      <button
        type="button"
        className="pin-button"
        aria-label={`${pinned ? 'Unpin' : 'Pin'} ${label}`}
        title={pinned ? 'Unpin' : 'Pin'}
        disabled={busy}
        onClick={async () => {
          if (busy) return
          setBusy(true)
          setError('')
          try {
            if (!(await setDeviceDraftPin(id, !pinned)))
              setError('Pin change could not be saved. Try again.')
          } catch {
            setError('Pin change could not be saved. Try again.')
          } finally {
            setBusy(false)
          }
        }}
      >
        <Pin
          size={16}
          fill={pinned ? 'currentColor' : 'none'}
          aria-hidden="true"
        />
      </button>
      {error && (
        <p className="pin-error" role="status">
          {error}
        </p>
      )}
    </div>
  )
}

function DeviceJournal({
  drafts,
  library = false,
}: {
  drafts: DeviceDraft[]
  library?: boolean
}) {
  const { toolbar, visiblePages } = useLocalJournalFilters({
    defaultOrder: library ? 'newest' : 'random',
  })
  const matching = visiblePages(drafts, (draft) => draft)
  return (
    <section className="home-memories" aria-labelledby="device-pages-title">
      <JournalFilters
        {...toolbar}
        headingId="device-pages-title"
        pageHeading={
          library
            ? { title: 'My Journal' }
            : undefined
        }
        action={
          library ? (
            <Link
              className="button journal-new-entry"
              to="/app/write"
              aria-label="New entry"
            >
              <Plus size={17} aria-hidden="true" />
              <span>New Entry</span>
            </Link>
          ) : undefined
        }
      />
      {!drafts.length ? (
        <div className="home-empty-memory">
          <BookOpen size={21} aria-hidden="true" />
          <div>
            <h3>Your first page is waiting.</h3>
            <p>
              Begin with one small moment. Your writing stays on this device.
            </p>
          </div>
          <Link to="/app/write" aria-label="Write your first entry">
            <ArrowRight size={18} />
          </Link>
        </div>
      ) : !matching.length ? (
        <p>No matching pages.</p>
      ) : (
        <EntryQuickActionsProvider>
          <div className="journal-gallery">
            {(library ? matching : matching.slice(0, 3)).map((draft) => {
              const title = entryTitle(draft.title, draft.entry_date)
              const cover = (
                <div className="library-cover" aria-hidden="true">
                  {draft.writing_document?.page ||
                  (draft.cover_preset && draft.cover_preset !== 'none') ? (
                    <PageCover
                      size="thumbnail"
                      privateMedia
                      document={draft.writing_document}
                      preset={draft.cover_preset}
                    />
                  ) : (
                    <span>
                      {entryIcon(draft.writing_document, draft.page_icon) ||
                        '✧'}
                    </span>
                  )}
                </div>
              )
              const content = (
                <>
                  {cover}
                  <time className="tiny muted" dateTime={draft.entry_date}>
                    {draft.entry_date}
                  </time>
                  <h3 className="journal-card-title-spacer">
                    {title}
                  </h3>
                  <p>{draft.body.trim().slice(0, 150)}</p>
                </>
              )
              return library ? (
                <article className="pin-card journal-story-card" key={draft.id}>
                  <Link
                    to={`/app/write/${draft.id}`}
                    className="journal-story-cover"
                    aria-label={`Open ${title}`}
                  >
                    {cover}
                    <PrivateEntryBadge />
                  </Link>
                  <div className="journal-card-actions journal-story-actions">
                    <DevicePinControl
                      id={draft.id}
                      label={title}
                      pinned={!!draft.pinnedAt}
                    />
                    <EntryQuickActions
                      id={draft.id}
                      draft={draft}
                      storage="device"
                      pinned={!!draft.pinnedAt}
                    />
                  </div>
                  <div className="journal-story-content">
                    <div className="journal-story-meta">
                      <time dateTime={draft.entry_date}>
                        {formatLocalDate(parseLocalDate(draft.entry_date))}
                      </time>
                    </div>
                    <Link
                      to={`/app/write/${draft.id}`}
                      className="journal-story-title"
                    >
                      <h3>{title}</h3>
                    </Link>
                    <p className="journal-story-excerpt">
                      {draft.body.trim().slice(0, 190)}
                    </p>
                  </div>
                </article>
              ) : (
                <Link
                  to={`/app/write/${draft.id}`}
                  className="entry-row"
                  key={draft.id}
                >
                  {content}
                </Link>
              )
            })}
          </div>
        </EntryQuickActionsProvider>
      )}
      {!library && !!drafts.length && (
        <Link to="/app/journal" className="home-secondary-link">
          View your journal <ArrowRight size={15} />
        </Link>
      )}
    </section>
  )
}

function GuestHome() {
  const [drafts, setDrafts] = useState<DeviceDraft[]>(listDeviceDrafts)
  useEffect(() => {
    const refresh = () => setDrafts(listDeviceDrafts())
    const timer = window.setTimeout(refresh, 0)
    window.addEventListener('focus', refresh)
    window.addEventListener('storage', refresh)
    window.addEventListener(deviceDraftsChangedEvent, refresh)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('storage', refresh)
      window.removeEventListener(deviceDraftsChangedEvent, refresh)
    }
  }, [])

  const savedDrafts = drafts.filter((draft) => draft.status === 'saved')
  const recentEntries = savedDrafts
    .slice()
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, 3)
    .map((draft) => ({
      id: draft.id,
      title: draft.title,
      entry_date: draft.entry_date,
      updated_at: draft.updated_at,
      cover: draft.writing_document?.page ?? null,
      page_icon: draft.writing_document?.icon ?? draft.page_icon,
      cover_preset: draft.cover_preset,
    }))
  const memories: HomeMemory[] = savedDrafts.map((draft) => ({
    id: draft.id,
    title: draft.title,
    entry_date: draft.entry_date,
    updated_at: draft.updated_at,
    cover: draft.writing_document?.page ?? null,
    page_icon: draft.writing_document?.icon ?? draft.page_icon,
    cover_preset: draft.cover_preset,
  }))
  const activeDates = [...new Set(savedDrafts.map((draft) => draft.entry_date))]

  async function useSuggestedArtwork(entry: HomeMemory, coverId: string) {
    const before = getDeviceDraft(entry.id)
    if (!before || before.updated_at !== entry.updated_at)
      throw new Error('Entry changed')
    const document = before.writing_document ?? {
      version: 1 as const,
      content: { type: 'doc' as const },
    }
    const appliedResult = await saveDeviceDraftIfUnchanged(
      {
        ...before,
        writing_document: {
          ...document,
          page: { cover: coverId as PhotoCoverId, position: 50 },
        },
        cover_preset: null,
      },
      entry.id,
      before,
    )
    if (!appliedResult.ok) return null
    const applied = appliedResult.draft
    return async () => {
      const current = getDeviceDraft(entry.id)
      if (!current || current.updated_at !== applied.updated_at) return false
      return (await saveDeviceDraftIfUnchanged(before, entry.id, applied)).ok
    }
  }
  return (
    <div className="page dashboard guest-sanctuary">
      <HomeSanctuary
        memories={memories}
        recentEntries={recentEntries}
        activeDates={activeDates}
        workspaceKey="guest"
        onSaveThought={async (id, draft) => {
          const result = await saveDeviceDraftIfUnchanged(draft, id, null)
          if (!result.ok) throw new Error('Could not save on this device')
        }}
        onUseArtwork={useSuggestedArtwork}
      />
      <p className="home-local-note">
        Private by default · Saved only in this browser ·{' '}
        <Link to="/privacy">Privacy</Link> · <Link to="/terms">Terms</Link>
      </p>
    </div>
  )
}

function DeviceJournalPage() {
  const location = useLocation()
  const scrollRestored = useRef(false)
  const [drafts, setDrafts] = useState<DeviceDraft[]>(listDeviceDrafts)
  useLayoutEffect(() => {
    const state = location.state as { restoreJournalScroll?: number } | null
    if (
      typeof state?.restoreJournalScroll === 'number' &&
      !scrollRestored.current
    ) {
      scrollRestored.current = true
      window.scrollTo(0, state.restoreJournalScroll)
    }
  }, [location.state])
  useEffect(() => {
    const refresh = () => setDrafts(listDeviceDrafts())
    const timer = window.setTimeout(refresh, 0)
    window.addEventListener('focus', refresh)
    window.addEventListener(deviceDraftsChangedEvent, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener(deviceDraftsChangedEvent, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])
  return (
    <div className="page journal-library">
      <DeviceJournal drafts={drafts} library />
    </div>
  )
}

export default function Dashboard({ library = false }: { library?: boolean }) {
  const { session, loading } = useAuth()
  const offline = useOffline()
  const { search } = useLocation()
  // Home and the journal share a route component. Initialize filters from the new URL.
  const viewKey = library ? 'journal' + search : 'home'
  const loadingView = library ? 'journal' : 'home'
  if (offline?.localMode && !offline.ready)
    return (
      <WorkspaceLoading view={loadingView}>
        Opening your offline journal…
      </WorkspaceLoading>
    )
  if (offline?.localMode && offline.device)
    return (
      <OfflineDashboard
        key={offline.device.account + ':' + viewKey}
        library={library}
      />
    )
  if (loading)
    return (
      <WorkspaceLoading view={loadingView}>
        Restoring your account…
      </WorkspaceLoading>
    )
  if (session && !journalEnabled) return <CloudUnavailable />
  if (session)
    return (
      <RequireAccount>
        <Suspense
          fallback={
            <WorkspaceLoading view={loadingView}>
              {library ? 'Opening your journal…' : 'Opening your home…'}
            </WorkspaceLoading>
          }
        >
          <CloudDashboard
            key={session.user.id + ':' + viewKey}
            library={library}
          />
        </Suspense>
      </RequireAccount>
    )
  return library ? <DeviceJournalPage key={viewKey} /> : <GuestHome />
}
