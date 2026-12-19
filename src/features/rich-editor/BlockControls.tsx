import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Editor } from '@tiptap/core'
import {
  Plus,
  ArrowUp,
  ArrowLeft,
  ArrowDown,
  Copy,
  Trash2,
  ChevronRight,
  Type,
} from 'lucide-react'
import { BlockIcon } from './BlockIcon'
import {
  applyBlock,
  blockCommands,
  currentBlock,
  editBlock,
  menuPosition,
} from './editorCommands'
import { SlashMenu } from './SlashMenu'
export function BlockControls({
  editor,
  disabled,
  onInsert,
}: {
  editor: Editor
  disabled: boolean
  onInsert: (id: (typeof blockCommands)[number]['id']) => void
}) {
  const [open, setOpen] = useState(false)
  const [insertOpen, setInsertOpen] = useState(false)
  const [insertIndex, setInsertIndex] = useState(0)
  const [convert, setConvert] = useState(false)
  const insertTrigger = useRef<HTMLButtonElement | null>(null)
  const insertSelection = useRef(editor.state.selection.getBookmark())
  const pointerSelectionCaptured = useRef(false)
  const actionMenu = useRef<HTMLDivElement>(null)
  const actionAnchor = useRef({ left: 0, right: 0, top: 0, bottom: 0 })
  const [top, setTop] = useState(0)
  const [position, setPosition] = useState({
    left: 12,
    top: 12,
    width: 276,
    maxHeight: 294,
  })
  const [insertPosition, setInsertPosition] = useState({
    left: 12,
    top: 12,
    width: 276,
    maxHeight: 294,
  })
  useEffect(() => {
    const update = () => {
      if (editor.isDestroyed) return
      const b = currentBlock(editor)
      const dom = editor.view.nodeDOM(b.from)
      if (dom instanceof HTMLElement)
        setTop(
          dom.getBoundingClientRect().top -
            editor.view.dom.getBoundingClientRect().top,
        )
    }
    editor.on('selectionUpdate', update)
    editor.on('update', update)
    update()
    return () => {
      editor.off('selectionUpdate', update)
      editor.off('update', update)
    }
  }, [editor])
  useEffect(() => {
    const showActions = (left: number, top: number) => {
      actionAnchor.current = { left, right: left, top, bottom: top }
      setPosition(menuPosition(actionAnchor.current, 236, 248))
      setConvert(false)
      setOpen(true)
    }
    const contextMenu = (event: MouseEvent) => {
      event.preventDefault()
      showActions(event.clientX, event.clientY)
    }
    const keyboardMenu = (event: KeyboardEvent) => {
      if (
        !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))
      )
        return
      event.preventDefault()
      const block = currentBlock(editor)
      const dom = editor.view.nodeDOM(block.from)
      const rect =
        dom instanceof HTMLElement ? dom.getBoundingClientRect() : editor.view.dom.getBoundingClientRect()
      showActions(rect.left, rect.top)
    }
    let surface: HTMLElement | null = null
    const attach = () => {
      if (editor.isDestroyed) return
      try {
        surface = editor.view.dom
        surface.addEventListener('contextmenu', contextMenu)
        surface.addEventListener('keydown', keyboardMenu)
      } catch {
        // TipTap's view is attached by EditorContent later in this commit.
      }
    }
    const frame = requestAnimationFrame(attach)
    return () => {
      cancelAnimationFrame(frame)
      surface?.removeEventListener('contextmenu', contextMenu)
      surface?.removeEventListener('keydown', keyboardMenu)
    }
  }, [editor])
  useEffect(() => {
    if (!open) return
    actionMenu.current
      ?.querySelector<HTMLButtonElement>('button:not(:disabled)')
      ?.focus()
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setOpen(false)
        editor.commands.focus()
      }
    }
    const outside = (e: PointerEvent) => {
      if (!(e.target as Element).closest('.editor-popover,.block-gutter'))
        setOpen(false)
    }
    const reposition = (event: Event) => {
      if (
        event.target instanceof Element &&
        event.target.closest('.editor-popover')
      )
        return
      const block = currentBlock(editor)
      const dom = editor.view.nodeDOM(block.from)
      const rect =
        dom instanceof HTMLElement ? dom.getBoundingClientRect() : editor.view.dom.getBoundingClientRect()
      actionAnchor.current = {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
      }
      setPosition(menuPosition(actionAnchor.current, 236, 248))
    }
    window.addEventListener('resize', reposition)
    window.visualViewport?.addEventListener('resize', reposition)
    window.visualViewport?.addEventListener('scroll', reposition)
    document.addEventListener('scroll', reposition, true)
    document.addEventListener('keydown', close)
    document.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('resize', reposition)
      window.visualViewport?.removeEventListener('resize', reposition)
      window.visualViewport?.removeEventListener('scroll', reposition)
      document.removeEventListener('scroll', reposition, true)
      document.removeEventListener('keydown', close)
      document.removeEventListener('pointerdown', outside)
    }
  }, [open, editor])
  useEffect(() => {
    if (!insertOpen) return
    const close = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setInsertOpen(false)
      insertTrigger.current?.focus()
    }
    const outside = (event: PointerEvent) => {
      const target = event.target
      if (
        target instanceof Element &&
        !target.closest('.editor-popover,.block-gutter')
      )
        setInsertOpen(false)
    }
    const reposition = () => {
      if (insertTrigger.current)
        setInsertPosition(
          menuPosition(insertTrigger.current.getBoundingClientRect(), 276),
        )
    }
    window.addEventListener('resize', reposition)
    window.visualViewport?.addEventListener('resize', reposition)
    window.visualViewport?.addEventListener('scroll', reposition)
    document.addEventListener('scroll', reposition, true)
    document.addEventListener('keydown', close)
    document.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('resize', reposition)
      window.visualViewport?.removeEventListener('resize', reposition)
      window.visualViewport?.removeEventListener('scroll', reposition)
      document.removeEventListener('scroll', reposition, true)
      document.removeEventListener('keydown', close)
      document.removeEventListener('pointerdown', outside)
    }
  }, [insertOpen])
  if (disabled || editor.isDestroyed) return null
  const block = currentBlock(editor)
  return (
    <>
      <div className="block-gutter" style={{ top }}>
        <button
          ref={insertTrigger}
          className="block-insert-trigger"
          type="button"
          title="Insert block"
          aria-label="Insert block"
          aria-haspopup="listbox"
          aria-expanded={insertOpen}
          onPointerDown={(event) => {
            insertSelection.current = editor.state.selection.getBookmark()
            pointerSelectionCaptured.current = true
            event.preventDefault()
          }}
          onClick={(event) => {
            if (!pointerSelectionCaptured.current)
              insertSelection.current = editor.state.selection.getBookmark()
            pointerSelectionCaptured.current = false
            insertTrigger.current = event.currentTarget
            setInsertPosition(
              menuPosition(event.currentTarget.getBoundingClientRect(), 276),
            )
            setInsertIndex(0)
            setOpen(false)
            setInsertOpen((wasOpen) => !wasOpen)
          }}
        >
          <Plus size={17} />
        </button>
      </div>
      {insertOpen && (
        <SlashMenu
          state={{ ...insertPosition, index: insertIndex }}
          items={blockCommands}
          label="Insert block"
          focusActive
          onChoose={(id) => {
            setInsertOpen(false)
            const state = editor.state
            editor.view.dispatch(
              state.tr.setSelection(
                insertSelection.current.resolve(state.doc),
              ),
            )
            onInsert(id)
          }}
          onKey={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              setInsertOpen(false)
              insertTrigger.current?.focus()
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              setInsertIndex(
                (insertIndex +
                  (event.key === 'ArrowDown' ? 1 : -1) +
                  blockCommands.length) %
                  blockCommands.length,
              )
            }
          }}
        />
      )}
      {open &&
        createPortal(
          <div
            className="block-actions-menu editor-popover compact-block-menu"
            role="group"
            aria-label="Current block actions"
            ref={actionMenu}
            style={position}
          >
            {convert ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setConvert(false)
                    requestAnimationFrame(() =>
                      actionMenu.current
                        ?.querySelector<HTMLButtonElement>('button')
                        ?.focus(),
                    )
                  }}
                >
                  <ArrowLeft size={16} /> <span>Block actions</span>
                </button>
                <div className="block-menu-grid">
                  {blockCommands
                    .filter(
                      (command) =>
                        command.id !== 'image' && command.id !== 'voice',
                    )
                    .map((command) => (
                      <button
                        type="button"
                        key={command.id}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                          applyBlock(editor, command.id)
                          setOpen(false)
                        }}
                      >
                        <BlockIcon id={command.id} />{' '}
                        <span>{command.label}</span>
                      </button>
                    ))}
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={block.node.isAtom}
                  onClick={() => {
                    setConvert(true)
                    requestAnimationFrame(() =>
                      actionMenu.current
                        ?.querySelector<HTMLButtonElement>('button')
                        ?.focus(),
                    )
                  }}
                >
                  <Type size={16} /> <span>Convert to</span>{' '}
                  <ChevronRight size={14} />
                </button>
                {(
                  [
                    ['up', 'Move up', ArrowUp],
                    ['down', 'Move down', ArrowDown],
                    ['duplicate', 'Duplicate block', Copy],
                    ['delete', 'Delete block', Trash2],
                  ] as const
                ).map(([action, label, Icon]) => (
                  <button
                    type="button"
                    key={action}
                    disabled={
                      (action === 'duplicate' &&
                        block.node.type.name === 'journalVoice') ||
                      (action === 'up' && !block.index) ||
                      (action === 'down' &&
                        block.index === editor.state.doc.childCount - 1)
                    }
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      editBlock(editor, action)
                      setOpen(false)
                    }}
                  >
                    <Icon size={16} /> <span>{label}</span>
                  </button>
                ))}
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  )
}
