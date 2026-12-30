import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Feather,
  RefreshCw,
  Shuffle,
  SmilePlus,
  Sparkles,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { createUuid } from '../../lib/uuid'
import { newDraft, type Draft } from '../journal/journalApi'
import { richEditorEnabled } from '../rich-editor/config'
import { photographicCovers, type PhotoCoverId } from '../rich-editor/covers'
import { documentFromText } from '../rich-editor/document'
import { EmojiPicker } from '../rich-editor/EmojiPicker'
import { compatibleLegacyIcon } from '../rich-editor/emojis'
import { daysBetween } from './homeMemories'

const reflections = [
  'What’s one moment you’d keep from today?',
  'Who made today a little easier?',
  'What did you notice on your way home?',
  'What’s something you wish you’d said?',
  'When did you feel most like yourself?',
  'What made you lose track of time?',
  'What do you want to wake up to tomorrow?',
  'What’s a small win you nearly missed?',
  'What are you ready to let go of?',
  'What would you like to do again?',
  'What changed your mind today?',
  'What’s one thing you want to remember a year from now?',
  'Where did you find a moment of quiet?',
  'What felt different about today?',
  'Which part of today would you photograph?',
  'What would you tell a friend having your kind of day?',
  'What are you looking forward to?',
]

export const writingIdeas = [
  [
    'Three good things',
    'What are three good things that happened today, however small?',
  ],
  ['A letter to my future self', 'A year from now, I hope you remember…'],
  [
    'Clear my head',
    'What keeps coming back to mind? Put it here without trying to solve it.',
  ],
  ['A tiny victory', 'What did you do today that once felt difficult?'],
  [
    'Someone I miss',
    'If you could have an hour with them, what would you talk about?',
  ],
  ['A fresh start', 'What would you like to do differently tomorrow morning?'],
  ['An unsent letter', 'What would you write if you never had to send it?'],
  [
    'My favorite place',
    'Describe a place where you can be yourself. What does it sound like?',
  ],
  [
    'A turning point',
    'When did a small decision change where you were headed?',
  ],
  ['A kind thing I noticed', 'What small kindness stayed with you today?'],
  ['A moment of courage', 'When did you show up even though it felt hard?'],
  ['The long way home', 'What did you notice when you slowed down?'],
  ['A song for today', 'What song fits today, and what does it bring back?'],
  [
    'Something I’m learning',
    'What are you beginning to understand about yourself?',
  ],
  ['A little more wonder', 'What made you pause and look twice?'],
  ['If this day had a color', 'What color would today be, and why?'],
  ['A promise to myself', 'What is one gentle promise you want to keep?'],
  [
    'The version I’m becoming',
    'What is changing in you, even if nobody else can see it?',
  ],
  [
    'A day I want to remember',
    'What detail would help you step back into this day later?',
  ],
  ['What I need tonight', 'What would help you feel a little more settled?'],
  [
    'A conversation that stayed',
    'What did someone say that you’re still thinking about?',
  ],
  [
    'My small sanctuary',
    'Where do you feel most at ease, and what makes it yours?',
  ],
  ['A door I could open', 'What is one thing you’re curious enough to try?'],
  ['Letting the day end', 'What can you set down for now?'],
  ['A note of gratitude', 'What ordinary thing are you glad was there today?'],
] as const

const ideaColors = [
  '#a879ee',
  '#ef8ab8',
  '#69b8c9',
  '#e8a454',
  '#85b98b',
  '#718fe2',
  '#cf83df',
  '#d77867',
  '#75b8a5',
  '#c2a45f',
  '#8b9be8',
  '#e18694',
  '#66a9d9',
  '#b18bdc',
  '#91b76d',
  '#dc9c64',
  '#729ac0',
  '#c47f9f',
  '#82b9c0',
  '#b396e8',
  '#d18773',
  '#84ad79',
  '#758fd4',
  '#d2a06d',
  '#ad86c3',
] as const

type DisplayIdea = {
  name: string
  question: string
  cover: PhotoCoverId
  thumbnail: string
  color: string
}

export function sampleWritingIdeas(
  random: () => number = Math.random,
): DisplayIdea[] {
  const remaining = writingIdeas.map(([name, question]) => ({ name, question }))
  const selected: DisplayIdea[] = []
  const covers = [...photographicCovers]
  const colors = [...ideaColors]
  while (selected.length < 3) {
    const ideaIndex = Math.floor(random() * remaining.length)
    const [{ name, question }] = remaining.splice(ideaIndex, 1)
    const coverIndex = Math.floor(random() * covers.length)
    const [cover] = covers.splice(coverIndex, 1)
    const colorIndex = Math.floor(random() * colors.length)
    const [color] = colors.splice(colorIndex, 1)
    selected.push({
      name,
      question,
      cover: cover.id,
      thumbnail: cover.thumbnail,
      color,
    })
  }
  return selected
}

