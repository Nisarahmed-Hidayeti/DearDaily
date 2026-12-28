import { useEffect, useRef, useState } from 'react'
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
  const [open, setOpen] = useState(Boolean(prompt))
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (!prompt || !open) return
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => {
      if (dialog?.open) dialog.close()
    }
  }, [open, prompt])

  if (!prompt || !open) return null
  return (
    <dialog
      ref={dialogRef}
      className="journal-reflection-popover"
      aria-labelledby="journal-reflection-title"
      onClose={() => setOpen(false)}
      onClick={(event) => {
        if (event.target === event.currentTarget) setOpen(false)
      }}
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
          onClick={() => setOpen(false)}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
    </dialog>
  )
}
