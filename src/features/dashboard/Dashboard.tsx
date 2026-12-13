import { useOffline } from '../offline/OfflineProvider'
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { ArrowRight, BookOpen, Plus } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { LoadingState } from '../../components/Shared'
import { useAuth } from '../auth/AuthProvider'
import { RequireAccount } from '../auth/AuthPages'
import { journalEnabled } from '../journal/journalApi'
import { CloudUnavailable } from '../journal/CloudUnavailable'
import { entryTitle } from '../journal/journalApi'
import {
  deviceDraftsChangedEvent,
  listDeviceDrafts,
  type DeviceDraft,
} from '../journal/localDrafts'
import { PageCover } from '../rich-editor/PageCover'
import { entryIcon } from '../rich-editor/emojis'
import { HomeSanctuary } from './HomeSanctuary'
import { JournalFilters } from './JournalFilters'
import { useLocalJournalFilters } from './useLocalJournalFilters'
import {
  EntryQuickActions,
  EntryQuickActionsProvider,
} from './EntryQuickActions'

const OfflineDashboard = lazy(() =>
  import('../offline/OfflinePages').then((module) => ({
    default: module.OfflineDashboard,
  })),
)
const CloudDashboard = lazy(() => import('./CloudDashboard'))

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
            ? { eyebrow: 'Your journal / Library', title: 'My Journal' }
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
              const content = (
                <>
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
                  <time className="tiny muted" dateTime={draft.entry_date}>
                    {draft.entry_date}
                  </time>
                  <h3 className="journal-card-title-spacer">
                    {entryTitle(draft.title, draft.entry_date)}
                  </h3>
                  <p>{draft.body.trim().slice(0, 150)}</p>
                </>
              )
              return library ? (
                <article className="pin-card" key={draft.id}>
                  <Link to={`/app/write/${draft.id}`} className="entry-row">
                    {content}
                  </Link>
                  <div className="journal-card-actions">
                    <EntryQuickActions
                      id={draft.id}
                      draft={draft}
                      storage="device"
                      pinned={!!draft.pinnedAt}
                    />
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

  const words = drafts.reduce(
    (sum, draft) => sum + draft.body.trim().split(/\s+/).filter(Boolean).length,
    0,
  )
  return (
    <div className="page dashboard guest-sanctuary">
      <HomeSanctuary memories={drafts} total={drafts.length} words={words} />
      <DeviceJournal drafts={drafts} />
      <p className="home-local-note">
        Write your thoughts, preserve your memories and discover meaningful
        stories. Start your free online journal without creating an account.
      </p>
      <p className="home-local-note">
        Private by default · Saved only in this browser ·{' '}
        <Link to="/app/journal">Your device journal</Link> ·{' '}
        <Link to="/auth/sign-in">Sign in</Link>
        {' · '}
        <a href="/online-journal">Online journal</a> ·{' '}
        <Link to="/explore">Explore stories</Link> ·{' '}
        <a href="/about.html">About DearDaily</a>
        {' · '}
        <a href="/journal-guide.html">Journaling guide</a>
        {' · '}
        <a href="/journal-prompts">Journal prompts</a>
        {' · '}
        <Link to="/privacy">Privacy</Link>
        {' · '}
        <Link to="/terms">Terms</Link>
        {window.location.hostname === 'deardailyy.netlify.app' && (
          <>
            {' '}
            · <a href="https://deardaily.blog/">Open deardaily.blog</a>
          </>
        )}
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
  if (offline?.localMode && !offline.ready)
    return <LoadingState>Opening your offline journal…</LoadingState>
  if (offline?.localMode && offline.device)
    return <OfflineDashboard key={offline.device.account} library={library} />
  if (loading) return <LoadingState>Restoring your account…</LoadingState>
  if (session && !journalEnabled) return <CloudUnavailable />
  if (session)
    return (
      <RequireAccount>
        <Suspense fallback={<LoadingState>Opening your journal…</LoadingState>}>
          <CloudDashboard library={library} />
        </Suspense>
      </RequireAccount>
    )
  return library ? <DeviceJournalPage /> : <GuestHome />
}
