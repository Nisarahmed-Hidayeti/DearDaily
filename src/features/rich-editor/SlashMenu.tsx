import { useId } from 'react'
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
  insertion = false,
}: {
  state: Pick<
    SlashState,
    'left' | 'top' | 'width' | 'maxHeight' | 'query' | 'index'
  >
  items: readonly (typeof blockCommands)[number][]
  onQuery: (v: string) => void
  onChoose: (id: (typeof blockCommands)[number]['id']) => void
  onKey: (e: React.KeyboardEvent) => void
  insertion?: boolean
}) {
  const insertionId = useId()
  const listId = insertion ? insertionId : 'writing-block-commands'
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
      aria-label={insertion ? 'Insert a block' : 'Slash commands'}
    >
      <input
        className="block-menu-search"
        autoFocus={insertion}
        aria-label="Search blocks"
        aria-controls={listId}
        value={state.query}
        placeholder="Search blocks…"
        onChange={(e) => onQuery(e.target.value)}
      />
      <div
        className="block-menu-grid"
        role={insertion ? undefined : 'listbox'}
        aria-label="Block commands"
        id={listId}
      >
        {items.map((item, i) => (
          <button
            key={item.id}
            id={insertion ? undefined : `block-command-${i}`}
            type="button"
            role={insertion ? undefined : 'option'}
            aria-label={insertion ? item.label : `${item.label} ${item.hint}`}
            aria-selected={insertion ? undefined : i === state.index}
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
