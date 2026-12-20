import { useState, type KeyboardEvent } from 'react'
import { Search } from 'lucide-react'
import { emojiCatalog } from './emojis'
export function EmojiPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}) {
  const [focused, setFocused] = useState(value)
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const choices = query
    ? emojiCatalog.filter(({ emoji, keywords, category }) =>
        `${emoji} ${keywords} ${category}`.toLowerCase().includes(query),
      )
    : emojiCatalog
  const active = choices.some((v) => v.emoji === focused)
    ? focused
    : choices[0]?.emoji
  const navigate = (e: KeyboardEvent<HTMLDivElement>) => {
    if (
      ![
        'ArrowRight',
        'ArrowLeft',
        'ArrowUp',
        'ArrowDown',
        'Home',
        'End',
      ].includes(e.key)
    )
      return
    const buttons = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>('button'),
    )
    const current = buttons.indexOf(e.target as HTMLButtonElement)
    if (current < 0) return
    e.preventDefault()
    const columns = getComputedStyle(e.currentTarget).gridTemplateColumns.split(
      ' ',
    ).length
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? buttons.length - 1
          : Math.max(
              0,
              Math.min(
                buttons.length - 1,
                current +
                  ({
                    ArrowRight: 1,
                    ArrowLeft: -1,
                    ArrowUp: -columns,
                    ArrowDown: columns,
                  }[e.key] ?? 0),
              ),
            )
    buttons[next]?.focus()
  }
  return (
    <fieldset disabled={disabled}>
      <legend className="sr-only">Page icon</legend>
      <div className="emoji-tools">
        <label>
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search emoji"
            placeholder="Search emoji"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        {value && (
          <button
            type="button"
            className="text-link"
            onClick={() => onChange('')}
          >
            Remove icon
          </button>
        )}
      </div>
      {!choices.length && (
        <p role="status">No matching emoji. Try another word.</p>
      )}
      <div
        className="emoji-grid"
        role="group"
        aria-label="Choose a page icon"
        onKeyDown={navigate}
      >
        {choices.map((item) => (
          <button
            type="button"
            key={item.emoji}
            title={item.keywords}
            aria-label={`Use ${item.emoji}`}
            aria-pressed={value === item.emoji}
            tabIndex={active === item.emoji ? 0 : -1}
            onFocus={() => setFocused(item.emoji)}
            onClick={() => onChange(item.emoji)}
          >
            {item.emoji}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
