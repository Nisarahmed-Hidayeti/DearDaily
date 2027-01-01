import { ImagePlus } from 'lucide-react'
import type { VoiceNote } from '../audio/audio'
import {
  VoiceBlockCard,
  WritingVoiceContext,
  type WritingVoice,
} from './VoiceBlock'
import { BlockControls } from './BlockControls'
import { SlashMenu, type SlashState } from './SlashMenu'
import {
  applyBlock,
  blockCommands,
  currentBlock,
  editBlock,
  menuPosition,
  type BlockCommand,
} from './editorCommands'
import { parseMarkdown, serializeMarkdown } from './markdownBridge'
import { writingExtensions } from './extensions'
import { LoadingState, WorkspaceLoading } from '../../components/Shared'
import { useEffect, useMemo, useState, useRef } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import type { Node as ProseMirrorNode, Schema } from '@tiptap/pm/model'
import { BubbleMenu } from '@tiptap/react/menus'
import { safeWritingLink, validateDocument } from './document'
import type { WritingDocument } from './document'
import './writer.css'
import './write-experience.css'

type PersistedContent = {
  content: WritingDocument['content']
  schema: Schema
  node: ProseMirrorNode
}

function matchesPersistedContent(
  editor: import('@tiptap/core').Editor,
  content: WritingDocument['content'],
  cache: { current: PersistedContent | null },
) {
  const current = editor.state.doc
  if (cache.current?.content !== content || cache.current.schema !== editor.schema)
    cache.current = { content, schema: editor.schema, node: editor.schema.nodeFromJSON(content) }
  const saved = cache.current.node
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
  const fileInput = useRef<HTMLInputElement>(null),
    pendingPhoto = useRef<{ from: number; to: number } | null>(null)
  const [slash, setSlashState] = useState<SlashState | null>(null)
  const slashRef = useRef<SlashState | null>(null)
  const setSlash = (next: SlashState | null) => {
    slashRef.current = next
    setSlashState(next)
  }
  const filtered = (query: string) =>
    blockCommands.filter((c) =>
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
      ...menuPosition(coords, 276),
    })
  }
  const choose = (
    current: import('@tiptap/core').Editor,
    id: BlockCommand,
    insertionAt?: number,
  ) => {
    const range = slashRef.current
    setSlash(null)
    if (id === 'voice') {
      if (!voice?.onUpload || !voice.onAttach) {
        setError(
          voice
            ? 'Reconnect to add a voice note.'
            : 'Sign in to a journal account to record or upload voice notes.',
        )
        return
      }
      if (voice.notes.length >= 3) {
        setError('This page already has three recordings.')
        return
      }
      const block = currentBlock(current)
      const position =
        (insertionAt === undefined ? range : undefined) ??
        (block.node.type.name === 'paragraph' && !block.node.content.size
          ? { from: block.from, to: block.from + block.node.nodeSize }
          : (insertionAt ?? block.from + block.node.nodeSize))
      current.commands.insertContentAt(position, {
        type: 'journalVoice',
        attrs: { noteId: null },
      })
      return
    }
    if (id === 'image') {
      if (!onUpload) {
        setError(
          'Photo blocks need signed-in cloud storage. Your text and formatting still save on this device.',
        )
        return
      }
      const block = currentBlock(current)
      const after = block.from + block.node.nodeSize
      pendingPhoto.current =
        insertionAt === undefined
          ? (range ?? { from: after, to: after })
          : block.node.type.name === 'paragraph' && !block.node.content.size
            ? { from: block.from, to: after }
            : { from: insertionAt, to: insertionAt }
      fileInput.current?.click()
      return
    }
    if (insertionAt !== undefined && id !== 'divider') {
      current.view.focus()
      const activeBlock = currentBlock(current)
      if (
        ['paragraph', 'heading', 'codeBlock'].includes(
          activeBlock.node.type.name,
        )
      ) {
        const { state } = current
        const selection = state.selection
        const originalOffset = (position: number) =>
          Math.max(
            0,
            Math.min(
              activeBlock.node.content.size,
              position - activeBlock.from - 1,
            ),
          )
        const anchorOffset = originalOffset(selection.anchor)
        const headOffset = originalOffset(selection.head)
        if (id === 'bullet' || id === 'numbered' || id === 'todo') {
          const schema = state.schema
          const paragraph = schema.nodes.paragraph.create(
            null,
            activeBlock.node.content,
          )
          const item =
            id === 'todo'
              ? schema.nodes.taskItem.create({ checked: false }, paragraph)
              : schema.nodes.listItem.create(null, paragraph)
          const list =
            id === 'bullet'
              ? schema.nodes.bulletList.create(null, item)
              : id === 'numbered'
                ? schema.nodes.orderedList.create(null, item)
                : schema.nodes.taskList.create(null, item)
          const tr = state.tr.replaceWith(
            activeBlock.from,
            activeBlock.from + activeBlock.node.nodeSize,
            list,
          )
          const position = (offset: number) =>
            Math.max(
              activeBlock.from + 3,
              Math.min(
                activeBlock.from + list.nodeSize - 3,
                activeBlock.from + 3 + offset,
              ),
            )
          current.view.dispatch(
            tr.setSelection(
              TextSelection.create(
                tr.doc,
                position(anchorOffset),
                position(headOffset),
              ),
            ),
          )
          return
        }
        applyBlock(current, id)
        return
      }
    }
    if (insertionAt === undefined) {
      applyBlock(current, id, range ?? undefined)
      return
    }
    const block = currentBlock(current)
    const emptyParagraph =
      block.node.type.name === 'paragraph' && !block.node.content.size
    const from = emptyParagraph ? block.from : insertionAt
    const to = emptyParagraph ? block.from + block.node.nodeSize : insertionAt
    const paragraph = { type: 'paragraph' }
    const content: Record<string, unknown> =
      id === 'text'
        ? paragraph
        : id === 'h1' || id === 'h2' || id === 'h3'
          ? { type: 'heading', attrs: { level: Number(id[1]) } }
          : id === 'bullet'
            ? {
                type: 'bulletList',
                content: [{ type: 'listItem', content: [paragraph] }],
              }
            : id === 'numbered'
              ? {
                  type: 'orderedList',
                  content: [{ type: 'listItem', content: [paragraph] }],
                }
              : id === 'todo'
                ? {
                    type: 'taskList',
                    content: [
                      {
                        type: 'taskItem',
                        attrs: { checked: false },
                        content: [paragraph],
                      },
                    ],
                  }
                : id === 'quote'
                  ? { type: 'blockquote', content: [paragraph] }
                  : id === 'divider'
                    ? { type: 'horizontalRule' }
                    : { type: 'codeBlock' }
    current.commands.insertContentAt({ from, to }, content)
    if (id === 'bullet' || id === 'numbered')
      current.commands.setTextSelection(from + 3)
    current.commands.focus()
  }
  const [importText, setImportText] = useState<string | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const persistedContent = useRef<PersistedContent | null>(null)
  const editorRef = useRef<import('@tiptap/core').Editor | null>(null)
  const extensions = useMemo(() => writingExtensions(), [])
  const editor = useEditor({
    extensions,
    content: value.content,
    editable: !disabled,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-label': 'Journal body',
        'aria-multiline': 'true',
        spellcheck: 'true',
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
        if (
          event.ctrlKey &&
          !event.altKey &&
          !event.shiftKey &&
          (event.key === 'ArrowUp' || event.key === 'ArrowDown')
        ) {
          if (editorRef.current) {
            editBlock(
              editorRef.current,
              event.key === 'ArrowUp' ? 'up' : 'down',
            )
          }
          event.preventDefault()
          return true
        }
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
        if (
          event.ctrlKey &&
          !event.altKey &&
          !event.shiftKey &&
          (event.key.toLowerCase() === 'c' || event.key.toLowerCase() === 'k')
        ) {
          const current = editorRef.current
          const isCut = event.key.toLowerCase() === 'k'
          if (!current || (!isCut && !current.state.selection.empty))
            return false
          const active = currentBlock(current)
          const text = active.node.textBetween(
            0,
            active.node.content.size,
            '\n',
          )
          if (!text || !navigator.clipboard?.writeText) return false
          event.preventDefault()
          const write = navigator.clipboard.writeText
          void write
            .call(navigator.clipboard, text)
            .then(() => {
              if (!isCut || current.isDestroyed) return
              const stillActive = currentBlock(current)
              if (
                stillActive.index === active.index &&
                stillActive.node.eq(active.node)
              )
                editBlock(current, 'delete')
            })
            .catch(() =>
              setError(
                'Clipboard access is unavailable. Allow clipboard access and try again.',
              ),
            )
          return true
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
        if (matchesPersistedContent(current, value.content, persistedContent)) return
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
    return () => {
      editorRef.current = null
    }
  }, [editor])
  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    const surface = editor.view.dom
    const activeChoice = slash ? filtered(slash.query)[slash.index] : undefined
    if (slash) {
      surface.setAttribute('aria-autocomplete', 'list')
      surface.setAttribute('aria-controls', 'writing-block-commands')
      if (activeChoice)
        surface.setAttribute(
          'aria-activedescendant',
          `block-command-${slash.index}`,
        )
      else surface.removeAttribute('aria-activedescendant')
    } else {
      surface.removeAttribute('aria-autocomplete')
      surface.removeAttribute('aria-controls')
      surface.removeAttribute('aria-activedescendant')
    }
  }, [editor, slash])
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.setEditable(!disabled, false)
  }, [editor, disabled])
  // Only a confirmed reload changes value independently; never reset typing or history.
  useEffect(() => {
    if (
      editor &&
      !editor.isDestroyed &&
      !matchesPersistedContent(editor, value.content, persistedContent)
    )
      editor.commands.setContent(value.content, { emitUpdate: false })
  }, [editor, value.content])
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
        ...menuPosition(
          current.view.coordsAtPos(current.state.selection.to),
          276,
        ),
      })
    }
    const scroll = (event: Event) => {
      if (!(
        event.target instanceof Element && event.target.closest('.block-picker')
      ))
        reposition()
    }
    window.addEventListener('resize', reposition)
    window.visualViewport?.addEventListener('resize', reposition)
    window.visualViewport?.addEventListener('scroll', reposition)
    document.addEventListener('scroll', scroll, true)
    document.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('resize', reposition)
      window.visualViewport?.removeEventListener('resize', reposition)
      window.visualViewport?.removeEventListener('scroll', reposition)
      document.removeEventListener('scroll', scroll, true)
      document.removeEventListener('pointerdown', outside)
    }
  }, [])
  if (!editor)
    return (
      <WorkspaceLoading view="write">
        Preparing your writing space…
      </WorkspaceLoading>
    )
  async function addPhoto(file: File) {
    if (!editor || editor.isDestroyed || !onUpload || uploading) return
    let range = pendingPhoto.current ?? {
      from: editor.state.selection.to,
      to: editor.state.selection.to,
    }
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
  if (voice?.notes.length) collectVoiceIds(value.content)
  const attachVoice = (note: VoiceNote, position?: number) => {
    if (!voice?.onAttach) throw Error('This recording could not be attached.')
    let document: WritingDocument | undefined
    if (!editor.isDestroyed && position !== undefined) {
      const { state, view } = editor
      const node = state.doc.nodeAt(position)
      if (node?.type.name === 'journalVoice' && node.attrs.noteId === null) {
        const transaction = state.tr.setNodeMarkup(position, undefined, {
          noteId: note.id,
        })
        document = validateDocument({
          ...value,
          content: transaction.doc.toJSON(),
        })
        view.dispatch(transaction.setMeta('preventUpdate', true))
      }
    }
    voice.onAttach(note, document)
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
          !(event.target as Element).closest(
            '[draggable="true"], .journal-voice-block, .inline-voice-compose, .legacy-voice-blocks',
          )
        )
          event.preventDefault()
      }}
    >
      <BubbleMenu
        editor={editor}
        shouldShow={({ state }) =>
          !disabled &&
          !(state.selection instanceof NodeSelection) &&
          !state.selection.empty
        }
        options={{
          placement: 'top',
          offset: 8,
          // The fixed navigation rail is outside the usable writing area.
          shift: ({ elements }) => ({
            boundary: elements.floating.closest('.studio-main') ?? 'clippingAncestors',
            padding: 8,
          }),
        }}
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
        onInsert={(id) => {
          const block = currentBlock(editor)
          const after = block.from + block.node.nodeSize
          const insertionAt =
            block.node.type.name === 'paragraph' && !block.node.content.size
              ? block.from
              : after
          choose(editor, id, insertionAt)
        }}
      />
      {slash && (
        <SlashMenu
          state={slash}
          items={filtered(slash.query)}
          onChoose={(id) => choose(editor, id)}
          onKey={(event) => {
            if (event.key !== 'Escape') return
            event.preventDefault()
            setSlash(null)
            editor.commands.focus()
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
      <WritingVoiceContext.Provider value={voice && { ...voice, attachVoice }}>
        <EditorContent editor={editor} />
      </WritingVoiceContext.Provider>
      {!!voice?.notes.some((note) => !placedVoiceIds.has(note.id)) && (
        <section
          className="legacy-voice-blocks"
          aria-label="Unplaced recordings"
        >
          {voice.notes
            .filter((note) => !placedVoiceIds.has(note.id))
            .map((note) => (
              <VoiceBlockCard
                key={note.id}
                note={note}
                voice={voice}
                editable={!disabled && !!voice.onRemove}
                onPlace={
                  !disabled && voice.onRemove
                    ? () => {
                        const block = currentBlock(editor)
                        editor.commands.insertContentAt(
                          block.from + block.node.nodeSize,
                          {
                            type: 'journalVoice',
                            attrs: { noteId: note.id },
                          },
                        )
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
      {error && <p role="alert">{error}</p>}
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
  const safe = useMemo(() => {
    try {
      return validateDocument(props.value)
    } catch {
      /* Preserve unsupported data; do not mount an editor that rewrites it. */
      return null
    }
  }, [props.value])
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
