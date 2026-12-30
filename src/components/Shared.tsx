import { ArrowUpRight, X } from 'lucide-react'
import { Link, useInRouterContext, useLocation } from 'react-router-dom'
import { useEffect, useRef, useId } from 'react'
import type { ReactNode, CSSProperties } from 'react'
import { useOverlayDismiss } from './useOverlayDismiss'
import { useSheetViewport } from './useSheetViewport'
export function Logo() {
  return (
    <Link className="logo" to="/" aria-label="DearDaily home">
      <img
        src="/brand/deardaily-64.png"
        width="25"
        height="25"
        alt=""
        aria-hidden="true"
      />
      <span>
        DearDaily<span className="accent">.</span>
      </span>
    </Link>
  )
}
export function DemoNotice() {
  return (
    <div className="demo-notice">
      <span className="status-dot" />
      Sample space{' '}
      <span>
        · Fictional sample content · Guest writing stays on this device
      </span>
    </div>
  )
}
export function PageHeading({
  eyebrow,
  title,
  children,
  level = 1,
}: {
  eyebrow?: string
  title: string
  children?: ReactNode
  level?: 1 | 2
}) {
  const Heading = level === 1 ? 'h1' : 'h2'
  return (
    <header className="page-heading">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <Heading className="page-heading-title">{title}</Heading>
      </div>
      {children}
    </header>
  )
}
export function Scene({
  kind = 'mountains',
  className = '',
}: {
  kind?: string
  className?: string
}) {
  return (
    <div aria-hidden="true" className={`scene scene-${kind} ${className}`}>
      <div className="moon" />
      <div className="ridge ridge-back" />
      <div className="ridge ridge-front" />
      <div className="water" />
    </div>
  )
}
type ModalProps = {
  className?: string
  closeOnBackdrop?: boolean
  style?: CSSProperties
  title: string
  children: ReactNode
  onClose: () => void
}

export function Modal(props: ModalProps) {
  const inRouter = useInRouterContext()
  if (!inRouter) return <ModalContent {...props} isHome />
  return <RoutedModal {...props} />
}

function RoutedModal(props: ModalProps) {
  const { pathname } = useLocation()
  return <ModalContent {...props} isHome={pathname === '/' || pathname === '/app'} />
}

function ModalContent({
  title,
  children,
  onClose,
  className = '',
  style,
  closeOnBackdrop = true,
  isHome,
}: ModalProps & { isHome: boolean }) {
  const titleId = useId()
  const ref = useRef<HTMLDialogElement>(null)
  const viewportStyle = useSheetViewport(!isHome, ref)
  const { closing, requestClose: dismiss } = useOverlayDismiss(ref, onClose)
  const modalStyle = isHome ? style : { ...viewportStyle, ...style }
  const requestClose = isHome ? () => onClose() : dismiss
  useEffect(() => {
    const dialog = ref.current
    const previousFocus = document.activeElement
    dialog?.showModal()
    return () => {
      dialog?.close()
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
        previousFocus.focus(isHome ? undefined : { preventScroll: true })
    }
  }, [isHome])
  return (
    <dialog
      ref={ref}
      className={`modal ${className}${
        isHome ? '' : ` modal-responsive${closing ? ' is-closing' : ''}`
      }`}
      style={modalStyle}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // A nested file picker also emits cancel when dismissed.
        if (event.target !== event.currentTarget) return
        // The parent decides when to unmount, including during a pending save.
        event.preventDefault()
        requestClose()
      }}
      onClick={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) requestClose()
      }}
    >
      <div className="modal-header">
        <h2 id={titleId}>{title}</h2>
        <button
          autoFocus
          className="icon-button"
          aria-label="Close dialog"
          onClick={requestClose}
        >
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function ArrowLink({
  to,
  children,
}: {
  to: string
  children: ReactNode
}) {
  return (
    <Link className="text-link" to={to}>
      {children}
      <ArrowUpRight size={16} />
    </Link>
  )
}

export function LoadingState({ children }: { children: ReactNode }) {
  return (
    <p className="loading-state" role="status">
      <span className="loading-orbit" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

export type WorkspaceLoadingView = 'home' | 'journal' | 'write' | 'explore'

export function WorkspaceLoading({
  view,
  children,
  embedded = false,
}: {
  view: WorkspaceLoadingView
  children: ReactNode
  embedded?: boolean
}) {
  return (
    <section
      className={`workspace-loading workspace-loading-${view}${embedded ? ' is-embedded' : ''}`}
      aria-busy="true"
    >
      <p className="workspace-loading-status" role="status">
        <span className="workspace-loading-mark" aria-hidden="true">
          ✧
        </span>
        <span>{children}</span>
      </p>
      <div className="workspace-loading-skeleton" aria-hidden="true">
        {!embedded && (
          <div className="workspace-loading-heading">
            <span className="workspace-skeleton-block is-heading" />
            <span className="workspace-skeleton-block is-subheading" />
          </div>
        )}
        {view === 'home' && (
          <>
            <div className="workspace-loading-home-line">
              <span className="workspace-skeleton-block is-short" />
              <span className="workspace-skeleton-block is-date" />
            </div>
            <div className="workspace-loading-memory workspace-skeleton-panel">
              <span className="workspace-skeleton-block is-label" />
              <span className="workspace-skeleton-block is-memory-title" />
              <span className="workspace-skeleton-block is-memory-date" />
            </div>
            <div className="workspace-loading-compose workspace-skeleton-panel">
              <span className="workspace-skeleton-block is-compose-title" />
              <span className="workspace-skeleton-block is-compose-line" />
            </div>
            <div className="workspace-loading-prompt-row">
              <span className="workspace-skeleton-panel" />
              <span className="workspace-skeleton-panel" />
            </div>
          </>
        )}
        {view === 'journal' && (
          <>
            {!embedded && (
              <div className="workspace-loading-filter-row">
                <span className="workspace-skeleton-panel" />
                <span className="workspace-skeleton-panel" />
                <span className="workspace-skeleton-panel" />
              </div>
            )}
            <div className="workspace-loading-card-grid">
              {[0, 1, 2, 3].map((item) => (
                <div className="workspace-loading-journal-card" key={item}>
                  <span className="workspace-skeleton-panel" />
                  <span className="workspace-skeleton-block is-card-title" />
                  <span className="workspace-skeleton-block is-card-meta" />
                </div>
              ))}
            </div>
          </>
        )}
        {view === 'write' && (
          <div className="workspace-loading-paper workspace-skeleton-panel">
            <div className="workspace-loading-paper-tools">
              <span className="workspace-skeleton-panel" />
              <span className="workspace-skeleton-panel" />
            </div>
            <span className="workspace-skeleton-block is-paper-title" />
            <span className="workspace-skeleton-block is-paper-line" />
            <span className="workspace-skeleton-block is-paper-line" />
            <span className="workspace-skeleton-block is-paper-line is-paper-line-short" />
          </div>
        )}
        {view === 'explore' && (
          <>
            {!embedded && (
              <>
                <span className="workspace-loading-search workspace-skeleton-panel" />
                <div className="workspace-loading-filter-row">
                  {[0, 1, 2, 3].map((item) => (
                    <span className="workspace-skeleton-panel" key={item} />
                  ))}
                </div>
              </>
            )}
            <div className="workspace-loading-card-grid workspace-loading-explore-grid">
              {[0, 1, 2].map((item) => (
                <div className="workspace-loading-explore-card" key={item}>
                  <span className="workspace-skeleton-panel" />
                  <span className="workspace-skeleton-block is-card-title" />
                  <span className="workspace-skeleton-block is-card-meta" />
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  )
}
