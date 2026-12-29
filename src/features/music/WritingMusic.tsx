import { useState } from 'react'
import { Music2 } from 'lucide-react'
import { Modal } from '../../components/Shared'
import { YouTubeMusic } from './YouTubeMusic'
import { youtubeVideoId, youtubeMusicEnabled } from './youtube'
import { validateMusic, type PrivateMusic, type StoryMusic } from './music'

export function WritingMusic({
  value: rawValue,
  onChange,
  publicCopy = false,
  disabled = false,
}: {
  value?: PrivateMusic | StoryMusic | null
  onChange?: (value: PrivateMusic | null) => void
  publicCopy?: boolean
  disabled?: boolean
}) {
  let value: PrivateMusic | StoryMusic | null = null
  try {
    if (rawValue) value = validateMusic(rawValue, !publicCopy)
  } catch {
    // Ignore unrecognized attachments without affecting the journal.
  }
  const [open, setOpen] = useState(false)
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')

  if (value?.provider === 'youtube') {
    return (
      <YouTubeMusic
        value={value}
        onChange={onChange}
        disabled={disabled}
        publicCopy={publicCopy}
      />
    )
  }
  if (publicCopy || !onChange || !youtubeMusicEnabled) return null

  return (
    <section
      className="story-youtube editor-youtube"
      aria-label="Writing music"
    >
      <button
        type="button"
        className="story-youtube-toggle"
        aria-label="Add music"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        <Music2 size={18} strokeWidth={1.8} aria-hidden="true" />
      </button>
      {open && (
        <Modal
          title="Add writing music"
          className="writing-music-dialog"
          onClose={() => setOpen(false)}
        >
          <form
            className="writing-music-dialog-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (disabled) return
              const id = youtubeVideoId(url)
              if (!id) {
                setError('Paste a YouTube video link.')
                return
              }
              onChange({ provider: 'youtube', kind: 'video', id, share: false })
              setUrl('')
              setOpen(false)
              setError('')
            }}
          >
            <label htmlFor="writing-music-url" className="sr-only">
              YouTube link
            </label>
            <input
              id="writing-music-url"
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="Paste a YouTube link"
              required
              disabled={disabled}
            />
            <button className="button writing-music-submit" disabled={disabled}>
              Attach music
            </button>
            {error && (
              <p className="writing-music-error" role="alert">
                {error}
              </p>
            )}
          </form>
          {value && (
            <button
              type="button"
              className="text-button"
              disabled={disabled}
              onClick={() => onChange(null)}
            >
              Remove old attachment
            </button>
          )}
        </Modal>
      )}
    </section>
  )
}
