import { useState } from 'react'
import { X } from 'lucide-react'
import { useLocation } from 'react-router-dom'

/** A home reflection opens as a small, dismissible writing companion. */
export function JournalPrompt() {
  const { search } = useLocation()
  const prompt = (new URLSearchParams(search).get('prompt') ?? '')
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
  const [dismissedPrompt, setDismissedPrompt] = useState('')
  const open = Boolean(prompt && prompt !== dismissedPrompt)
  if (!prompt || !open) return null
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
    </aside>
  )
}
