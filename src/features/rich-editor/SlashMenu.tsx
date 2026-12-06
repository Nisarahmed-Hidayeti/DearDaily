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
  onQuery,
  onChoose,
  onKey,
}: {
  state: Pick<
    SlashState,
    'left' | 'top' | 'width' | 'maxHeight' | 'query' | 'index'
  >
  items: readonly (typeof blockCommands)[number][]
  onQuery: (v: string) => void
  onChoose: (id: (typeof blockCommands)[number]['id']) => void
  onKey: (e: React.KeyboardEvent) => void
}) {
  return createPortal(
    <div
      className="block-picker editor-popover"
      style={{
        left: state.left,
        top: state.top,
        width: state.width,
        maxHeight: state.maxHeight,
      }}
      onKeyDown={onKey}
      role="group"
      aria-label="Slash commands"
    >
      <input
        className="block-menu-search"
        aria-label="Search blocks"
        aria-controls="writing-block-commands"
        value={state.query}
        placeholder="Search blocks…"
        onChange={(e) => onQuery(e.target.value)}
      />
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
