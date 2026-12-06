import { ImagePlus } from 'lucide-react'
import { VoiceNotes } from '../audio/VoiceNotes'
import { VoiceBlockCard, WritingVoiceContext, type WritingVoice } from './VoiceBlock'
import { BlockControls } from './BlockControls'
import { SlashMenu, type SlashState } from './SlashMenu'
import {
  applyBlock,
  blockCommands,
  currentBlock,
  menuPosition,
  type BlockCommand,
} from './editorCommands'
import { parseMarkdown, serializeMarkdown } from './markdownBridge'
import { writingExtensions } from './extensions'
import { LoadingState } from '../../components/Shared'
import { useEffect, useState, useRef } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { safeWritingLink, validateDocument } from './document'
import type { WritingDocument } from './document'
import './writer.css'
import './write-experience.css'

function matchesPersistedContent(
  editor: import('@tiptap/core').Editor,
  content: WritingDocument['content'],
) {
  const current = editor.state.doc
  const saved = editor.schema.nodeFromJSON(content)
  if (current.eq(saved)) return true

  // The editor may append a blank paragraph after a terminal block image.
  // That editor-only helper node should not create a save by itself.
  const last = current.lastChild
  if (last?.type.name === 'paragraph' && last.content.size === 0) {
    const withoutTrailingParagraph = current.copy(
      current.content.cut(0, current.content.size - last.nodeSize),
    )
    return withoutTrailingParagraph.eq(saved)
  }
  return false
}

