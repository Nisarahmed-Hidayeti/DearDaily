import { ArrowUpRight, X } from 'lucide-react'
import { Link, useInRouterContext, useLocation } from 'react-router-dom'
import { useEffect, useRef, useId, useState } from 'react'
import type { ReactNode, CSSProperties } from 'react'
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
  eyebrow: string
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
  const { style: viewportStyle } = useSheetViewport(!isHome)
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef<number | undefined>(undefined)
  const modalStyle = isHome ? style : { ...viewportStyle, ...style }
  function requestClose() {
    if (isHome) {
      onClose()
      return
    }
    if (closeTimer.current !== undefined) return
    const reduceMotion =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    if (reduceMotion) {
      onClose()
      return
    }
    setClosing(true)
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = undefined
      setClosing(false)
      onClose()
    }, 150)
  }
  useEffect(() => {
    const dialog = ref.current
    const previousFocus = document.activeElement
    dialog?.showModal()
    return () => {
      if (closeTimer.current !== undefined)
        window.clearTimeout(closeTimer.current)
      dialog?.close()
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
        previousFocus.focus()
    }
  }, [])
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
