import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, it, vi } from 'vitest'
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
  VoicePlayer: ({ note }: { note: VoiceNote }) => <span>{note.title}</span>,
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

it('offers a voice block through the block menu and places it in the document', async () => {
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
  await screen.findByRole('textbox', { name: 'Journal body' })
  await userEvent.click(screen.getByRole('button', { name: 'Add a block' }))
  await userEvent.click(screen.getByRole('button', { name: 'Voice note' }))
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
    ).toEqual(['Before', note.id, 'After'])
    expect(document.querySelector('.journal-voice-block')).toHaveTextContent(
      note.title,
    )
  })
  expect(
    screen.queryByRole('region', { name: 'Unplaced recordings' }),
  ).toBeNull()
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
  await screen.findByRole('textbox', { name: 'Journal body' })
  await userEvent.click(screen.getByRole('button', { name: 'Add a block' }))
  await userEvent.click(screen.getByRole('button', { name: 'Voice note' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Sign in')
})
