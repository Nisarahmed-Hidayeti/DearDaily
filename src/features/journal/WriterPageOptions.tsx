import type { Appearance } from '../appearance/appearance'
import { studioPolishEnabled, writingFonts } from '../rich-editor/studioPolish'

export function WriterPageOptions({
  font,
  width,
  saving,
  onChange,
}: {
  font: string
  width: string
  saving: boolean
  onChange: (choice: Partial<Pick<Appearance, 'font' | 'width'>>) => void
}) {
  return (
    <details className="writer-page-options">
      <summary>Page options</summary>
      <div className="writer-preferences">
        <label>
          Writing font
          <select
            value={font}
            disabled={saving}
            onChange={(e) =>
              onChange({ font: e.target.value as Appearance['font'] })
            }
          >
            {(studioPolishEnabled
              ? writingFonts
              : writingFonts.slice(0, 2)
            ).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Page width
          <select
            value={width}
            disabled={saving}
            onChange={(e) =>
              onChange({ width: e.target.value as Appearance['width'] })
            }
          >
            <option value="narrow">Narrow</option>
            <option value="standard">Standard</option>
            <option value="wide">Wide</option>
          </select>
        </label>
      </div>
    </details>
  )
}
