import { useId } from 'react'
import { ChevronDown, MessageCircle } from 'lucide-react'
import type { CommentMode } from './commentsApi'
import './comment-choices.css'

const labels = {
  both: 'Named or anonymous',
  named: 'Named only',
  paused: 'Read only',
  off: 'Off',
} satisfies Record<CommentMode, string>

export function isCommentMode(value: unknown): value is CommentMode {
  return typeof value === 'string' && Object.hasOwn(labels, value)
}

export function CommentChoices({
  mode,
  disabled,
  onMode,
  showHelp = true,
}: {
  mode: CommentMode
  disabled: boolean
  onMode: (mode: CommentMode) => void
  showHelp?: boolean
}) {
  const helpId = useId()
  const helpText =
    mode === 'named'
      ? 'Only readers with a visible public profile can post.'
      : mode === 'paused'
        ? 'Existing comments stay visible. New replies are paused.'
        : mode === 'off'
          ? 'Hides the conversation and stops new comments.'
          : ''
  return (
    <div className="comment-choices">
      <label className="comment-audience">
        <MessageCircle size={16} aria-hidden="true" />
        <span>Comments</span>
        <span className="comment-select">
          <select
            aria-label="Who can comment"
            aria-describedby={showHelp && helpText ? helpId : undefined}
            value={mode}
            disabled={disabled}
            onChange={(e) => {
              const value = e.currentTarget.value
              if (isCommentMode(value)) onMode(value)
            }}
          >
            {Object.entries(labels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <ChevronDown size={15} aria-hidden="true" />
        </span>
      </label>
      {showHelp && helpText && (
        <p className="comment-help" id={helpId}>
          {helpText}
        </p>
      )}
    </div>
  )
}
