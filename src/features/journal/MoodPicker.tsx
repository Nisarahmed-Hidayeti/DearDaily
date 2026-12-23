import { availableMoods, moodOptions, type Mood } from './entryMetadata'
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
  const options = preview ? moodOptions : availableMoods
  return (
    <fieldset disabled={disabled} className="mood-picker">
      <legend>How are you feeling?</legend>
      <div className="moods">
        <button
          type="button"
          aria-pressed={value === null}
          className={value === null ? 'selected' : ''}
          onClick={() => onChange(null)}
        >
          <span className="mood-symbol" aria-hidden="true">—</span>
          <span className="mood-label">No mood</span>
        </button>
        {options.map(([mood, icon]) => (
          <button
            type="button"
            key={mood}
            aria-pressed={mood === value}
            className={mood === value ? 'selected' : ''}
            onClick={() => onChange(mood)}
          >
            <span className="mood-symbol" aria-hidden="true">
              {icon}
            </span>
            <span className="mood-label">{mood}</span>
          </button>
        ))}
      </div>
    </fieldset>
  )
}
