import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Modal } from '../../components/Shared'
export function EntryDetails({
  open,
  onClose,
  children,
  sharing,
  initialPage = 'details',
}: {
  open: boolean
  onClose: () => void
  children: ReactNode
  sharing: ReactNode
  initialPage?: 'details' | 'share'
}) {
  const [mobile, setMobile] = useState(
    () => window.matchMedia?.('(max-width: 1100px)').matches ?? false,
  )
  const [height, setHeight] = useState(
    () => window.visualViewport?.height ?? window.innerHeight,
  )
  useEffect(() => {
    const media = window.matchMedia?.('(max-width: 1100px)')
    if (!media) return
    const changed = () => setMobile(media.matches)
    media.addEventListener('change', changed)
    return () => media.removeEventListener('change', changed)
  }, [])
  useEffect(() => {
    if (!open) return
    const update = () =>
      setHeight(window.visualViewport?.height ?? window.innerHeight)
    // The viewport may have resized while the sheet was closed.
    const frame = requestAnimationFrame(update)
    window.visualViewport?.addEventListener('resize', update)
    return () => {
      cancelAnimationFrame(frame)
      window.visualViewport?.removeEventListener('resize', update)
    }
  }, [open])
  useEffect(() => {
    if (!open || !mobile) return
    const frame = requestAnimationFrame(() => {
      const focused = document.activeElement
      if (
        focused instanceof HTMLElement &&
        focused.closest('.editor-details-sheet')
      )
        focused.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [height, open, mobile])
  if (mobile)
    return open ? (
      <Modal
        title="Details & share"
        className="editor-details-sheet"
        style={{ '--available-height': `${height}px` } as CSSProperties}
        onClose={onClose}
      >
        <DetailsPages
          details={children}
          sharing={sharing}
          initialPage={initialPage}
        />
      </Modal>
    ) : null
  return (
    <aside
      id="entry-details"
      className="entry-settings"
      hidden={!open}
      aria-labelledby="entry-details-heading"
    >
      <header className="entry-details-header">
        <h2 id="entry-details-heading">Details &amp; share</h2>
        <button className="quiet" onClick={onClose}>
          Close details
        </button>
      </header>
      <div className="details-desktop-body">
        {children}
        {sharing}
      </div>
    </aside>
  )
}

function DetailsPages({
  details,
  sharing,
  initialPage,
}: {
  details: ReactNode
  sharing: ReactNode
  initialPage: 'details' | 'share'
}) {
  const [page, setPage] = useState<'details' | 'share'>(initialPage)
  return (
    <>
      <div className="details-pages" role="group" aria-label="Choose a section">
        <button
          type="button"
          aria-pressed={page === 'details'}
          onClick={() => setPage('details')}
        >
          Page details
        </button>
        <button
          type="button"
          aria-pressed={page === 'share'}
          onClick={() => setPage('share')}
        >
          Share &amp; publish
        </button>
      </div>
      <div key={page} className="details-page">
        {page === 'details' ? details : sharing}
      </div>
    </>
  )
}

export function DetailsTrigger({
  open,
  onToggle,
}: {
  open: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      className="quiet writer-details-trigger"
      aria-expanded={open}
      onClick={onToggle}
    >
      Details &amp; share
    </button>
  )
}

export function useSuppressSavePage() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        !event.isComposing &&
        event.key.toLowerCase() === 's'
      )
        event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
