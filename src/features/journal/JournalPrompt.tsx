import { useState } from 'react'
import { X } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import {
  photographicCovers,
  isPhotoCover,
  type PhotoCoverId,
} from '../rich-editor/covers'

/** A home reflection opens as a small, dismissible writing companion. */
export function JournalPrompt({
  onUseCover,
}: {
  onUseCover?: (cover: PhotoCoverId) => void
}) {
  const { search } = useLocation()
  const params = new URLSearchParams(search)
  const prompt = (params.get('prompt') ?? '')
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
  const [dismissedPrompt, setDismissedPrompt] = useState('')
  const open = Boolean(prompt && prompt !== dismissedPrompt)
  if (!prompt || !open) return null
  const requestedCover = params.get('cover')
  const cover =
    onUseCover && isPhotoCover(requestedCover)
      ? photographicCovers.find((item) => item.id === requestedCover)
      : undefined
  return (
    <aside
      className="journal-reflection-popover"
      role="region"
      aria-labelledby="journal-reflection-title"
    >
      <div className="journal-reflection-popover-content">
        <div>
          <p id="journal-reflection-title" className="eyebrow">
            A moment to reflect
          </p>
          <p>{prompt}</p>
        </div>
        <button
          type="button"
          className="journal-reflection-close"
          aria-label="Close reflection prompt"
          onClick={() => setDismissedPrompt(prompt)}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      {cover && (
        <div className="journal-cover-suggestion">
          <img src={cover.thumbnail} alt="" width="64" height="44" />
          <span>Use “{cover.name}” as this page’s cover?</span>
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              onUseCover?.(cover.id)
              setDismissedPrompt(prompt)
            }}
          >
            Use cover
          </button>
        </div>
      )}
    </aside>
  )
}
