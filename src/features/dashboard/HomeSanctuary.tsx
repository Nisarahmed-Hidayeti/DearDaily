import { useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChevronRight,
  EyeOff,
  ImagePlus,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Modal } from '../../components/Shared'
import { formatLocalDate, parseLocalDate } from '../../lib/dates'
import { entryTitle, localDay } from '../journal/journalApi'
import { PageCover } from '../rich-editor/PageCover'
import type { PhotoCoverId } from '../rich-editor/covers'
import type { HomeMemory } from './homeMemories'
import {
  memoryAgeLabel,
  selectHomeMemories,
  suggestedCover,
} from './homeMemories'
import './home.css'

const prompts = [
  'What felt quietly good about today?',
  'What would you like to remember from this week?',
  'What is taking up space in your mind right now?',
  'When did you feel most like yourself today?',
  'What small thing are you grateful you noticed?',
  'What can you let be unfinished for now?',
  'What would you tell a friend having your kind of day?',
]
const alternatePrompts = ['A letter to my future self', 'Three good things']

function promptFor(date: string) {
  const day = Number(date.slice(-2))
  return prompts[(day - 1) % prompts.length]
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
  activity?: ReactNode
  onWeekChange?: (offset: number) => void
  onUseArtwork?: (
    entry: HomeMemory,
    coverId: PhotoCoverId,
  ) => Promise<(() => Promise<boolean>) | null>
  workspaceKey?: string
}

function weekDates(today: string, offset: number) {
  const start = parseLocalDate(today)
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) + offset * 7)
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    const key = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-')
    return { date, key }
  })
}