const scenes: PhotoCoverId[][] = [
  ['met-art-437317', 'misty-reflection'],
  ['met-landers-peak', 'met-art-438817'],
  ['pacific-dusk', 'met-art-437159'],
  ['met-art-436121', 'met-art-436121'],
]
export const homeCoverIds: PhotoCoverId[] = [
  ...scenes.flat(),
  'met-art-436534',
  'met-lake-george',
  'met-art-11130',
  'met-art-436535',
  'met-place-12460',
  'forest-light',
  'soft-blossoms',
  'met-art-438817',
  'met-art-436833',
]

const promptPath = (text: string, cover?: PhotoCoverId) => {
  const params = new URLSearchParams({ prompt: text })
  if (cover) params.set('cover', cover)
  return `/app/write?${params.toString()}`
}
const dayIndex = (day: string) => Math.abs(daysBetween('2000-01-01', day))

export function DailyScene({
  today,
  period,
}: {
  today: string
  period: number
}) {
  const [step, setStep] = useState(0)
  const index = dayIndex(today)
  const question = reflections[(index + step) % reflections.length]
  const picture = scenes[period][index % 2]
  const pictureCover = photographicCovers.find((cover) => cover.id === picture)
  return (
    <section className="daily-scene" aria-label="Daily reflection prompt">
      <img
        className="daily-landscape"
        src={pictureCover!.thumbnail}
        alt=""
        fetchPriority="high"
        width="800"
        height="520"
      />
      <div className="scene-content">
        <span className="scene-label">
          <Sparkles size={16} aria-hidden="true" />
          Daily reflection
        </span>
        <Link
          className="home-prompt-link"
          aria-label={'Write this reflection: ' + question}
          to={promptPath(question)}
        >
          <h1 aria-live="polite" aria-atomic="true">
            <span key={question}>{question}</span>
          </h1>
          <span className="scene-cta">
            Start writing <ArrowRight size={17} aria-hidden="true" />
          </span>
        </Link>
        <button
          type="button"
          className="scene-next"
          aria-label="Another reflection"
          title="Another reflection"
          onClick={() => setStep((n) => n + 1)}
        >
          <RefreshCw size={18} aria-hidden="true" />
        </button>
      </div>
    </section>
  )
}

export function WritingIdeas({ today }: { today: string }) {
  void today
  const [visibleIdeas, setVisibleIdeas] = useState(sampleWritingIdeas)
  return (
    <section className="writing-ideas" aria-labelledby="ideas-title">
      <div className="home-section-heading">
        <h2 id="ideas-title">Writing ideas</h2>
        <button
          type="button"
          className="ideas-shuffle"
          onClick={() => setVisibleIdeas(sampleWritingIdeas())}
        >
          <Shuffle size={15} aria-hidden="true" /> Shuffle
        </button>
      </div>
      <div className="ideas-grid" aria-live="polite">
        {visibleIdeas.map(({ name, question, cover, thumbnail, color }) => {
          return (
            <Link
              className="idea"
              key={name}
              to={promptPath(question, cover)}
              style={{ '--idea-color': color } as CSSProperties}
            >
              <img
                src={thumbnail}
                alt=""
                loading="lazy"
                width="400"
                height="220"
              />
              <span>{name}</span>
              <ArrowUpRight size={19} aria-hidden="true" />
            </Link>
          )
        })}
      </div>
    </section>
  )
}

export type SaveThought = (id: string, draft: Draft) => Promise<void>

function quickEntryDraft(text: string, icon: string): Draft {
  const draft = { ...newDraft(), body: text }
  if (!icon) return draft
  if (!richEditorEnabled)
    return { ...draft, body: text ? `${icon} ${text}` : icon }
  return {
    ...draft,
    writing_document: { ...documentFromText(text), icon },
    page_icon: compatibleLegacyIcon(icon),
  }
}

