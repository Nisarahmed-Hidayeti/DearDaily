import {
  Download,
  Ellipsis,
  Eye,
  Globe2,
  PencilLine,
  Pin,
  Trash2,
} from 'lucide-react'
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type KeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router-dom'
import { Modal } from '../../components/Shared'
import { useAuth } from '../auth/AuthProvider'
import { exportMarkdown, loadEntry, type Draft } from '../journal/journalApi'
import { entryTitle } from '../journal/journalApi'
import { deleteDeviceDraft, setDeviceDraftPin } from '../journal/localDrafts'
import { updatePinnedState } from '../pins/PinControl'
import './entry-quick-actions.css'

type EntryStorage = 'cloud' | 'device' | 'offline'

const OpenQuickActionContext = createContext<{
  openId: string | null
  setOpenId: (id: string | null) => void
} | null>(null)

export function EntryQuickActionsProvider({
  children,
}: {
  children: ReactNode
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  return (
    <OpenQuickActionContext.Provider value={{ openId, setOpenId }}>
      {children}
    </OpenQuickActionContext.Provider>
  )
}

export function EntryQuickActions({
  id,
  draft,
  storage,
  pinned,
  published,
  onPin,
  onDelete,
  onChanged,
}: {
  id: string
  draft: Partial<Draft>
  storage: EntryStorage
  pinned: boolean
  published?: boolean | null
  onPin?: (next: boolean) => Promise<boolean | void>
  onDelete?: () => Promise<void>
  onChanged?: () => void
}) {
  const context = useContext(OpenQuickActionContext)
  const { client, session } = useAuth()
  const location = useLocation()
  const title = entryTitle(draft.title ?? '', draft.entry_date ?? '')
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ top: 8, left: 8, maxHeight: 300 })
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const isOpen = context ? context.openId === id : false
  const setOpen = (open: boolean) => {
    setFeedback('')
    if (context) context.setOpenId(open ? id : null)
  }
  const cloudActionsAvailable =
    storage === 'cloud' && typeof published === 'boolean'

  useLayoutEffect(() => {
    if (!isOpen || !trigger.current) return
    const place = () => {
      const anchor = trigger.current?.getBoundingClientRect()
      const popup = menu.current
      if (!anchor || !popup) return
      const margin = 8
      const height = Math.min(popup.scrollHeight, innerHeight - margin * 2)
      const below = innerHeight - anchor.bottom - margin
      const above = anchor.top - margin
      const openDown = below >= height || below >= above
      const top = openDown
        ? Math.min(anchor.bottom + 6, innerHeight - height - margin)
        : Math.max(margin, anchor.top - height - 6)
      const left = Math.max(
        margin,
        Math.min(anchor.right - 208, innerWidth - 208 - margin),
      )
      setPosition({ top, left, maxHeight: innerHeight - margin * 2 })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    const first = menu.current?.querySelector<HTMLElement>('[role="menuitem"]')
    first?.focus({ preventScroll: true })
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    const outside = (event: PointerEvent) => {
      const target = event.target
      if (
        target instanceof Node &&
        !menu.current?.contains(target) &&
        !trigger.current?.contains(target)
      )
        setOpen(false)
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  })

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        '[role="menuitem"]:not([aria-disabled="true"]):not(:disabled)',
      ),
    )
    const current = items.indexOf(document.activeElement as HTMLElement)
    if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
      requestAnimationFrame(() => trigger.current?.focus())
      return
    }
    if (event.key === 'Tab') {
      setOpen(false)
      return
    }
    let next = -1
    if (event.key === 'ArrowDown') next = (current + 1) % items.length
    else if (event.key === 'ArrowUp')
      next = (current - 1 + items.length) % items.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = items.length - 1
    if (next >= 0) {
      event.preventDefault()
      items[next]?.focus()
    }
  }

  async function togglePin() {
    if (busy) return
    setBusy(true)
    setFeedback('')
    try {
      const updated = onPin
        ? await onPin(!pinned)
        : storage === 'cloud' && client
          ? await updatePinnedState(client, id, !pinned, 'journal')
          : storage === 'device'
            ? await setDeviceDraftPin(id, !pinned)
            : false
      if (updated === false) {
        setFeedback(
          storage === 'cloud'
            ? 'You can pin up to six entries.'
            : 'This entry could not be updated on this device.',
        )
        return
      }
      onChanged?.()
      setOpen(false)
      requestAnimationFrame(() => trigger.current?.focus())
    } catch {
      setFeedback('Pin change could not be confirmed. Try again.')
    } finally {
      setBusy(false)
    }
  }

  async function exportEntry() {
    if (busy) return
    setBusy(true)
    setFeedback('')
    try {
      if (storage === 'cloud') {
        if (!client || !session)
          throw new Error('Sign in to export this entry.')
        const row = await loadEntry(client, session.user.id, id)
        exportMarkdown(row)
      } else {
        exportMarkdown(draft as Draft)
      }
      setOpen(false)
    } catch {
      setFeedback('This entry could not be exported. Try again.')
    } finally {
      setBusy(false)
    }
  }

  async function confirmLocalDelete() {
    if (busy) return
    setBusy(true)
    try {
      if (onDelete) await onDelete()
      else if (storage === 'device' && !(await deleteDeviceDraft(id)))
        throw new Error('Could not remove the local draft.')
      setConfirmDelete(false)
      onChanged?.()
    } catch {
      setFeedback('Delete could not be confirmed. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const returnState = {
    journalQuickAction: true,
    returnTo: `${location.pathname}${location.search}${location.hash}`,
    returnScrollY: window.scrollY,
  }
  const editorAction = (action: 'publish' | 'unpublish' | 'delete') =>
    `/app/write/${encodeURIComponent(id)}?quickAction=${action}`
  const editHref =
    storage === 'device'
      ? `/app/write?deviceDraft=${encodeURIComponent(id)}`
      : `/app/write/${encodeURIComponent(id)}`

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="journal-quick-trigger"
        aria-label={`More actions for ${title}`}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          setOpen(!isOpen)
        }}
        onKeyDown={(event) => {
          if (
            event.key === 'ArrowDown' ||
            event.key === 'Enter' ||
            event.key === ' '
          ) {
            event.preventDefault()
            setOpen(true)
          }
        }}
      >
        <Ellipsis size={18} aria-hidden="true" />
      </button>
      {isOpen &&
        createPortal(
          <div
            ref={menu}
            className="journal-quick-menu"
            role="menu"
            aria-label={`Actions for ${title}`}
            onKeyDown={onMenuKeyDown}
            style={{
              top: position.top,
              left: position.left,
              maxHeight: position.maxHeight,
            }}
          >
            <Link role="menuitem" to={editHref} onClick={() => setOpen(false)}>
              <PencilLine size={16} aria-hidden="true" />
              <span>Edit entry</span>
            </Link>
            {cloudActionsAvailable && !published && (
              <Link
                role="menuitem"
                to={editorAction('publish')}
                state={returnState}
                onClick={() => setOpen(false)}
              >
                <Globe2 size={16} aria-hidden="true" />
                <span>Publish story</span>
              </Link>
            )}
            {cloudActionsAvailable && published && (
              <>
                <Link
                  role="menuitem"
                  to={editorAction('unpublish')}
                  state={returnState}
                  onClick={() => setOpen(false)}
                >
                  <Globe2 size={16} aria-hidden="true" />
                  <span>Unpublish</span>
                </Link>
                <Link
                  role="menuitem"
                  to={`/explore/published/${encodeURIComponent(id)}`}
                  onClick={() => setOpen(false)}
                >
                  <Eye size={16} aria-hidden="true" />
                  <span>View public story</span>
                </Link>
              </>
            )}
            <button
              type="button"
              role="menuitem"
              disabled={busy}
              onClick={() => void togglePin()}
            >
              <Pin
                size={16}
                fill={pinned ? 'currentColor' : 'none'}
                aria-hidden="true"
              />
              <span>{pinned ? 'Unpin entry' : 'Pin entry'}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={busy}
              onClick={() => void exportEntry()}
            >
              <Download size={16} aria-hidden="true" />
              <span>Export entry</span>
            </button>
            <div className="journal-quick-divider" role="separator" />
            {storage === 'cloud' ? (
              <Link
                role="menuitem"
                className="journal-quick-destructive"
                to={editorAction('delete')}
                state={returnState}
                onClick={() => setOpen(false)}
              >
                <Trash2 size={16} aria-hidden="true" />
                <span>Delete entry</span>
              </Link>
            ) : (
              <button
                type="button"
                role="menuitem"
                className="journal-quick-destructive"
                disabled={busy || (!onDelete && storage !== 'device')}
                onClick={() => {
                  setOpen(false)
                  setConfirmDelete(true)
                }}
              >
                <Trash2 size={16} aria-hidden="true" />
                <span>Delete entry</span>
              </button>
            )}
            {feedback && (
              <p className="journal-quick-feedback" role="status">
                {feedback}
              </p>
            )}
          </div>,
          document.body,
        )}
      {confirmDelete && (
        <Modal
          title={
            storage === 'device'
              ? 'Delete this device entry?'
              : 'Delete this offline copy?'
          }
          onClose={() => {
            if (!busy) setConfirmDelete(false)
          }}
        >
          <p>
            {storage === 'device'
              ? 'This removes the device-only draft from this browser. It does not publish or sync the entry.'
              : 'This removes the encrypted copy from this device. Your account entry remains unchanged.'}
          </p>
          {feedback && <p role="alert">{feedback}</p>}
          <div className="row confirmation-actions">
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => setConfirmDelete(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="button journal-quick-confirm-delete"
              disabled={busy}
              onClick={() => void confirmLocalDelete()}
            >
              {busy ? 'Deleting…' : 'Delete entry'}
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
