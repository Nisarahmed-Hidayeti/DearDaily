import { useCallback, useEffect, useRef, useState } from 'react'
import { availableMoods } from '../journal/entryMetadata'
import type { ExploreFilters as Filters, StoryTypeFilter } from './filters'
import { isValidDateRange } from './filters'

export function ExploreFilters({
  initial,
  initialSort,
  anchor,
  position,
  onApply,
  onClose,
}: {
  initial: Filters
  initialSort: 'random' | 'latest' | 'oldest'
  anchor: HTMLElement | null
  position?: { top: number; right: number }
  onApply: (filters: Filters, sort: 'random' | 'latest' | 'oldest') => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState(initial)
  const [sort, setSort] = useState(initialSort)
  const [closing, setClosing] = useState(false)
  const closingRef = useRef(false)
  const closeTimer = useRef<number | undefined>(undefined)
  const panel = useRef<HTMLDivElement>(null)
  const returnFocus = anchor
  const requestClose = useCallback(() => {
    if (closingRef.current) return
    closingRef.current = true
    setClosing(true)
    const reduceMotion =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    if (reduceMotion) {
      onClose()
      return
    }
    closeTimer.current = window.setTimeout(onClose, 160)
  }, [onClose])
  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const marker = `explore-filters-${Date.now()}`
    const state = { ...(history.state ?? {}), exploreFilters: marker }
    window.history.pushState(state, '')
    const onPop = () => requestClose()
    const onKey = (event: KeyboardEvent) => {
      if (closingRef.current) {
        event.preventDefault()
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        requestClose()
      }
      if (event.key === 'Tab' && panel.current) {
        const nodes = [
          ...panel.current.querySelectorAll<HTMLElement>(
            'button,input,select,[tabindex]:not([tabindex="-1"])',
          ),
        ].filter((node) => !node.hasAttribute('disabled'))
        if (!nodes.length) return
        const first = nodes[0]
        const last = nodes[nodes.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('keydown', onKey)
    panel.current?.querySelector<HTMLElement>('button, input, select')?.focus()
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('keydown', onKey)
      if (closeTimer.current !== undefined)
        window.clearTimeout(closeTimer.current)
      if (window.history.state?.exploreFilters === marker) window.history.back()
      returnFocus?.focus()
    }
  }, [requestClose, returnFocus])
  function update(patch: Partial<Filters>) {
    setDraft((current) => ({ ...current, ...patch }))
  }
  function toggleMood(mood: (typeof availableMoods)[number][0]) {
    update({
      moods: draft.moods.includes(mood)
        ? draft.moods.filter((item) => item !== mood)
        : [...draft.moods, mood],
    })
  }
  function toggleType(type: StoryTypeFilter) {
    update({
      types: draft.types.includes(type)
        ? draft.types.filter((item) => item !== type)
        : [...draft.types, type],
    })
  }
  return (
    <div
      className={`explore-filter-backdrop${closing ? ' is-closing' : ''}`}
      onMouseDown={(event) => {
        if (!closingRef.current && event.target === event.currentTarget)
          requestClose()
      }}
    >
      <section
        ref={panel}
        className={`explore-filter-panel${closing ? ' is-closing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="explore-filter-title"
        style={
          position ? { top: position.top, right: position.right } : undefined
        }
      >
        <header className="explore-filter-head">
          <h2 id="explore-filter-title">Filters and sorting</h2>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setDraft({
                unseen: false,
                moods: [],
                date: 'any',
                from: '',
                through: '',
                types: [],
              })
              setSort('random')
            }}
          >
            Reset
          </button>
        </header>
        <div className="explore-filter-content">
          <fieldset className="explore-filter-section">
            <legend>Sort by</legend>
            <select
              aria-label="Sort by"
              value={sort}
              onChange={(event) =>
                setSort(event.target.value as typeof sort)
              }
            >
              <option value="random">Random</option>
              <option value="latest">Latest</option>
              <option value="oldest">Oldest</option>
            </select>
          </fieldset>
          <section className="explore-filter-section">
            <label className="explore-unseen-toggle">
              <span>
                <strong>Only unseen stories</strong>
                <small>Something you haven't read yet.</small>
              </span>
              <input
                type="checkbox"
                checked={draft.unseen}
                onChange={(event) => update({ unseen: event.target.checked })}
              />
            </label>
          </section>
          <fieldset className="explore-filter-section">
            <legend>Mood</legend>
            <p className="explore-filter-hint">
              Only public mood details are used.
            </p>
            <div className="explore-mood-options">
              {availableMoods.map(([mood, icon]) => (
                <button
                  type="button"
                  key={mood}
                  aria-pressed={draft.moods.includes(mood)}
                  onClick={() => toggleMood(mood)}
                >
                  <span aria-hidden="true">{icon}</span>
                  {mood}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="explore-filter-section">
            <legend>Date</legend>
            <select
              aria-label="Publication date"
              value={draft.date}
              onChange={(event) =>
                update({ date: event.target.value as Filters['date'] })
              }
            >
              <option value="any">Any time</option>
              <option value="7d">Past 7 days</option>
              <option value="30d">Past 30 days</option>
              <option value="year">This year</option>
              <option value="custom">Custom range</option>
            </select>
            {draft.date === 'custom' && (
              <div className="explore-date-range">
                <label>
                  From{' '}
                  <input
                    type="date"
                    value={draft.from}
                    onChange={(event) => update({ from: event.target.value })}
                  />
                </label>
                <label>
                  Through{' '}
                  <input
                    type="date"
                    value={draft.through}
                    onChange={(event) =>
                      update({ through: event.target.value })
                    }
                  />
                </label>
                {(draft.from || draft.through) &&
                  !isValidDateRange(draft.from, draft.through) && (
                    <p role="alert">Choose a valid date range.</p>
                  )}
              </div>
            )}
          </fieldset>
          <fieldset className="explore-filter-section">
            <legend>Story type</legend>
            <div className="explore-type-options">
              {(
                [
                  ['voice', 'With voice notes'],
                  ['photo', 'With photos'],
                  ['text', 'Text only'],
                ] as const
              ).map(([type, label]) => (
                <label key={type}>
                  <input
                    type="checkbox"
                    checked={draft.types.includes(type)}
                    onChange={() => toggleType(type)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <footer className="explore-filter-footer">
          <button
            type="button"
            className="button primary"
            disabled={
              draft.date === 'custom' &&
              !isValidDateRange(draft.from, draft.through)
            }
            onClick={() => {
              onApply(draft, sort)
              requestClose()
            }}
          >
            Apply filters and sort
          </button>
        </footer>
      </section>
    </div>
  )
}