function useQuickDraft() {
  const [text, setText] = useState('')
  const [icon, setIcon] = useState('')
  const hasContent = Boolean(text.trim() || icon)
  const [status, setStatus] = useState<'idle' | 'saving' | 'error' | 'saved'>(
    'idle',
  )
  const attemptRef = useRef<{ id: string; draft: Draft } | null>(null)
  const [savedId, setSavedId] = useState('')
  const saving = status === 'saving'
  useEffect(() => {
    if (!hasContent) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [hasContent])
  return {
    text,
    setText,
    icon,
    setIcon,
    hasContent,
    status,
    setStatus,
    attemptRef,
    savedId,
    setSavedId,
    saving,
  }
}

const DraftContext = createContext<ReturnType<typeof useQuickDraft> | null>(
  null,
)

// The shell resets this boundary on account changes. Nothing is persisted until Save.
export function QuickDraftProvider({ children }: { children: ReactNode }) {
  const draft = useQuickDraft()
  return <DraftContext.Provider value={draft}>{children}</DraftContext.Provider>
}

function QuickEntryEmoji({
  value,
  disabled,
  onChange,
}: {
  value: string
  disabled: boolean
  onChange: (icon: string) => void
}) {
  const pickerId = useId()
  const picker = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const label = value ? `Change entry emoji ${value}` : 'Add entry emoji'
  return (
    <>
      <button
        type="button"
        className="quick-emoji-trigger"
        popoverTarget={pickerId}
        aria-haspopup="dialog"
        aria-label={label}
        title={label}
        disabled={disabled}
      >
        {value || <SmilePlus size={20} aria-hidden="true" />}
      </button>
      <div
        ref={picker}
        id={pickerId}
        popover="auto"
        className="quick-emoji-picker"
        role="dialog"
        aria-label="Entry emoji"
        onToggle={(event) => setOpen(event.newState === 'open')}
        onKeyDown={(event) => {
          // Searching for an emoji must never submit the entry.
          if (event.key === 'Enter' && event.target instanceof HTMLInputElement)
            event.preventDefault()
        }}
      >
        {open && (
          <EmojiPicker
            value={value}
            disabled={disabled}
            onChange={(next) => {
              picker.current?.hidePopover()
              if (next !== value) onChange(next)
            }}
          />
        )}
      </div>
    </>
  )
}

export function QuickEntry({
  onSave,
  guest,
}: {
  onSave: SaveThought
  guest: boolean
}) {
  const sharedDraft = useContext(DraftContext)
  const standaloneDraft = useQuickDraft()
  const textId = useId()
  const {
    text,
    setText,
    icon,
    setIcon,
    hasContent,
    status,
    setStatus,
    attemptRef,
    savedId,
    setSavedId,
    saving,
  } = sharedDraft ?? standaloneDraft
  function edit(nextText: string, nextIcon: string) {
    attemptRef.current = null
    setText(nextText)
    setIcon(nextIcon)
    setStatus('idle')
  }
  async function save() {
    if (!hasContent || saving) return
    // Retain the same insert ID on retry if a connection drops after the write.
    const request = attemptRef.current ?? {
      id: createUuid(),
      draft: quickEntryDraft(text, icon),
    }
    attemptRef.current = request
    setStatus('saving')
    try {
      await onSave(request.id, request.draft)
      setSavedId(request.id)
      attemptRef.current = null
      setText('')
      setIcon('')
      setStatus('saved')
    } catch {
      setStatus('error')
    }
  }
  return (
    <form
      className="quick-entry"
      aria-label="Quick entry"
      aria-description={guest ? 'Saved only in this browser' : 'Private'}
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <div className="quick-compose">
        <div className="quick-heading">
          <label htmlFor={textId}>
            <Feather size={17} aria-hidden="true" />
            Quick entry
          </label>
          <QuickEntryEmoji
            value={icon}
            disabled={saving}
            onChange={(next) => edit(text, next)}
          />
        </div>
        <textarea
          id={textId}
          value={text}
          rows={3}
          readOnly={saving}
          maxLength={500}
          autoComplete="off"
          placeholder="What’s on your mind?"
          onChange={(e) => edit(e.target.value, icon)}
          onKeyDown={(e) => {
            if (
              (e.metaKey || e.ctrlKey) &&
              e.key === 'Enter' &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault()
              void save()
            }
          }}
        />
      </div>
      <div className="quick-footer">
        <span role="status">
          {status === 'error' ? (
            'Save unconfirmed. Try again.'
          ) : status === 'saved' ? (
            <Link to={'/app/write/' + savedId}>
              <Check size={15} aria-hidden="true" />
              Saved · Open entry
            </Link>
          ) : null}
        </span>
        <button type="submit" disabled={saving || !hasContent}>
          {saving ? 'Saving…' : status === 'error' ? 'Retry' : 'Save'}
          <ArrowRight size={15} aria-hidden="true" />
        </button>
      </div>
    </form>
  )
}
