import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Feather,
  LockKeyhole,
  RefreshCw,
  Shuffle,
  Sparkles,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { newDraft, type Draft } from '../journal/journalApi'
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

const ideas = [
  [
    'Three good things',
    'What are three good things that happened today, however small?',
    'met-art-436534',
  ],
  [
    'A letter to my future self',
    'A year from now, I hope you remember…',
    'met-lake-george',
  ],
  [
    'Clear my head',
    'What keeps coming back to mind? Put it here without trying to solve it.',
    'met-art-11130',
  ],
  [
    'A tiny victory',
    'What did you do today that once felt difficult?',
    'met-art-436535',
  ],
  [
    'Someone I miss',
    'If you could have an hour with them, what would you talk about?',
    'met-place-12460',
  ],
  [
    'A fresh start',
    'What would you like to do differently tomorrow morning?',
    'forest-light',
  ],
  [
    'An unsent letter',
    'What would you write if you never had to send it?',
    'soft-blossoms',
  ],
  [
    'My favorite place',
    'Describe a place where you can be yourself. What does it sound like?',
    'met-art-438817',
  ],
  [
    'A turning point',
    'When did a small decision change where you were headed?',
    'met-art-436833',
  ],
]
const scenes = [
  ['met-art-437317', 'misty-reflection'],
  ['met-landers-peak', 'met-art-438817'],
  ['pacific-dusk', 'met-art-437159'],
  ['met-art-436121', 'met-art-436121'],
]

const promptPath = (text: string) =>
  '/app/write?prompt=' + encodeURIComponent(text)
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
  return (
    <section className="daily-scene" aria-label="Daily reflection prompt">
      <img
        className="daily-landscape"
        src={'/covers/' + picture + '-thumb.jpg'}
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
  const [offset, setOffset] = useState(0)
  const start = (dayIndex(today) + offset) % ideas.length
  return (
    <section className="writing-ideas" aria-labelledby="ideas-title">
      <div className="home-section-heading">
        <h2 id="ideas-title">Writing ideas</h2>
        <button
          type="button"
          className="ideas-shuffle"
          onClick={() => setOffset((n) => n + 3)}
        >
          <Shuffle size={15} aria-hidden="true" /> Shuffle
        </button>
      </div>
      <div className="ideas-grid" aria-live="polite">
        {[0, 1, 2].map((i) => {
          const [name, question, art] = ideas[(start + i) % ideas.length]
          return (
            <Link className="idea" key={art} to={promptPath(question)}>
              <img
                src={'/covers/' + art + '-thumb.jpg'}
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

function useQuickDraft() {
  const [text, setText] = useState('')
  const [status, setStatus] = useState<'idle' | 'saving' | 'error' | 'saved'>(
    'idle',
  )
  const attemptRef = useRef<{ id: string; draft: Draft } | null>(null)
  const [savedId, setSavedId] = useState('')
  const saving = status === 'saving'
  useEffect(() => {
    if (!text.trim()) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [text])
  return {
    text,
    setText,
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

export function QuickEntry({
  onSave,
  guest,
}: {
  onSave: SaveThought
  guest: boolean
}) {
  const sharedDraft = useContext(DraftContext)
  const standaloneDraft = useQuickDraft()
  const {
    text,
    setText,
    status,
    setStatus,
    attemptRef,
    savedId,
    setSavedId,
    saving,
  } = sharedDraft ?? standaloneDraft
  async function save() {
    if (!text.trim() || saving) return
    // Retain the same insert ID on retry if a connection drops after the write.
    const request = attemptRef.current ?? {
      id: crypto.randomUUID(),
      draft: { ...newDraft(), body: text },
    }
    attemptRef.current = request
    setStatus('saving')
    try {
      await onSave(request.id, request.draft)
      setSavedId(request.id)
      attemptRef.current = null
      setText('')
      setStatus('saved')
    } catch {
      setStatus('error')
    }
  }
  return (
    <form
      className="quick-entry"
      aria-label="Quick entry"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <label>
        <span>
          <Feather size={17} aria-hidden="true" />
          Quick entry
        </span>
        <textarea
          value={text}
          rows={2}
          readOnly={saving}
          maxLength={500}
          autoComplete="off"
          placeholder="What’s on your mind?"
          onChange={(e) => {
            attemptRef.current = null
            setText(e.target.value)
            setStatus('idle')
          }}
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
      </label>
      <div className="quick-footer">
        <span role="status">
          {status === 'error' ? (
            'Save unconfirmed. Try again.'
          ) : status === 'saved' ? (
            <Link to={'/app/write/' + savedId}>
              <Check size={15} aria-hidden="true" />
              Saved · Open entry
            </Link>
          ) : (
            <>
              <LockKeyhole size={13} aria-hidden="true" />
              {guest ? 'This browser only' : 'Private'}
            </>
          )}
        </span>
        <button type="submit" disabled={saving || !text.trim()}>
          {saving ? 'Saving…' : status === 'error' ? 'Retry' : 'Save'}
          <ArrowRight size={15} aria-hidden="true" />
        </button>
      </div>
    </form>
  )
}
