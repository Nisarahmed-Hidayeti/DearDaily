import { useId } from 'react'
import { Bell, ChevronDown, MessageCircle } from 'lucide-react'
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
  notifications,
  disabled,
  onMode,
  onNotifications,
}: {
  mode: CommentMode
  notifications: boolean
  disabled: boolean
  onMode: (mode: CommentMode) => void
  onNotifications: (enabled: boolean) => void
}) {
  const helpId = useId()
  return (
    <div className="comment-choices">
      <label className="comment-audience">
        <MessageCircle size={16} aria-hidden="true" />
        <span>Comments</span>
        <span className="comment-select">
          <select
            aria-label="Who can comment"
            aria-describedby={helpId}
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
      <p className="comment-help" id={helpId}>
        {mode === 'both' &&
          'Signed-in readers can use their profile or post anonymously.'}
        {mode === 'named' &&
          'Only readers with a visible public profile can post.'}
        {mode === 'paused' &&
          'Existing comments stay visible. New replies are paused.'}
        {mode === 'off' && 'Hides the conversation and stops new comments.'}
      </p>
      <label className="comment-alerts">
        <Bell size={16} aria-hidden="true" />
        In-app notifications
        <input
          className="share-switch"
          type="checkbox"
          aria-label="Send me in-app notifications about new comments"
          checked={notifications}
          disabled={disabled}
          onChange={(e) => onNotifications(e.currentTarget.checked)}
        />
      </label>
    </div>
  )
}