function hasCover(entry: HomeMemory) {
  return Boolean(
    entry.cover || (entry.cover_preset && entry.cover_preset !== 'none'),
  )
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
}: {
  entry: HomeMemory
  suggestedId?: string
  className: string
  privateMedia?: boolean
}) {
  if (hasCover(entry))
    return (
      <PageCover
        className={className}
        size="thumbnail"
        priority={className.includes('hero')}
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
      loading={className.includes('hero') ? 'eager' : 'lazy'}
      fetchPriority={className.includes('hero') ? 'high' : undefined}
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
  activity,
  onWeekChange,
  onUseArtwork,
  workspaceKey = 'guest',
}: HomeSanctuaryProps) {
  const today = localDay()
  const [seed] = useState(() => crypto.randomUUID())
  const hiddenKey = `deardaily.home-hidden.v1:${workspaceKey}`
  const [hiddenState, setHiddenState] = useState(() => ({
    key: hiddenKey,
    values: readHidden(hiddenKey),
  }))
  const hidden =
    hiddenState.key === hiddenKey ? hiddenState.values : readHidden(hiddenKey)
  const selected = useMemo(() => {
    const rows = memories.length ? memories : onThisDay ? [onThisDay] : []
    return selectHomeMemories(
      rows.filter((entry) => !hidden.includes(entry.id)),
      today,
      seed,
      5,
      recentEntries.map((entry) => entry.id),
    )
  }, [memories, onThisDay, recentEntries, seed, today, hidden])
  const [activeIndex, setActiveIndex] = useState(0)
  const [weekOffset, setWeekOffset] = useState(0)
  const [prompt, setPrompt] = useState(() => promptFor(today))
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
  const days = weekDates(today, weekOffset)
  const written = new Set(activeDates)
  const shownIndex = Math.min(activeIndex, Math.max(0, selected.length - 1))
  const current = selected[shownIndex]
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
  const promptChoices = [prompt, ...alternatePrompts]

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
        behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)')
          .matches
          ? 'instant'
          : 'smooth',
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
      setAppliedArtwork((current) => ({ ...current, [entry.id]: sheet.coverId }))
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
    setActiveIndex(0)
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
        <div>
          <p className="home-date-eyebrow">Your journal</p>
          <time dateTime={today}>{formatLocalDate(parseLocalDate(today))}</time>
        </div>
        {activity}
      </header>

      {current ? (
        <section className="home-memories" aria-label="Memory carousel">
          <div className="home-section-heading">
            <h1>Remember this?</h1>
            {selected.length > 1 && (
              <span aria-live="polite" className="home-memory-count">
                {shownIndex + 1} / {selected.length}
              </span>
            )}
          </div>
          <div
            ref={memoryTrack}
            className="home-memory-track"
            role="region"
            aria-label="Your memories"
            tabIndex={0}
            onScroll={syncActiveMemory}
            onKeyDown={(event) => {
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
                  {fallback ? (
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
                      aria-label={`Open ${entryTitle(entry.title, entry.entry_date)}`}
                    >
                      <EntryArtwork
                        entry={entry}
                        className="home-memory-artwork home-memory-artwork-hero"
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
                      <time dateTime={entry.entry_date}>
                        {formatLocalDate(parseLocalDate(entry.entry_date))}
                      </time>
                    </div>
                    <div className="home-memory-actions">
                      {fallback && onUseArtwork && (
                        <button
                          className="home-memory-use"
                          type="button"
                          onClick={() =>
                            artwork && setSheet({ entry, coverId: artwork.id })
                          }
                          aria-label={`Choose artwork for ${entryTitle(entry.title, entry.entry_date)}`}
                        >
                          <ImagePlus size={17} aria-hidden="true" />
                        </button>
                      )}
                      <button
                        className="home-memory-use home-memory-hide"
                        type="button"
                        aria-label={`Hide ${entryTitle(entry.title, entry.entry_date)} from Home`}
                        onClick={() => hideMemory(entry)}
                      >
                        <EyeOff size={16} aria-hidden="true" />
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
                disabled={activeIndex === 0}
                onClick={() => goToMemory(shownIndex - 1)}
              >
                <ArrowLeft size={18} aria-hidden="true" />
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
                    className={index === activeIndex ? 'is-active' : ''}
                    aria-label={`Memory ${index + 1}`}
                    aria-current={index === activeIndex ? 'true' : undefined}
                    onClick={() => goToMemory(index)}
                  />
                ))}
              </div>
              <button
                className="home-carousel-arrow"
                type="button"
                aria-label="Next memory"
                disabled={activeIndex >= selected.length - 1}
                onClick={() => goToMemory(shownIndex + 1)}
              >
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            </div>
          )}
        </section>
      ) : (
        <section
          className="home-prompt-card"
          aria-label="Daily reflection prompt"
        >
          <div className="home-prompt-art" aria-hidden="true">
            <span>✧</span>
          </div>
          <div className="home-prompt-content">
            <p className="home-memory-age">A moment for you</p>
            <Link
              className="home-prompt-link"
              aria-label={`Write this reflection: ${prompt}`}
              to={`/app/write?prompt=${encodeURIComponent(prompt)}`}
            >
              <h1>{prompt}</h1>
              <ChevronRight size={21} aria-hidden="true" />
            </Link>
            <div
              className="home-prompt-alternates"
              aria-label="Other writing prompts"
            >
              {promptChoices.slice(1).map((choice) => (
                <button
                  key={choice}
                  type="button"
                  onClick={() => setPrompt(choice)}
                >
                  {choice}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="home-week-panel" aria-label="Writing calendar">
        <div className="home-section-heading">
          <h2>
            <CalendarDays size={18} aria-hidden="true" /> Writing days
          </h2>
          <nav className="home-week-nav" aria-label="Change week">
            <button
              type="button"
              aria-label="Previous week"
              onClick={() => changeWeek(weekOffset - 1)}
            >
              <ArrowLeft size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Current week"
              disabled={weekOffset === 0}
              onClick={() => changeWeek(0)}
            >
              Today
            </button>
            <button
              type="button"
              aria-label="Next week"
              disabled={weekOffset >= 0}
              onClick={() => changeWeek(weekOffset + 1)}
            >
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </nav>
        </div>
        <ol className="home-week-days" aria-label="Seven local calendar days">
          {days.map(({ date, key }) => {
            const active = written.has(key)
            const currentDay = key === today
            const label = new Intl.DateTimeFormat(undefined, {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            }).format(date)
            return (
              <li key={key}>
                {active ? (
                  <Link
                    className={`home-week-day is-written${currentDay ? ' is-today' : ''}`}
                    to={`/app/journal?date=${key}`}
                    aria-label={`${label}, open saved entries${currentDay ? ', today' : ''}`}
                  >
                    <span aria-hidden="true">
                      {new Intl.DateTimeFormat(undefined, {
                        weekday: 'narrow',
                      }).format(date)}
                    </span>
                    <strong>{date.getDate()}</strong>
                    <i aria-hidden="true" />
                  </Link>
                ) : (
                  <span
                    className={`home-week-day${currentDay ? ' is-today' : ''}`}
                    aria-label={`${label}${currentDay ? ', today' : ''}`}
                  >
                    <span aria-hidden="true">
                      {new Intl.DateTimeFormat(undefined, {
                        weekday: 'narrow',
                      }).format(date)}
                    </span>
                    <strong>{date.getDate()}</strong>
                    <i aria-hidden="true" />
                  </span>
                )}
              </li>
            )
          })}
        </ol>
      </section>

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
              const artwork = hasCover(entry) ? null : suggestedCover(entry)
              return (
                <Link
                  className="home-recent-card"
                  key={entry.id}
                  to={`/app/write/${entry.id}`}
                >
                  {hasCover(entry) ? (
                    <EntryArtwork
                      entry={entry}
                      className="home-recent-artwork"
                    />
                  ) : (
                    <img
                      className="home-recent-artwork"
                      src={artwork!.thumbnail}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      width="800"
                      height="520"
                    />
                  )}
                  <span className="home-recent-meta">
                    <time dateTime={entry.entry_date}>
                      {formatLocalDate(parseLocalDate(entry.entry_date))}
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
