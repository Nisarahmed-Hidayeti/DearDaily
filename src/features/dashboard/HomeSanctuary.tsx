import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Heart,
  Sun,
  Sunrise,
  Sunset,
  Moon,
  ChevronRight,
  EyeOff,
  ImagePlus,
  Sparkles,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Logo, Modal } from '../../components/Shared'
import { formatLocalDate, parseLocalDate } from '../../lib/dates'
import { entryTitle, localDay } from '../journal/journalApi'
import { PageCover } from '../rich-editor/PageCover'
import type { PhotoCoverId } from '../rich-editor/covers'
import type { HomeMemory } from './homeMemories'
import { WritingDays, type WritingCalendarState } from './WritingDays'
import { memoryAgeLabel, suggestedCover } from './homeMemories'
import {
  DailyScene,
  QuickEntry,
  WritingIdeas,
  type SaveThought,
} from './HomeWriting'
import './home.css'

// One seed per page load gives Home a fresh rotation without randomizing during render.
const HOME_ROTATION_SEED = Math.floor(Math.random() * 0x1_0000_0000) >>> 0

function shuffleMemories<T>(entries: T[], seed: number) {
  const shuffled = [...entries]
  let state = seed || 1
  for (let index = shuffled.length - 1; index > 0; index--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const swap = state % (index + 1)
    ;[shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]]
  }
  return shuffled
}

function useMobileActivityLink() {
  const query = '(max-width: 767px)'
  const matchesMobile = () =>
    typeof window !== 'undefined' && window.matchMedia?.(query).matches === true
  const [mobile, setMobile] = useState(matchesMobile)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia(query)
    const update = () => setMobile(media.matches)
    media.addEventListener?.('change', update)
    return () => media.removeEventListener?.('change', update)
  }, [])

  return mobile
}

function clock() {
  const now = new Date()
  const hour = now.getHours()
  const period = hour < 5 || hour >= 21 ? 3 : hour < 11 ? 0 : hour < 17 ? 1 : 2
  return { today: localDay(now), period }
}

function useLocalTime() {
  const [time, setTime] = useState(clock)
  useEffect(() => {
    let timer: number
    const update = () => {
      window.clearTimeout(timer)
      const next = clock()
      setTime((previous) =>
        previous.today === next.today && previous.period === next.period
          ? previous
          : next,
      )
      const now = new Date()
      timer = window.setTimeout(
        update,
        3600000 - (now.getMinutes() * 60 + now.getSeconds()) * 1000,
      )
    }
    update()
    window.addEventListener('focus', update)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', update)
    }
  }, [])
  return time
}

export function findOnThisDay(memories: HomeMemory[], today = localDay()) {
  const monthAndDay = today.slice(5)
  return (
    memories
      .filter(
        (memory) =>
          memory.entry_date < today &&
          memory.entry_date.slice(5) === monthAndDay,
      )
      .sort(
        (a, b) =>
          b.entry_date.localeCompare(a.entry_date) ||
          (b.updated_at ?? '').localeCompare(a.updated_at ?? '') ||
          b.id.localeCompare(a.id),
      )[0] ?? null
  )
}

export type HomePublishedStory = Pick<HomeMemory, 'id' | 'title'> & {
  entry_date: string
  published_at: string
  cover?: HomeMemory['cover']
  cover_preset?: string | null
}

type HomeSanctuaryProps = {
  memories?: HomeMemory[]
  onThisDay?: HomeMemory | null
  recentEntries?: HomeMemory[]
  publishedStories?: HomePublishedStory[]
  activeDates?: string[]
  onSaveThought?: SaveThought
  calendarState?: WritingCalendarState
  streak?: number
  activity?: ReactNode
  onWeekChange?: (offset: number) => void
  onUseArtwork?: (
    entry: HomeMemory,
    coverId: PhotoCoverId,
  ) => Promise<(() => Promise<boolean>) | null>
  workspaceKey?: string
}

function hasCover(entry: HomeMemory) {
  return Boolean(
    entry.cover || (entry.cover_preset && entry.cover_preset !== 'none'),
  )
}

