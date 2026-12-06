import { Node } from '@tiptap/core'
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react'
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { Mic, MoreHorizontal } from 'lucide-react'
import { VoiceNotes, VoicePlayer } from '../audio/VoiceNotes'
import type { WritingDocument } from './document'
import { audioTime, type VoiceNote } from '../audio/audio'

export type WritingVoice = {
  notes: VoiceNote[]
  onUpload?: (blob: Blob) => Promise<string>
  uploadAvailable?: boolean
  onAttach?: (note: VoiceNote, document?: WritingDocument) => void
  attachVoice?: (note: VoiceNote, pos?: number) => void
  onRename?: (id: string, title: string) => void
  onRemove?: (id: string) => void
  renderNote?: (note: VoiceNote) => ReactNode
}

export const WritingVoiceContext = createContext<WritingVoice | undefined>(
  undefined,
)

export function VoiceBlockCard({
  note,
  voice,
  onPlace,
  onDetach,
  editable,
}: {
  note: VoiceNote
  voice: WritingVoice
  onPlace?: () => void
  onDetach?: () => void
  editable: boolean
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({})
  const triggerRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!menuOpen) return
    const placeMenu = () => {
      const trigger = triggerRef.current?.getBoundingClientRect()
      if (!trigger) return
      const width = Math.min(248, window.innerWidth - 24)
      const left = Math.max(
        12,
        Math.min(trigger.right - width, window.innerWidth - width - 12),
      )
      const below = window.innerHeight - trigger.bottom
      const top =
        below < 210 ? Math.max(12, trigger.top - 206) : trigger.bottom + 6
      setMenuStyle({ position: 'fixed', left, top, width })
    }
    const close = (event: PointerEvent) => {
      if (
        !(event.target instanceof Element) ||
        !event.target.closest('.journal-voice-options')
      )
        setMenuOpen(false)
    }
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        triggerRef.current?.focus()
      }
    }
    placeMenu()
    window.addEventListener('resize', placeMenu)
    document.addEventListener('scroll', placeMenu, true)
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', keydown)
    return () => {
      window.removeEventListener('resize', placeMenu)
      document.removeEventListener('scroll', placeMenu, true)
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', keydown)
    }
  }, [menuOpen])
  return (
    <div className="journal-voice-card">
      <div className="journal-voice-heading">
        <Mic size={16} aria-hidden="true" />
        <span className="journal-voice-name">{note.title || 'Voice note'}</span>
        <small>{audioTime(note.end - note.start)}</small>
        {editable &&
          (voice.onRename || voice.onRemove || onDetach || onPlace) && (
            <div className="journal-voice-options">
              <button
                ref={triggerRef}
                type="button"
                aria-label="Voice note options"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((open) => !open)}
              >
                <MoreHorizontal size={18} />
              </button>
              {menuOpen && (
                <div
                  className="journal-voice-options-menu"
                  style={menuStyle}
                  role="menu"
                >
                  {voice.onRename && (
                    <label>
                      Name
                      <input
                        value={note.title}
                        maxLength={80}
                        onChange={(event) =>
                          voice.onRename?.(note.id, event.target.value)
                        }
                      />
                    </label>
                  )}
                  {onPlace && (
                    <button type="button" onClick={onPlace}>
                      Place in writing
                    </button>
                  )}
                  {onDetach && (
                    <button type="button" onClick={onDetach}>
                      Remove block only
                    </button>
                  )}
                  {voice.onRemove && (
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          !window.confirm(
                            'Remove this recording from your journal?',
                          )
                        )
                          return
                        onDetach?.()
                        voice.onRemove?.(note.id)
                      }}
                    >
                      Remove recording
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
      </div>
      {voice.renderNote ? (
        voice.renderNote(note)
      ) : (
        <VoicePlayer note={note} compact />
      )}
    </div>
  )
}

function VoiceBlock({ node, editor, deleteNode, getPos }: NodeViewProps) {
  const voice = useContext(WritingVoiceContext)
  const note = voice?.notes.find((item) => item.id === node.attrs.noteId)
  return (
    <NodeViewWrapper
      className="journal-voice-block"
      contentEditable={false}
      onClick={(event: React.MouseEvent) => {
        if (
          (event.target as Element).closest(
            'button, input, audio, a, summary, label',
          )
        )
          return
        const position = getPos()
        if (editor.isEditable && position !== undefined)
          editor.commands.setNodeSelection(position)
      }}
    >
      {voice && note ? (
        <VoiceBlockCard
          note={note}
          voice={voice}
          editable={editor.isEditable && !!voice.onRemove}
          onDetach={deleteNode}
        />
      ) : node.attrs.noteId === null && voice?.onUpload && voice.attachVoice ? (
        <div className="inline-voice-compose">
          <VoiceNotes
            composerOnly
            notes={[]}
            disabled={
              !editor.isEditable ||
              voice.uploadAvailable === false ||
              voice.notes.length >= 3
            }
            onUpload={voice.onUpload}
            onCancel={deleteNode}
            onChange={(notes) => {
              if (notes[0]) voice.attachVoice?.(notes[0], getPos())
            }}
          />
        </div>
      ) : (
        <div className="journal-voice-card">
          <span>
            {node.attrs.noteId === null
              ? 'Reconnect to record or upload audio.'
              : 'Voice note unavailable on this device.'}
          </span>
          {editor.isEditable && (
            <button type="button" onClick={deleteNode}>
              Remove block only
            </button>
          )}
        </div>
      )}
    </NodeViewWrapper>
  )
}

// The document stores only an opaque reference. The actual recording metadata
// and publication consent remain in the existing entry.voice_notes collection.
export const JournalVoice = Node.create({
  name: 'journalVoice',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return { noteId: { default: null } }
  },
  parseHTML() {
    return []
  },
  renderHTML() {
    // Copy/paste HTML must never contain private recording IDs or URLs.
    return ['div', { 'data-journal-voice': '' }, 'Voice note']
  },
  addNodeView() {
    return ReactNodeViewRenderer(VoiceBlock)
  },
})
