import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterAll, beforeEach, expect, it, vi } from 'vitest'
import { RichWriter } from './RichWriter'
import { documentFromText, type WritingDocument } from './document'
import type { VoiceNote } from '../audio/audio'

const note: VoiceNote = {
  id: '81000000-0000-4000-8000-000000000001',
  title: 'Synthetic voice recording',
  start: 0,
  end: 12,
  share: false,
}

vi.mock('../audio/VoiceNotes', () => ({
  VoicePlayer: () => <span>Listen</span>,
  VoiceNotes: ({
    onChange,
    onCancel,
  }: {
    onChange: (notes: VoiceNote[]) => void
    onCancel: () => void
  }) => (
    <div>
      <button type="button" onClick={() => onChange([note])}>
        Attach synthetic recording
      </button>
      <button type="button" onClick={onCancel}>
        Cancel recording
      </button>
    </div>
  ),
}))

const originalRangeBounds = Object.getOwnPropertyDescriptor(
  Range.prototype,
  'getBoundingClientRect',
)
const originalRangeRects = Object.getOwnPropertyDescriptor(
  Range.prototype,
  'getClientRects',
)
const rangeRect = {
  left: 30,
  right: 30,
  top: 100,
  bottom: 120,
  width: 0,
  height: 20,
  x: 30,
  y: 100,
  toJSON: () => ({}),
}
afterAll(() => {
  if (originalRangeBounds)
    Object.defineProperty(
      Range.prototype,
      'getBoundingClientRect',
      originalRangeBounds,
    )
  else Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect')
  if (originalRangeRects)
    Object.defineProperty(Range.prototype, 'getClientRects', originalRangeRects)
  else Reflect.deleteProperty(Range.prototype, 'getClientRects')
})
function enableEditorGeometry() {
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
    configurable: true,
    value: () => rangeRect,
  })
  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true,
    value: () => [rangeRect],
  })
}
beforeEach(enableEditorGeometry)

it('offers a voice block through slash commands and places it in the document', async () => {
  const save = vi.fn()
  const upload = vi.fn(async () => note.id)
  function Writing() {
    const [doc, setDoc] = useState(documentFromText('Before\nAfter'))
    const [notes, setNotes] = useState<VoiceNote[]>([])
    return (
      <RichWriter
        value={doc}
        onChange={(next) => {
          setDoc(next)
          save(next)
        }}
        voice={{
          notes,
          onUpload: upload,
          onAttach: (value, next) => {
            setNotes((previous) => [...previous, value])
            if (next) {
              setDoc(next)
              save(next)
            }
          },
        }}
      />
    )
  }
  render(<Writing />)
  expect(screen.queryByRole('button', { name: 'Add a block' })).toBeNull()
  const editor = await screen.findByRole('textbox', { name: 'Journal body' })
  editor.focus()
  await userEvent.keyboard('/')
  await userEvent.click(
    await screen.findByRole('option', { name: /Voice note Record or upload/ }),
  )
  const composer = screen.getByRole('button', {
    name: 'Attach synthetic recording',
  })
  expect(composer.closest('.tiptap .journal-voice-block')).toBeInTheDocument()
  await userEvent.click(composer)
  await waitFor(() => {
    expect(save).toHaveBeenCalled()
    const saved = save.mock.calls.at(-1)?.[0] as WritingDocument
    const blocks = saved.content.content ?? []
    expect(
      blocks
        .slice(0, 3)
        .map((node) =>
          node.type === 'journalVoice'
            ? node.attrs?.noteId
            : node.content?.[0]?.text,
        ),
    ).toEqual([note.id, 'Before', 'After'])
    expect(document.querySelector('.journal-voice-block')).toHaveTextContent(
      note.title,
    )
  })
  expect(
    screen.queryByRole('region', { name: 'Unplaced recordings' }),
  ).toBeNull()
})

it('offers the same voice block picker from the mobile block gutter', async () => {
  const save = vi.fn()
  const upload = vi.fn(async () => note.id)
  function Writing() {
    const [doc, setDoc] = useState(documentFromText('Before\nAfter'))
    const [notes, setNotes] = useState<VoiceNote[]>([])
    return (
      <RichWriter
        value={doc}
        onChange={(next) => {
          setDoc(next)
          save(next)
        }}
        voice={{
          notes,
          onUpload: upload,
          onAttach: (value, next) => {
            setNotes((previous) => [...previous, value])
            if (next) {
              setDoc(next)
              save(next)
            }
          },
        }}
      />
    )
  }
  render(<Writing />)
  const editor = await screen.findByRole('textbox', { name: 'Journal body' })
  await userEvent.click(screen.getByRole('button', { name: 'Insert block' }))
  expect(await screen.findByRole('group', { name: 'Insert block' })).toBeVisible()
  expect(
    screen.getByRole('option', { name: /Voice note Record or upload/ }),
  ).toBeVisible()
  await userEvent.click(
    screen.getByRole('option', { name: /Voice note Record or upload/ }),
  )
  const composer = await screen.findByRole('button', {
    name: 'Attach synthetic recording',
  })
  expect(composer.closest('.tiptap .journal-voice-block')).toBeInTheDocument()
  await userEvent.click(composer)
  await waitFor(() => {
    const saved = save.mock.calls.at(-1)?.[0] as WritingDocument
    const blocks = saved?.content.content ?? []
    expect(
      blocks.map((node) =>
        node.type === 'journalVoice'
          ? node.attrs?.noteId
          : node.content?.[0]?.text,
      ),
    ).toEqual(['Before', note.id, 'After'])
  })
  expect(editor).toHaveTextContent('Before')
  expect(editor).toHaveTextContent('After')
})

it('keeps a legacy recording accessible without a permanent add-audio footer', async () => {
  render(
    <RichWriter
      value={documentFromText('Older journal')}
      onChange={vi.fn()}
      voice={{ notes: [note] }}
    />,
  )
  expect(await screen.findByText(note.title)).toBeInTheDocument()
  expect(
    screen.getByRole('region', { name: 'Unplaced recordings' }),
  ).toBeVisible()
  expect(screen.queryByRole('button', { name: '+ Add audio' })).toBeNull()
})

it('shows a voice-note choice for guests without attempting an upload', async () => {
  render(<RichWriter value={documentFromText('')} onChange={vi.fn()} />)
  const editor = await screen.findByRole('textbox', { name: 'Journal body' })
  editor.focus()
  await userEvent.keyboard('/')
  await userEvent.click(
    await screen.findByRole('option', { name: /Voice note Record or upload/ }),
  )
  expect(screen.getByRole('alert')).toHaveTextContent('Sign in')
})

it('keeps the gutter to one plus and opens block actions from the context menu', async () => {
  render(
    <RichWriter
      value={documentFromText('First paragraph\nSecond paragraph')}
      onChange={vi.fn()}
    />,
  )
  const editor = await screen.findByRole('textbox', { name: 'Journal body' })
  expect(
    document.querySelectorAll('.block-gutter button'),
  ).toHaveLength(1)
  expect(screen.getByRole('button', { name: 'Insert block' })).toBeVisible()
  await act(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
  )
  fireEvent.contextMenu(editor)
  await userEvent.click(
    await screen.findByRole('button', { name: /Convert to/ }),
  )
  await userEvent.click(screen.getByRole('button', { name: 'Heading 1' }))
  expect(editor.querySelectorAll('h1')).toHaveLength(1)
  expect(editor.querySelector('h1')).toHaveTextContent('First paragraph')
  expect(editor.querySelectorAll('p')).toHaveLength(1)
  expect(editor).toHaveTextContent('Second paragraph')
})
