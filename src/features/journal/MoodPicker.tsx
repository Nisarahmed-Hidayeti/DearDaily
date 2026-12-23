import { availableMoods, moodOptions, type Mood } from './entryMetadata'
import { useState } from 'react'
export function MoodPicker({
  value,
  onChange,
  disabled = false,
  preview = false,
}: {
  value: Mood | null
  onChange: (mood: Mood | null) => void
  disabled?: boolean
  preview?: boolean
}) {
  const [open, setOpen] = useState(preview)
  const [all, setAll] = useState(false)
  const options = preview || all ? moodOptions : availableMoods
  return (
    <fieldset disabled={disabled} className="mood-picker">
      <legend>Mood (optional)</legend>
      <button
        type="button"
        className="quiet"
        aria-pressed={value !== null}
        onClick={() => setOpen(!open)}
      >
        {value ?? 'Add mood'}
      </button>
      {value && (
        <button type="button" className="quiet" onClick={() => onChange(null)}>
          Clear mood
        </button>
      )}
      {open && (
        <>
          <div className="moods">
            {options.map(([mood, icon]) => (
              <button
                type="button"
                key={mood}
                aria-pressed={mood === value}
                className={mood === value ? 'selected' : ''}
                onClick={() => {
                  onChange(mood)
                  setOpen(false)
                }}
              >
                <span className="mood-symbol" aria-hidden="true">
                  {icon}
                </span>
                <span className="mood-label">{mood}</span>
              </button>
            ))}
          </div>
          {!preview && (
            <button
              type="button"
              className="quiet"
              onClick={() => setAll(!all)}
            >
              {all ? 'Show fewer moods' : 'All moods'}
            </button>
          )}
        </>
      )}
    </fieldset>
  )
}
