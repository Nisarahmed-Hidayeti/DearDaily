import { useLocation } from 'react-router-dom'

/** A home reflection prompt is context for the editor, never saved as journal text. */
export function JournalPrompt() {
  const { search } = useLocation()
  const prompt = (new URLSearchParams(search).get('prompt') ?? '')
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
  if (!prompt) return null
  return (
    <aside className="journal-reflection-prompt" aria-label="Reflection prompt">
      <p className="eyebrow">A moment to reflect</p>
      <p>{prompt}</p>
    </aside>
  )
}