function readLeadHistory(key: string) {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(value)
      ? [
          ...new Set(
            value.filter((id): id is string => typeof id === 'string'),
          ),
        ].slice(-500)
      : []
  } catch {
    return []
  }
}

function readHidden(key: string) {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === 'string').slice(0, 500)
      : []
  } catch {
    return []
  }
}

function coverDocument(entry: HomeMemory) {
  return entry.cover
    ? {
        version: 1 as const,
        content: { type: 'doc' as const },
        page: entry.cover,
      }
    : null
}

function EntryArtwork({
  entry,
  suggestedId,
  className,
  privateMedia = true,
  priority = false,
}: {
  entry: HomeMemory
  suggestedId?: string
  className: string
  privateMedia?: boolean
  priority?: boolean
}) {
  if (hasCover(entry))
    return (
      <PageCover
        className={className}
        size="thumbnail"
        priority={className.includes('hero') && priority}
        privateMedia={privateMedia && entry.cover?.cover === 'upload'}
        document={coverDocument(entry)}
        preset={entry.cover_preset}
        fallback={
          <span className="home-art-fallback" aria-hidden="true">
            ✧
          </span>
        }
      />
    )
  const artwork = suggestedCover(entry, suggestedId ? [suggestedId] : [])
  return (
    <img
      className={className}
      src={artwork.thumbnail}
      alt=""
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      width="800"
      height="520"
    />
  )
}