function ValidatedRichWriter({
  value,
  onChange,
  disabled = false,
  onUpload,
  beforeFooter,
  footerAction,
  voice,
}: {
  value: WritingDocument
  onChange: (value: WritingDocument) => void
  disabled?: boolean
  onUpload?: (file: File) => Promise<string>
  beforeFooter?: import('react').ReactNode
  footerAction?: import('react').ReactNode
  voice?: WritingVoice
}) {
  const [error, setError] = useState('')
  const [markdownBusy, setMarkdownBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [voiceOpen, setVoiceOpen] = useState(false)
  const voicePosition = useRef<number | null>(null)
  const voiceComposer = useRef<HTMLDivElement>(null)
  const canAddVoice =
    !!voice?.onUpload &&
    !!voice.onAttach &&
    voice.uploadAvailable !== false &&
    !disabled &&
    voice.notes.length < 3 &&
    !voiceOpen
  useEffect(() => {
    if (voiceOpen) voiceComposer.current?.scrollIntoView?.({ block: 'nearest' })
  }, [voiceOpen])
  const fileInput = useRef<HTMLInputElement>(null),
    pendingPhoto = useRef<{ from: number; to: number } | null>(null)
  const [slash, setSlashState] = useState<SlashState | null>(null)
  const slashRef = useRef<SlashState | null>(null)
  const setSlash = (next: SlashState | null) => {
    slashRef.current = next
    setSlashState(next)
  }
  const filtered = (query: string) =>
    blockCommands.filter(
      (c) =>
        (c.label + ' ' + c.keywords).toLowerCase().includes(query.toLowerCase()),
    )
  const syncSlash = (current: import('@tiptap/core').Editor) => {
    const { $from } = current.state.selection
    const before = $from.parent.textBetween(0, $from.parentOffset, '', '')
    const match = before.match(/(?:^|\s)\/([a-z0-9 ]*)$/i)
    if (!match || !current.state.selection.empty) {
      if (slashRef.current) setSlash(null)
      return
    }
    const from = $from.pos - match[1].length - 1
    const coords = current.view.coordsAtPos($from.pos)
    setSlash({
      from,
      to: $from.pos,
      query: match[1],
      index: slashRef.current?.query === match[1] ? slashRef.current.index : 0,
      ...menuPosition(coords),
    })
  }
  const choose = (current: import('@tiptap/core').Editor, id: BlockCommand) => {
    const range = slashRef.current
    setSlash(null)
    if (id === 'voice') {
      if (!canAddVoice) {
        setError(!voice?.onUpload ? 'Sign in to a journal account to record or upload voice notes.' : voice.uploadAvailable === false ? 'Reconnect to add a voice note. Your writing is still available.' : voice.notes.length >= 3 ? 'This page already has three recordings.' : 'Finish the current recording first.')
        return
      }
      if (range) current.commands.deleteRange({ from: range.from, to: range.to })
      const block = currentBlock(current)
      voicePosition.current = block.from + block.node.nodeSize
      setVoiceOpen(true)
      return
    }
    if (id === 'image') {
      if (!onUpload) {
        setError(
          'Photo blocks need signed-in cloud storage. Your text and formatting still save on this device.',
        )
        return
      }
      pendingPhoto.current = range ?? {
        from: current.state.selection.to,
        to: current.state.selection.to,
      }
      fileInput.current?.click()
      return
    }
    applyBlock(current, id, range ?? undefined)
  }
  const [importText, setImportText] = useState<string | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const editorRef = useRef<import('@tiptap/core').Editor | null>(null)
  const editor = useEditor({
    extensions: writingExtensions(),
    content: value.content,
    editable: !disabled,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-label': 'Journal body',
        'aria-multiline': 'true',
        spellcheck: 'true',
        'aria-autocomplete': 'list',
        'aria-controls': 'writing-block-commands',
        'aria-expanded': slash ? 'true' : 'false',
        'aria-activedescendant': slash ? `block-command-${slash.index}` : '',
      },
      handlePaste: (_view, event) => {
        const photo = event.clipboardData?.files?.[0]
        if (!photo) return false
        if (onUpload) {
          event.preventDefault()
          void addPhoto(photo)
          return true
        }
        return false
      },
      handleDrop: (_view, event) => {
        const photo = event.dataTransfer?.files?.[0]
        if (!photo) return false
        if (onUpload) {
          event.preventDefault()
          const point = _view.posAtCoords({
            left: event.clientX,
            top: event.clientY,
          })
          if (point) pendingPhoto.current = { from: point.pos, to: point.pos }
          void addPhoto(photo)
          return true
        }
        return false
      },
      handleKeyDown: (_view, event) => {
        const menu = slashRef.current
        if (menu) {
          const items = filtered(menu.query)
          if (event.key === 'Escape') {
            setSlash(null)
            event.preventDefault()
            return true
          }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            setSlash({
              ...menu,
              index: items.length
                ? (menu.index +
                    (event.key === 'ArrowDown' ? 1 : -1) +
                    items.length) %
                  items.length
                : 0,
            })
            event.preventDefault()
            return true
          }
          if (event.key === 'Enter') {
            const choice = items[menu.index]
            if (choice && editorRef.current)
              choose(editorRef.current, choice.id)
            event.preventDefault()
            return true
          }
        }
        return false
      },
    },
    onSelectionUpdate: ({ editor: current }) => {
      if (slashRef.current && current.view.hasFocus()) syncSlash(current)
    },
    onUpdate: ({ editor: current }) => {
      syncSlash(current)
      if (disabled) return
      try {
        if (matchesPersistedContent(current, value.content)) return
        onChange(
          validateDocument({
            ...value,
            version: 1,
            content: current.getJSON(),
          }),
        )
        setError('')
      } catch (e) {
        setError(
          e instanceof Error
            ? e.message
            : 'Unsupported content. Export a copy before leaving.',
        )
      }
    },
  })
  useEffect(() => {
    editorRef.current = editor
    if (!editor) return
    const mapVoice = ({ transaction }: { transaction: import('@tiptap/pm/state').Transaction }) => {
      if (voicePosition.current !== null)
        voicePosition.current = transaction.mapping.map(voicePosition.current, 1)
    }
    editor.on('transaction', mapVoice)
    return () => {
      editor.off('transaction', mapVoice)
      editorRef.current = null
    }
  }, [editor])
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.setEditable(!disabled, false)
  }, [editor, disabled])
  // Only a confirmed reload changes value independently; never reset typing or history.
  useEffect(() => {
    if (
      editor &&
      !editor.isDestroyed &&
      !editor.state.doc.eq(editor.schema.nodeFromJSON(value.content))
    )
      editor.commands.setContent(value.content, { emitUpdate: false })
  }, [editor, value])
  useEffect(() => {
    const close = () => setSlash(null)
    const outside = (event: PointerEvent) => {
      const target = event.target
      if (
        target instanceof Element &&
        !target.closest('.block-picker, .ProseMirror')
      )
        close()
    }
    const reposition = () => {
      const current = editorRef.current,
        menu = slashRef.current
      if (!current || current.isDestroyed || !menu) return
      setSlash({
        ...menu,
        ...menuPosition(current.view.coordsAtPos(current.state.selection.to)),
      })
    }
    const scroll = (event: Event) => {
      if (!(
        event.target instanceof Element && event.target.closest('.block-picker')
      ))
        reposition()
    }
    window.addEventListener('resize', reposition)
    document.addEventListener('scroll', scroll, true)
    document.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('resize', reposition)
      document.removeEventListener('scroll', scroll, true)
      document.removeEventListener('pointerdown', outside)
    }
  }, [])
  if (!editor) return <LoadingState>Preparing your writing space…</LoadingState>
  async function addPhoto(file: File) {
    if (!editor || editor.isDestroyed || !onUpload || uploading) return
    let range = pendingPhoto.current ?? {
      from: editor.state.selection.to,
      to: editor.state.selection.to,
    }
    range = { from: range.to, to: range.to }
    pendingPhoto.current = null
    const expected = editor.state.doc.textBetween(range.from, range.to)
    const map = ({
      transaction,
    }: {
      transaction: import('@tiptap/pm/state').Transaction
    }) => {
      range = {
        from: transaction.mapping.map(range.from, 1),
        to: transaction.mapping.map(range.to, 1),
      }
    }
    editor.on('transaction', map)
    setUploading(true)
    try {
      const id = await onUpload(file)
      if (editor.isDestroyed) return
      if (editor.state.doc.textBetween(range.from, range.to) !== expected)
        range = { from: range.to, to: range.to }
      const inserted = editor.commands.insertContentAt(
        range,
        {
          type: 'journalImage',
          attrs: {
            assetId: id,
            publicId: null,
            alt: '',
            width: 'wide',
            align: 'center',
          },
        },
        { updateSelection: false },
      )
      if (!inserted)
        throw Error(
          'Photo uploaded, but insertion was not confirmed. Your writing is unchanged.',
        )
    } catch (e) {
      if (!editor.isDestroyed)
        setError(
          e instanceof Error
            ? e.message
            : 'Photo upload failed. Existing writing is unchanged.',
        )
    } finally {
      editor.off('transaction', map)
      if (!editor.isDestroyed) setUploading(false)
    }
  }
  const placedVoiceIds = new Set<string>()
  const collectVoiceIds = (node: import('@tiptap/core').JSONContent) => {
    if (node.type === 'journalVoice' && typeof node.attrs?.noteId === 'string')
      placedVoiceIds.add(node.attrs.noteId)
    node.content?.forEach(collectVoiceIds)
  }
  collectVoiceIds(value.content)
  const insertVoice = (id: string, position: number) => {
    if (editor.isDestroyed) return
    // Persist the exact proposed transaction, rather than reading a potentially
    // stale editor snapshot immediately after a React node-view update.
    try {
      const state = editor.view.state
      const target = state.doc.resolve(Math.max(0, Math.min(position, state.doc.content.size)))
      const boundary = target.depth ? target.after(1) : target.pos
      const node = state.schema.nodes.journalVoice.create({ noteId: id })
      const transaction = state.tr.insert(boundary, node)
      const document = validateDocument({ ...value, content: transaction.doc.toJSON() })
      editor.view.dispatch(transaction)
      onChange(document)
      setError('')
    } catch {
      setError('Recording saved, but placement was not confirmed. Use Place in writing to insert it again.')
    }
  }
  const textStyle = editor.getAttributes('textStyle')
  const highlight = editor.getAttributes('highlight')
  const tools = (
    <>
      <button
        type="button"
        disabled={disabled}
        aria-label="Bold"
        title="Bold"
        aria-pressed={editor.isActive('bold')}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <b>B</b>
      </button>
      <button
        type="button"
        disabled={disabled}
        aria-label="Underline"
        title="Underline"
        aria-pressed={editor.isActive('underline')}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        <u>U</u>
      </button>
      <label className="writer-color-picker" title="Text color">
        <input
          type="color"
          aria-label="Text color"
          value={textStyle.color ?? '#252525'}
          disabled={disabled}
          onChange={(event) =>
            editor.chain().focus().setColor(event.currentTarget.value).run()
          }
        />
      </label>
      <label className="writer-color-picker" title="Text background color">
        <input
          type="color"
          aria-label="Text background color"
          value={highlight.color ?? '#ffe082'}
          disabled={disabled}
          onChange={(event) =>
            editor
              .chain()
              .focus()
              .setHighlight({ color: event.currentTarget.value })
              .run()
          }
        />
      </label>
      <select
        className="writer-font-select"
        aria-label="Font family"
        value={textStyle.fontFamily ?? ''}
        disabled={disabled}
        onChange={(event) => {
          const font = event.currentTarget.value
          const chain = editor.chain().focus()
          if (font) chain.setFontFamily(font).run()
          else chain.unsetFontFamily().run()
        }}
      >
        <option value="">Default</option>
        <option value="Georgia">Serif</option>
        <option value="Arial">Sans serif</option>
        <option value="Palatino Linotype">Literary</option>
        <option value="Trebuchet MS">Humanist</option>
        <option value="Courier New">Monospace</option>
      </select>
      <button
        type="button"
        disabled={disabled}
        aria-label="Clear text styling"
        title="Clear font, text color, and highlight"
        onClick={() =>
          editor
            .chain()
            .focus()
            .unsetColor()
            .unsetHighlight()
            .unsetFontFamily()
            .run()
        }
      >
        Clear
      </button>
      <details className="writer-format-more">
        <summary aria-label="More text formatting">More</summary>
        <div className="writer-format-more-menu">
          {(['italic', 'strike', 'code'] as const).map((name) => (
            <button
              key={name}
              type="button"
              disabled={disabled}
              aria-label={name}
              aria-pressed={editor.isActive(name)}
              onClick={() => editor.chain().focus().toggleMark(name).run()}
            >
              {name === 'italic' ? (
                <i>I</i>
              ) : name === 'strike' ? (
                <s>S</s>
              ) : (
                '</>'
              )}
            </button>
          ))}
          <button
            type="button"
            disabled={disabled}
            onClick={() => setLink(editor.getAttributes('link').href ?? '')}
          >
            Link
          </button>
        </div>
      </details>
    </>
  )
  return (
    <div
      className="rich-writer"
      onMouseDown={(event) => {
        if (
          (event.target as Element).closest('button') &&
          !(event.target as Element).closest('[draggable="true"], .journal-voice-block, .inline-voice-compose, .legacy-voice-blocks')
        )
          event.preventDefault()
      }}
    >
      <BubbleMenu
        editor={editor}
        shouldShow={({ state }) => !disabled && !state.selection.empty}
        options={{ placement: 'top', offset: 8 }}
      >
        <div
          className="writer-toolbar writer-bubble"
          role="group"
          aria-label="Selection formatting"
        >
          {tools}
        </div>
      </BubbleMenu>
      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        aria-label="Upload a private photo"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) void addPhoto(file)
          event.target.value = ''
        }}
      />
      {uploading && (
        <LoadingState>Preparing and uploading your private photo…</LoadingState>
      )}
      <BlockControls
        editor={editor}
        disabled={disabled}
        onPhoto={() => choose(editor, 'image')}
        onVoice={() => choose(editor, 'voice')}
      />
      {slash && (
        <SlashMenu
          state={slash}
          items={filtered(slash.query)}
          onQuery={(query) => setSlash({ ...slash, query, index: 0 })}
          onChoose={(id) => choose(editor, id)}
          onClose={() => {
            setSlash(null)
            editor.commands.focus()
          }}
          onKey={(event) => {
            const items = filtered(slash.query)
            if (event.key === 'Escape') {
              event.preventDefault()
              setSlash(null)
              editor.commands.focus()
            }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              setSlash({
                ...slash,
                index: items.length
                  ? (slash.index +
                      (event.key === 'ArrowDown' ? 1 : -1) +
                      items.length) %
                    items.length
                  : 0,
              })
            }
            if (event.key === 'Enter') {
              event.preventDefault()
              if (items[slash.index]) choose(editor, items[slash.index].id)
            }
          }}
        />
      )}
      {link !== null && (
        <form
          className="writer-link"
          onSubmit={(e) => {
            e.preventDefault()
            if (!link.trim()) {
              editor.chain().focus().unsetLink().run()
              setLink(null)
            } else if (safeWritingLink(link)) {
              editor
                .chain()
                .focus()
                .extendMarkRange('link')
                .setLink({ href: link })
                .run()
              setLink(null)
            } else
              setError(
                'Use a complete http or https link without spaces or credentials.',
              )
          }}
        >
          <label>
            Link address
            <input
              autoFocus
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="https://example.com"
              maxLength={2048}
            />
          </label>
          <button type="submit">Apply link</button>
          <button type="button" onClick={() => setLink(null)}>
            Cancel
          </button>
        </form>
      )}
      <WritingVoiceContext.Provider value={voice}>
        <EditorContent editor={editor} />
      </WritingVoiceContext.Provider>
      {voiceOpen && voice?.onUpload && voice.onAttach && (
        <div className="inline-voice-compose" ref={voiceComposer}>
          <VoiceNotes
            composerOnly
            notes={[]}
            disabled={disabled || voice.uploadAvailable === false || voice.notes.length >= 3}
            onUpload={voice.onUpload}
            onCancel={() => {
              voicePosition.current = null
              setVoiceOpen(false)
            }}
            onChange={(notes) => {
              const note = notes[0]
              if (!note) return
              // Retain the recording even if the editor or its position changed.
              voice.onAttach?.(note)
              const position = voicePosition.current
              voicePosition.current = null
              if (position !== null) insertVoice(note.id, position)
              setVoiceOpen(false)
            }}
          />
        </div>
      )}
      {!!voice?.notes.some((note) => !placedVoiceIds.has(note.id)) && (
        <section className="legacy-voice-blocks" aria-label="Unplaced recordings">
          {voice.notes.filter((note) => !placedVoiceIds.has(note.id)).map((note) => (
            <VoiceBlockCard
              key={note.id}
              note={note}
              voice={voice}
              editable={!disabled && !!voice.onRemove}
              onPlace={
                !disabled && voice.onRemove
                  ? () => {
                      const block = currentBlock(editor)
                      insertVoice(note.id, block.from + block.node.nodeSize)
                    }
                  : undefined
              }
            />
          ))}
        </section>
      )}
      {onUpload && (
        <button
          type="button"
          className="mobile-photo-insert quiet"
          aria-label="Insert photo"
          title="Insert photo"
          disabled={disabled || uploading}
          onClick={() => {
            pendingPhoto.current = null
            fileInput.current?.click()
          }}
        >
          <ImagePlus size={20} />
        </button>
      )}
      {error && (
        <p role="alert">
          {error} The last valid document is retained. Undo or remove the
          unsupported content.
        </p>
      )}
      {beforeFooter}
      <div className="writer-bottom-controls">
        <details className="writer-file-options">
          <summary>Import / export</summary>
          <div className="writer-utilities">
            <button
              type="button"
              disabled={!onUpload || uploading}
              onClick={() => {
                pendingPhoto.current = null
                fileInput.current?.click()
              }}
            >
              Add private photo
            </button>
            {!onUpload && (
              <small>
                Photo uploads need signed-in cloud storage. Your writing and
                formatting still save on this device.
              </small>
            )}
            <button
              type="button"
              disabled={disabled}
              onClick={() => setImportText('')}
            >
              Import Markdown
            </button>
            <button
              type="button"
              disabled={markdownBusy}
              onClick={async () => {
                setMarkdownBusy(true)
                try {
                  const markdown = await serializeMarkdown(editor.getJSON())
                  const url = URL.createObjectURL(
                    new Blob([markdown], {
                      type: 'text/markdown;charset=utf-8',
                    }),
                  )
                  const a = document.createElement('a')
                  a.href = url
                  a.download = 'deardaily-writing.md'
                  a.click()
                  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
                } catch {
                  setError(
                    'Markdown export failed. Your saved writing is unchanged.',
                  )
                } finally {
                  setMarkdownBusy(false)
                }
              }}
            >
              Export Markdown
            </button>
          </div>
        </details>
        {footerAction}
      </div>
      {importText !== null && (
        <div className="markdown-import">
          <label>
            Markdown to append
            <textarea
              value={importText}
              maxLength={100000}
              onChange={(e) => setImportText(e.target.value)}
            />
          </label>
          <p>
            Appends supported Markdown. Tables, HTML and images may lose
            formatting; keep the original file. Underline exports as plain text.
            Photos export as labeled placeholders, without private links.
          </p>
          <button
            type="button"
            disabled={markdownBusy}
            onClick={async () => {
              setMarkdownBusy(true)
              try {
                const parsed = await parseMarkdown(importText)
                const next = validateDocument({
                  version: 1,
                  content: {
                    type: 'doc',
                    content: [
                      ...(editor.getJSON().content ?? []),
                      ...(parsed.content ?? []),
                    ],
                  },
                })
                editor
                  .chain()
                  .focus()
                  .insertContentAt(
                    editor.state.doc.content.size,
                    parsed.content ?? [],
                  )
                  .run()
                onChange({ ...value, content: next.content })
                setImportText(null)
                setError('')
              } catch (e) {
                setError(
                  e instanceof Error
                    ? e.message
                    : 'Import could not be validated. Original writing is retained.',
                )
              } finally {
                setMarkdownBusy(false)
              }
            }}
          >
            Append supported content
          </button>
          <button type="button" onClick={() => setImportText(null)}>
            Cancel import
          </button>
        </div>
      )}
    </div>
  )
}

export function RichWriter(props: Parameters<typeof ValidatedRichWriter>[0]) {
  let safe: WritingDocument | null = null
  try {
    safe = validateDocument(props.value)
  } catch {
    /* Preserve unsupported data; do not mount an editor that rewrites it. */
  }
  if (!safe)
    return (
      <div role="alert" className="auth-notice">
        This document uses unsupported content. Your saved data has not been
        replaced. Export your account data before restoring it with a supported
        editor.
      </div>
    )
  return <ValidatedRichWriter {...props} value={safe} />
}
