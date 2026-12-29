import { Search, SlidersHorizontal } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useSheetViewport } from '../../components/useSheetViewport'
import { useOverlayDismiss } from '../../components/useOverlayDismiss'
import { PageHeading } from '../../components/Shared'
import { availableMoods } from '../journal/entryMetadata'

export const journalSortKey = 'deardaily.journal-sort'
export type JournalSort = 'random' | 'newest' | 'oldest' | 'title'

export function JournalFilters({
  heading = 'Journal entries',
  headingId,
  pageHeading,
  defaultOrder: defaultOrderProp,
  action,
  search,
  onSearch,
  order,
  mood,
  date,
  onApply,
}: {
  heading?: string
  headingId?: string
  pageHeading?: { eyebrow?: string; title: string }
  defaultOrder?: JournalSort
  action?: ReactNode
  search: string
  onSearch: (value: string) => void
  order: JournalSort
  mood: string
  date: string
  onApply: (order: JournalSort, mood: string, date: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const close = () => dialog.current?.close()
  const { closing, requestClose } = useOverlayDismiss(dialog, close)
  const dismiss = pageHeading ? requestClose : close
  const title = useId()
  const [open, setOpen] = useState(false)
  const viewport = useSheetViewport(Boolean(pageHeading && open), dialog)
  const defaultOrder: JournalSort =
    defaultOrderProp ?? (pageHeading ? 'newest' : 'random')
  const [draft, setDraft] = useState({ order, mood, date })
  const [position, setPosition] = useState({ top: 12, right: 12 })
  const active =
    order !== defaultOrder || mood !== 'All moods' || Boolean(date)
  const filterButton = (
    <button
      type="button"
      className="explore-filter-trigger"
      aria-label="Filters and sorting"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        setDraft({ order, mood, date })
        setPosition({
          top: Math.max(12, Math.min(rect.bottom + 8, innerHeight - 572)),
          right: Math.max(12, innerWidth - rect.right),
        })
        dialog.current?.showModal()
        setOpen(true)
      }}
    >
      <SlidersHorizontal size={16} aria-hidden="true" />
      {active && (
        <span
          className="explore-filter-indicator"
          aria-label="Journal options active"
        />
      )}
    </button>
  )
  const actions = (
    <div className="journal-heading-actions">
      {action}
      {filterButton}
    </div>
  )

  return (
    <>
      {pageHeading && (
        <PageHeading eyebrow={pageHeading.eyebrow} title={pageHeading.title}>
          {actions}
        </PageHeading>
      )}
      <div
        className={`explore-intro journal-search-toolbar${
          pageHeading ? '' : ' journal-search-toolbar-with-actions'
        }`}
      >
        {!pageHeading && (
          <div className="explore-heading-row">
            <h2 id={headingId} className="sr-only">
              {heading}
            </h2>
            {actions}
          </div>
        )}
        {pageHeading && (
          <h2 id={headingId} className="sr-only">
            {heading}
          </h2>
        )}
        <label className="explore-search">
          <Search size={19} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search your pages"
            placeholder="Search title, words or tags"
            value={search}
            onChange={(event) => onSearch(event.target.value)}
          />
        </label>
        <dialog
          ref={dialog}
          className={`explore-filter-panel journal-filter-dialog${
            pageHeading ? ' journal-library-filter-dialog' : ''
          }${closing ? ' is-closing' : ''}`}
          aria-labelledby={title}
          onCancel={
            pageHeading
              ? (event) => {
                  event.preventDefault()
                  requestClose()
                }
              : undefined
          }
          style={
            {
              ...(pageHeading && open ? viewport : {}),
              '--journal-filter-top': `${position.top}px`,
              '--journal-filter-right': `${position.right}px`,
            } as React.CSSProperties
          }
          onClose={() => setOpen(false)}
          onClick={(event) => {
            if (event.target !== event.currentTarget) return
            const rect = event.currentTarget.getBoundingClientRect()
            if (
              event.clientX < rect.left ||
              event.clientX > rect.right ||
              event.clientY < rect.top ||
              event.clientY > rect.bottom
            )
              dismiss()
          }}
        >
          <header className="explore-filter-head">
            <h2 id={title}>Filters and sorting</h2>
            <button
              type="button"
              className="text-button"
              onClick={() =>
                setDraft({
                  order: defaultOrder,
                  mood: 'All moods',
                  date: '',
                })
              }
            >
              Reset
            </button>
          </header>
          <div className="explore-filter-content">
            <fieldset className="explore-filter-section">
              <legend>Sort by</legend>
              <select
                aria-label="Sort by"
                value={draft.order}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    order: event.target.value as JournalSort,
                  })
                }
              >
                <option value="random">Random</option>
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
                <option value="title">Title</option>
              </select>
            </fieldset>
            <fieldset className="explore-filter-section">
              <legend>Mood</legend>
              <div className="explore-mood-options">
                {['All moods', ...availableMoods.map(([name]) => name)].map(
                  (name) => (
                    <button
                      type="button"
                      key={name}
                      aria-pressed={name === draft.mood}
                      onClick={() => setDraft({ ...draft, mood: name })}
                    >
                      {name}
                    </button>
                  ),
                )}
              </div>
            </fieldset>
            <fieldset className="explore-filter-section">
              <legend>Date</legend>
              <input
                className="journal-filter-date"
                aria-label="Date"
                type="date"
                value={draft.date}
                onChange={(event) =>
                  setDraft({ ...draft, date: event.target.value })
                }
              />
            </fieldset>
          </div>
          <footer className="explore-filter-footer">
            {pageHeading && (
              <button type="button" className="text-button" onClick={dismiss}>
                Cancel
              </button>
            )}
            <button
              type="button"
              className="button"
              onClick={() => {
                if (closing) return
                onApply(draft.order, draft.mood, draft.date)
                dismiss()
              }}
            >
              Apply filters and sort
            </button>
          </footer>
        </dialog>
      </div>
    </>
  )
}