export function HomeSanctuary({
  memories = [],
  onThisDay = null,
  recentEntries = [],
  publishedStories = [],
  activeDates = [],
  onSaveThought,
  calendarState = 'ready',
  streak = 0,
  activity,
  onWeekChange,
  onUseArtwork,
  workspaceKey = 'guest',
}: HomeSanctuaryProps) {
  const { today, period } = useLocalTime()
  const todayWritten =
    activeDates.includes(today) ||
    recentEntries.some((entry) => entry.entry_date === today)
  const showGuestActivity = useMobileActivityLink()
  const PeriodIcon = [Sunrise, Sun, Sunset, Moon][period]
  const hiddenKey = `deardaily.home-hidden.v1:${workspaceKey}`
  const rotationKey = `deardaily.home-lead.v1:${workspaceKey}`
  const [storedRotation] = useState(() => ({
    key: rotationKey,
    ids: readLeadHistory(rotationKey),
  }))
  const seenLeadIds =
    storedRotation.key === rotationKey
      ? storedRotation.ids
      : readLeadHistory(rotationKey)
  const [hiddenState, setHiddenState] = useState(() => ({
    key: hiddenKey,
    values: readHidden(hiddenKey),
  }))
  const hidden =
    hiddenState.key === hiddenKey ? hiddenState.values : readHidden(hiddenKey)
  const selection = useMemo(() => {
    const rows = memories.length ? memories : onThisDay ? [onThisDay] : []
    const visibleRows = rows.filter((entry) => !hidden.includes(entry.id))
    const recentIds = new Set(recentEntries.map((entry) => entry.id))
    const distinctRows = visibleRows.filter((entry) => !recentIds.has(entry.id))
    const eligible = distinctRows.filter((entry) => entry.entry_date < today)
    const pool = eligible.length ? eligible : distinctRows
    const seen = new Set(seenLeadIds)
    const noRepeatPool = pool.filter((entry) => !seen.has(entry.id))
    const shuffled = shuffleMemories(
      noRepeatPool.length ? noRepeatPool : pool,
      HOME_ROTATION_SEED,
    )
    const chosen = shuffled.slice(0, 5)
    const nextLead = chosen[0]
    return {
      memories: chosen,
      seenIds: nextLead ? [...seenLeadIds, nextLead.id].slice(-500) : [],
    }
  }, [memories, onThisDay, today, hidden, seenLeadIds, recentEntries])
  const selected = selection.memories
  const [activeIndex, setActiveIndex] = useState(0)
  const [weekOffset, setWeekOffset] = useState(0)
  const [sheet, setSheet] = useState<{
    entry: HomeMemory
    coverId: PhotoCoverId
  } | null>(null)
  const [saving, setSaving] = useState(false)
  const [appliedArtwork, setAppliedArtwork] = useState<
    Record<string, PhotoCoverId>
  >({})
  const [toast, setToast] = useState<{
    text: string
    undo: () => Promise<boolean>
  } | null>(null)
  const memoryTrack = useRef<HTMLDivElement>(null)
  const writtenDates = [
    ...new Set([
      ...activeDates,
      ...recentEntries.map((entry) => entry.entry_date),
    ]),
  ]
  const [displayedStreak, setDisplayedStreak] = useState(() =>
    todayWritten ? Math.max(0, streak - 1) : streak,
  )
  const [streakCelebrating, setStreakCelebrating] = useState(todayWritten)
  const shownIndex = Math.min(activeIndex, Math.max(0, selected.length - 1))
  const current = selected[shownIndex]
  const selectedMemoryCount = selected.length
  const firstSelectedMemoryId = selected[0]?.id
  const streakLabel = `${streak} day${
    streak === 1 ? '' : 's'
  } writing streak${todayWritten ? ', written today' : ', not written today'}`

  useEffect(() => {
    const reduceMotion =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    if (!todayWritten || reduceMotion) {
      const frame = window.requestAnimationFrame(() => {
        setDisplayedStreak(streak)
        setStreakCelebrating(false)
      })
      return () => window.cancelAnimationFrame(frame)
    }

    const from = Math.max(0, streak - 1)
    const duration = 560
    const startedAt = performance.now()
    let frame = 0
    const countUp = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration)
      const eased = 1 - (1 - progress) ** 3
      setDisplayedStreak(Math.round(from + (streak - from) * eased))
      if (progress < 1) frame = window.requestAnimationFrame(countUp)
    }
    frame = window.requestAnimationFrame(() => {
      setDisplayedStreak(from)
      setStreakCelebrating(true)
      frame = window.requestAnimationFrame(countUp)
    })
    const settle = window.setTimeout(() => setStreakCelebrating(false), 900)

    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(settle)
    }
  }, [streak, todayWritten])

  useEffect(() => {
    if (!selectedMemoryCount) return
    try {
      localStorage.setItem(rotationKey, JSON.stringify(selection.seenIds))
    } catch {
      // Home still works when browser storage is unavailable.
    }
  }, [
    firstSelectedMemoryId,
    rotationKey,
    selectedMemoryCount,
    selection.seenIds,
  ])
  const visibleMemories = selected.map((entry) => {
    const cover = appliedArtwork[entry.id]
    return cover
      ? {
          ...entry,
          cover: { cover, position: 50 },
          cover_preset: null,
        }
      : entry
  })

  function goToMemory(index: number) {
    const bounded = Math.max(0, Math.min(selected.length - 1, index))
    setActiveIndex(bounded)
    const track = memoryTrack.current
    const card = track?.querySelector<HTMLElement>(
      `[data-memory-index="${bounded}"]`,
    )
    if (track && card && typeof track.scrollTo === 'function') {
      track.scrollTo({
        left: card.offsetLeft - track.offsetLeft,
        behavior: 'smooth',
      })
    }
  }

  function syncActiveMemory() {
    const track = memoryTrack.current
    if (!track) return
    const cards = Array.from(
      track.querySelectorAll<HTMLElement>('[data-memory-index]'),
    )
    if (!cards.length) return
    const index = cards.reduce((closest, card, candidate) => {
      const currentCard = cards[closest]
      const currentDistance = Math.abs(
        currentCard.getBoundingClientRect().left -
          track.getBoundingClientRect().left,
      )
      const candidateDistance = Math.abs(
        card.getBoundingClientRect().left - track.getBoundingClientRect().left,
      )
      return candidateDistance < currentDistance ? candidate : closest
    }, 0)
    setActiveIndex((current) => (current === index ? current : index))
  }

  function changeWeek(next: number) {
    setWeekOffset(next)
    onWeekChange?.(next)
  }

  async function applyArtwork() {
    if (!sheet || !onUseArtwork || saving) return
    setSaving(true)
    try {
      const undo = await onUseArtwork(sheet.entry, sheet.coverId)
      if (!undo) return
      const entry = sheet.entry
      setAppliedArtwork((current) => ({
        ...current,
        [entry.id]: sheet.coverId,
      }))
      setSheet(null)
      setToast({
        text: 'Cover added',
        undo: async () => {
          const restored = await undo()
          if (restored) {
            setAppliedArtwork((current) => {
              const next = { ...current }
              delete next[entry.id]
              return next
            })
          }
          return restored
        },
      })
      window.setTimeout(() => setToast(null), 7000)
    } catch {
      setToast({
        text: 'The cover could not be saved. Your page is unchanged.',
        undo: async () => false,
      })
      window.setTimeout(() => setToast(null), 7000)
    } finally {
      setSaving(false)
    }
  }

  function hideMemory(entry: HomeMemory) {
    const next = [...new Set([...hidden, entry.id])].slice(-500)
    try {
      localStorage.setItem(hiddenKey, JSON.stringify(next))
    } catch {
      setToast({
        text: 'Could not update Home on this device.',
        undo: async () => false,
      })
      return
    }
    setHiddenState({ key: hiddenKey, values: next })
    goToMemory(0)
    setToast({
      text: 'Memory hidden',
      undo: async () => {
        const restored = next.filter((id) => id !== entry.id)
        try {
          localStorage.setItem(hiddenKey, JSON.stringify(restored))
        } catch {
          return false
        }
        setHiddenState({ key: hiddenKey, values: restored })
        return true
      },
    })
    window.setTimeout(() => setToast(null), 7000)
  }

  return (
    <section className="home-dashboard" aria-label="Journal Home">
      <header className="home-dashboard-top">
        <div className="home-dashboard-brand-row">
          <Logo />
          <div className="home-dashboard-actions">
            <Link
              to="/app/notifications"
              key={`${streak}-${todayWritten}`}
              className={`home-streak-home${todayWritten ? ' is-today' : ''}${
                streakCelebrating ? ' is-celebrating' : ''
              }`}
              aria-label={`Open Activity Center. ${streakLabel}`}
              title={`Activity Center · ${streakLabel}`}
            >
              <Sparkles size={17} aria-hidden="true" />
              <span className="home-streak-count">{displayedStreak}</span>
            </Link>
            {showGuestActivity ? (
              <Link
                className="home-activity-trigger home-activity-guest"
                to="/app/notifications"
                aria-label="Activity"
                title="Activity"
              >
                <Heart size={20} aria-hidden="true" />
              </Link>
            ) : (
              activity
            )}
          </div>
        </div>
        <div className="home-dashboard-copy">
          <span className="home-time">
            <PeriodIcon size={16} aria-hidden="true" />
            Good {['morning', 'afternoon', 'evening', 'night'][period]}
          </span>
          <time className="home-date" dateTime={today} lang="en">
            {new Intl.DateTimeFormat('en-US', {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            }).format(parseLocalDate(today))}
          </time>
        </div>
      </header>
      <div className="home-lead">
        {current ? (
          <section className="memory-stage" aria-label="Memory carousel">
            <div
              ref={memoryTrack}
              className="home-memory-track"
              role="region"
              aria-label="Your memories"
              tabIndex={0}
              onScroll={syncActiveMemory}
              onKeyDown={(event) => {
                if (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
                  event.preventDefault()
                if (event.key === 'ArrowLeft') goToMemory(shownIndex - 1)
                if (event.key === 'ArrowRight') goToMemory(shownIndex + 1)
              }}
            >
              {visibleMemories.map((entry, index) => {
                const fallback = !hasCover(entry)
                const artwork = fallback ? suggestedCover(entry) : null
                return (
                  <article
                    className={`home-memory-card${index === shownIndex ? ' is-active' : ''}`}
                    key={entry.id}
                    aria-label={`Memory ${index + 1} of ${selected.length}`}
                    data-memory-index={index}
                  >
                    <div
                      className="home-memory-header"
                      aria-hidden={index !== shownIndex}
                    >
                      <span>From your journal</span>
                      {selected.length > 1 && (
                        <span className="home-memory-count">
                          {index + 1} / {selected.length}
                        </span>
                      )}
                    </div>
                    {fallback && onUseArtwork ? (
                      <button
                        className="home-memory-artwork-button"
                        type="button"
                        aria-label={`Preview suggested artwork for ${entryTitle(entry.title, entry.entry_date)}`}
                        onClick={() => {
                          if (artwork) setSheet({ entry, coverId: artwork.id })
                        }}
                      >
                        <EntryArtwork
                          entry={entry}
                          className="home-memory-artwork home-memory-artwork-hero"
                          priority={index === 0}
                        />
                        <span className="home-memory-artwork-hint">
                          <ImagePlus size={15} aria-hidden="true" /> Suggested
                          artwork
                        </span>
                      </button>
                    ) : (
                      <Link
                        className="home-memory-artwork-link"
                        to={`/app/write/${entry.id}`}
                        aria-hidden="true"
                        tabIndex={-1}
                      >
                        <EntryArtwork
                          entry={entry}
                          className="home-memory-artwork home-memory-artwork-hero"
                          priority={index === 0}
                        />
                      </Link>
                    )}
                    <div className="home-memory-copy">
                      <div>
                        <p className="home-memory-age">
                          {memoryAgeLabel(entry.entry_date, today)}
                        </p>
                        <Link
                          className="home-memory-title"
                          to={`/app/write/${entry.id}`}
                        >
                          {entryTitle(entry.title, entry.entry_date)}
                          <ChevronRight size={19} aria-hidden="true" />
                        </Link>
                      </div>
                      <div className="home-memory-actions">
                        {fallback && onUseArtwork && (
                          <button
                            className="home-memory-use"
                            type="button"
                            onClick={() =>
                              artwork &&
                              setSheet({ entry, coverId: artwork.id })
                            }
                            aria-label={`Choose artwork for ${entryTitle(entry.title, entry.entry_date)}`}
                          >
                            <ImagePlus size={14} aria-hidden="true" />
                          </button>
                        )}
                        <button
                          className="home-memory-use home-memory-hide"
                          type="button"
                          aria-label={`Hide ${entryTitle(entry.title, entry.entry_date)} from Home`}
                          onClick={() => hideMemory(entry)}
                        >
                          <EyeOff size={13} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
            {selected.length > 1 && (
              <div className="home-carousel-controls">
                <button
                  className="home-carousel-arrow"
                  type="button"
                  aria-label="Previous memory"
                  disabled={shownIndex === 0}
                  onClick={() => goToMemory(shownIndex - 1)}
                >
                  <ArrowLeft size={12} strokeWidth={1.5} aria-hidden="true" />
                </button>
                <div
                  className="home-carousel-dots"
                  role="group"
                  aria-label="Choose a memory"
                >
                  {selected.map((entry, index) => (
                    <button
                      key={entry.id}
                      type="button"
                      className={index === shownIndex ? 'is-active' : ''}
                      aria-label={`Memory ${index + 1}`}
                      aria-current={index === shownIndex ? 'true' : undefined}
                      onClick={() => goToMemory(index)}
                    />
                  ))}
                </div>
                <button
                  className="home-carousel-arrow"
                  type="button"
                  aria-label="Next memory"
                  disabled={shownIndex >= selected.length - 1}
                  onClick={() => goToMemory(shownIndex + 1)}
                >
                  <ArrowRight size={12} strokeWidth={1.5} aria-hidden="true" />
                </button>
              </div>
            )}
          </section>
        ) : (
          <DailyScene today={today} period={period} />
        )}
        <div className="home-aside">
          <WritingDays
            activeDates={writtenDates}
            streak={streak}
            calendarState={calendarState}
            weekOffset={weekOffset}
            onWeekChange={changeWeek}
          />
          {onSaveThought ? (
            <QuickEntry
              key={workspaceKey}
              guest={workspaceKey === 'guest'}
              onSave={onSaveThought}
            />
          ) : (
            <Link className="home-offline-write" to="/app/write">
              New page <ArrowRight size={18} />
            </Link>
          )}
        </div>
      </div>
      <div
        className={'home-shelf' + (recentEntries.length ? ' with-pages' : '')}
      >
        <WritingIdeas today={today} />
        {!!recentEntries.length && (
          <section
            className="home-content-section home-recent-section"
            aria-labelledby="home-recent-title"
          >
            <div className="home-section-heading">
              <h2 id="home-recent-title">Recent pages</h2>
              <Link className="home-section-link" to="/app/journal">
                My Journal <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
            <div className="home-recent-grid">
              {recentEntries.slice(0, 3).map((entry) => {
                const applied = appliedArtwork[entry.id]
                const preview = applied
                  ? { ...entry, cover: { cover: applied, position: 50 } }
                  : entry
                return (
                  <Link
                    className="home-recent-card"
                    key={entry.id}
                    to={`/app/write/${entry.id}`}
                  >
                    <EntryArtwork
                      entry={preview}
                      className="home-recent-artwork"
                    />
                    <span className="home-recent-meta">
                      <time dateTime={entry.entry_date}>
                        {entry.title.trim()
                          ? formatLocalDate(parseLocalDate(entry.entry_date))
                          : 'Journal entry'}
                      </time>
                      <ChevronRight size={15} aria-hidden="true" />
                    </span>
                    <strong>{entryTitle(entry.title, entry.entry_date)}</strong>
                  </Link>
                )
              })}
            </div>
          </section>
        )}
      </div>
      {!!publishedStories.length && (
        <section
          className="home-content-section home-published-section"
          aria-labelledby="home-published-title"
        >
          <div className="home-section-heading">
            <h2 id="home-published-title">Published</h2>
            <Link className="home-section-link" to="/app/published">
              Your stories <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
          <div className="home-published-list">
            {publishedStories.slice(0, 3).map((story) => (
              <Link
                className="home-published-row"
                key={story.id}
                to={`/explore/published/${story.id}`}
              >
                <span className="home-published-art">
                  <EntryArtwork
                    entry={story}
                    privateMedia={false}
                    className="home-published-artwork"
                  />
                </span>
                <span>
                  <strong>
                    {entryTitle(story.title, story.published_at.slice(0, 10))}
                  </strong>
                  <small>Published</small>
                </span>
                <ChevronRight size={18} aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {toast && (
        <div className="home-cover-toast" role="status">
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={async () => {
              const undone = await toast.undo()
              setToast(
                undone
                  ? null
                  : {
                      ...toast,
                      text: 'This page changed. Open it to review the cover.',
                    },
              )
            }}
          >
            Undo
          </button>
        </div>
      )}

      {sheet && (
        <Modal
          className="home-artwork-dialog"
          title={entryTitle(sheet.entry.title, sheet.entry.entry_date)}
          onClose={() => {
            if (!saving) setSheet(null)
          }}
        >
          <img
            className="home-artwork-preview"
            src={suggestedCover(sheet.entry).src}
            alt="Suggested artwork preview"
            width="1200"
            height="780"
          />
          <p>Use this artwork as the cover?</p>
          <p className="home-artwork-private-note">
            Only your private entry will change.
          </p>
          <div className="home-artwork-actions">
            <button
              className="button"
              type="button"
              disabled={saving}
              onClick={() => void applyArtwork()}
            >
              {saving ? 'Saving…' : 'Use as cover'}
            </button>
            <Link
              className="button secondary"
              to={`/app/write/${sheet.entry.id}`}
              onClick={() => setSheet(null)}
            >
              Open entry
            </Link>
          </div>
        </Modal>
      )}
    </section>
  )
}
