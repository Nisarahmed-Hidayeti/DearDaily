import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { blockCommands } from './editorCommands'
import { BlockIcon } from './BlockIcon'
export type SlashState = {
  from: number
  to: number
  query: string
  index: number
  left: number
  top: number
  width: number
  maxHeight: number
}
export function SlashMenu({
  state,
  items,
  onChoose,
  onKey,
  label = 'Slash commands',
  focusActive = false,
}: {
  state: Pick<
    SlashState,
    'left' | 'top' | 'width' | 'maxHeight' | 'index'
  >
  items: readonly (typeof blockCommands)[number][]
  onChoose: (id: (typeof blockCommands)[number]['id']) => void
  onKey: (e: React.KeyboardEvent) => void
  label?: string
  focusActive?: boolean
}) {
  const menu = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const panel = menu.current
    const active = panel?.querySelector('[data-active="true"]')
    if (!panel || !active) return
    if (focusActive) (active as HTMLButtonElement).focus()
    const frame = panel.getBoundingClientRect()
    const item = active.getBoundingClientRect()
    if (item.bottom > frame.bottom - 6)
      panel.scrollTop += item.bottom - frame.bottom + 6
    else if (item.top < frame.top + 6)
      panel.scrollTop -= frame.top + 6 - item.top
  }, [state.index, state.maxHeight, items.length, focusActive])
  return createPortal(
    <div
      ref={menu}
      className="block-picker editor-popover"
      style={{
        left: state.left,
        top: state.top,
        width: state.width,
        maxHeight: state.maxHeight,
      }}
      onKeyDown={onKey}
      role="group"
      aria-label={label}
    >
      <div
        className="block-menu-grid"
        role="listbox"
        aria-label="Block commands"
        id="writing-block-commands"
      >
        {items.map((item, i) => (
          <button
            key={item.id}
            id={`block-command-${i}`}
            type="button"
            role="option"
            aria-label={`${item.label} ${item.hint}`}
            aria-selected={i === state.index}
            data-active={i === state.index}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onChoose(item.id)}
          >
            <BlockIcon id={item.id} />
            <span>{item.label}</span>
          </button>
        ))}
        {!items.length && <p>No matching blocks</p>}
      </div>
    </div>,
    document.body,
  )
}
