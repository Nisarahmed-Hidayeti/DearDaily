import { startBlockDrag, type DropIndicator } from './blockDrag'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Editor } from '@tiptap/core'
import { GripVertical, Plus, ArrowUp, ArrowDown, Copy, Trash2, X, ChevronRight, Type } from 'lucide-react'
import { BlockIcon } from './BlockIcon'
import {
  applyBlock,
  blockCommands,
  currentBlock,
  editBlock,
  menuPosition,
} from './editorCommands'
export function BlockControls({
  editor,
  disabled,
  onPhoto,
  onVoice,
}: {
  editor: Editor
  disabled: boolean
  onPhoto?: () => void
  onVoice?: () => void
}) {
  const [open, setOpen] = useState<'insert' | 'actions' | null>(null)
  const [convert, setConvert] = useState(false)
  const [query, setQuery] = useState('')
  const [indicator, setIndicator] = useState<DropIndicator | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const dragCleanup = useRef<(() => void) | null>(null)
  const suppressClick = useRef(false)
  useEffect(() => () => dragCleanup.current?.(), [])
  const [top, setTop] = useState(0)
  const [position, setPosition] = useState({ left: 12, top: 12, width: 280 })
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
    if (!open) return
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setOpen(null)
        editor.commands.focus()
      }
    }
    const outside = (e: PointerEvent) => {
      if (!(e.target as Element).closest('.block-actions-menu,.block-gutter'))
        setOpen(null)
    }
    document.addEventListener('keydown', close)
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('keydown', close)
      document.removeEventListener('pointerdown', outside)
    }
  }, [open, editor])
  if (disabled || editor.isDestroyed) return null
  const block = currentBlock(editor)
  return (
    <>
      <span className="sr-only" role="status">
        {announcement}
      </span>
      {indicator &&
        createPortal(
          <div
            className="block-drop-indicator"
            style={indicator}
            aria-hidden="true"
          />,
          document.body,
        )}
      <div className="block-gutter" style={{ top }}>
        <button
          className="block-handle"
          title="Drag to move · click for block actions"
          onPointerDown={(event) => {
            if (event.button !== 0) return
            event.preventDefault()
            dragCleanup.current?.()
            dragCleanup.current = startBlockDrag(
              editor,
              event.currentTarget,
              {
                x: event.clientX,
                y: event.clientY,
                pointerId: event.pointerId,
              },
              currentBlock(editor).index,
              setIndicator,
              (moved, attempted) => {
                suppressClick.current = attempted
                if (attempted)
                  setAnnouncement(
                    moved
                      ? 'Block moved.'
                      : 'Block unchanged. Use Move up or Move down in Block actions.',
                  )
              },
            )
          }}
          aria-label="Block actions"
          aria-expanded={open === 'actions'}
          onClick={(e) => {
            if (suppressClick.current) {
              suppressClick.current = false
              return
            }
            setPosition(menuPosition(e.currentTarget.getBoundingClientRect()))
            setConvert(false)
            setOpen(open === 'actions' ? null : 'actions')
          }}
        >
          <GripVertical size={17} />
        </button>
        <button
          aria-label="Add a block"
          aria-expanded={open === 'insert'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(event) => {
            setPosition(
              menuPosition(event.currentTarget.getBoundingClientRect()),
            )
            setQuery('')
            setConvert(false)
            setOpen(open === 'insert' ? null : 'insert')
          }}
        >
          <Plus size={15} />
        </button>
      </div>
      {open &&
        createPortal(
          <div
            className="block-actions-menu editor-popover compact-block-menu"
            role="group"
            aria-label={open === 'insert' ? 'Insert a block' : 'Current block actions'}
            style={position}
          >
            <div className="block-menu-heading">
              <span>{open === 'insert' ? 'Add a block' : 'Block actions'}</span>
              <button type="button" aria-label="Close block actions" onClick={() => setOpen(null)}>
                <X size={16} />
              </button>
            </div>
            {open === 'insert' ? (
              <>
                <input
                  className="block-menu-search"
                  aria-label="Find a block"
                  placeholder="Search blocks…"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                <div className="block-menu-grid">
                  {blockCommands.filter((command) =>
                    (command.label + ' ' + command.keywords).toLowerCase().includes(query.toLowerCase()),
                  ).map((command) => (
                    <button
                      type="button"
                      key={command.id}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setOpen(null)
                        if (command.id === 'voice') onVoice?.()
                        else if (command.id === 'image') onPhoto?.()
                        else {
                          if (block.node.type.name !== 'paragraph' || block.node.content.size)
                            editBlock(editor, 'add')
                          applyBlock(editor, command.id)
                        }
                      }}
                    >
                      <BlockIcon id={command.id} />
                      <span>{command.label}</span>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  aria-expanded={convert}
                  onClick={() => setConvert(!convert)}
                >
                  <Type size={16} /> <span>Convert to</span> <ChevronRight size={14} />
                </button>
                {convert && (
                  <div className="block-menu-grid">
                    {blockCommands.filter((command) =>
                      command.id !== 'divider' && command.id !== 'image' && command.id !== 'voice',
                    ).map((command) => (
                      <button type="button" key={command.id}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => { applyBlock(editor, command.id); setOpen(null) }}>
                        <BlockIcon id={command.id} /> <span>{command.label}</span>
                      </button>
                    ))}
                  </div>
                )}
                {([
                  ['up', 'Move up', ArrowUp],
                  ['down', 'Move down', ArrowDown],
                  ['duplicate', 'Duplicate block', Copy],
                  ['add', 'Add paragraph below', Plus],
                  ['delete', 'Delete block', Trash2],
                ] as const).map(([action, label, Icon]) => (
                  <button
                    type="button"
                    key={action}
                    disabled={
                      (action === 'duplicate' && block.node.type.name === 'journalVoice') ||
                      (action === 'up' && !block.index) ||
                      (action === 'down' && block.index === editor.state.doc.childCount - 1)
                    }
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => { editBlock(editor, action); setOpen(null) }}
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
