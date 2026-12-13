import {
  render,
  screen,
  waitFor,
  within,
  fireEvent,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import CloudEditor from './CloudEditor'
import { loadEntry, saveEntry, publishStory, readStories } from './journalApi'
import { documentFromText } from '../rich-editor/document'
const auth = vi.hoisted(() => ({ client: {} }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ client: auth.client, session: { user: { id: 'A' } } }),
}))
vi.mock('../audio/audio', async (original) => ({
  ...(await original<typeof import('../audio/audio')>()),
  voiceNotesEnabled: true,
}))
vi.mock('../rich-editor/config', () => ({
  richEditorEnabled: true,
  richPublicFields: ',writing_document,page_icon,cover_preset',
}))
vi.mock('../community/communityApi', async (original) => ({
  ...(await original<typeof import('../community/communityApi')>()),
  communityEnabled: true,
  myProfile: async () => ({ username: 'quiet_writer', visible: true }),
}))
vi.mock('./journalApi', async (original) => ({
  ...(await original<typeof import('./journalApi')>()),
  loadEntry: vi.fn(),
  saveEntry: vi.fn(),
  publishStory: vi.fn(),
  readStories: vi.fn().mockResolvedValue([]),
}))
const fixture = {
  id: 'synthetic-details',
  user_id: 'A',
  version: 1,
  title: 'Synthetic details',
  body: 'Keep this private writing',
  mood: 'Reflective' as const,
  tags: ['private-tag'],
  category: 'Personal',
  entry_date: '2026-10-29',
  status: 'saved' as const,
  created_at: 'now',
  updated_at: 'now',
  writing_document: {
    ...documentFromText('Keep this private writing'),
    publication: { category: 'Travel', tags: 'public, beta', byline: true },
  },
}
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(readStories).mockResolvedValue([])
  vi.mocked(loadEntry).mockResolvedValue(structuredClone(fixture))
  vi.mocked(saveEntry).mockImplementation(async (_c, _u, _id, draft) => ({
    ...fixture,
    ...draft,
    version: 2,
  }))
  vi.mocked(publishStory).mockResolvedValue({
    id: fixture.id,
    title: fixture.title,
    body: fixture.body,
    published_at: 'now',
  })
})
function show() {
  return render(
    <MemoryRouter initialEntries={['/app/write/synthetic-details']}>
      <Routes>
        <Route path="/app/write/:id" element={<CloudEditor />} />
      </Routes>
    </MemoryRouter>,
  )
}
function showQuickPublish() {
  return render(
    <MemoryRouter
      initialEntries={[
        {
          pathname: '/app/write/synthetic-details',
          search: '?quickAction=publish',
          state: {
            journalQuickAction: true,
            returnTo: '/app/journal',
            returnScrollY: 240,
          },
        },
      ]}
    >
      <Routes>
        <Route path="/app/write/:id" element={<CloudEditor />} />
        <Route path="/app/journal" element={<p>Returned to My Journal</p>} />
      </Routes>
    </MemoryRouter>,
  )
}
it('keeps import and sharing controls without a permanent voice footer', async () => {
  show()
  const files = await screen.findByText('Import / export', {}, { timeout: 10000 })
  const share = screen.getByRole('button', { name: 'Details & share' })
  expect(screen.queryByRole('button', { name: '+ Add audio' })).toBeNull()
  expect(screen.queryByRole('region', { name: 'Voice notes' })).toBeNull()
  expect(
    files.compareDocumentPosition(share) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy()
  expect(screen.queryByText(/^\d+ words?$/)).not.toBeInTheDocument()
})
it('opens the existing publish consent flow from a quick action without publishing automatically', async () => {
  showQuickPublish()
  const confirmation = await screen.findByRole('dialog', {
    name: 'Ready to publish?',
  })
  expect(confirmation).toHaveTextContent('Publish this snapshot with only')
  expect(publishStory).not.toHaveBeenCalled()
  expect(
    within(confirmation).getByRole('button', { name: 'Review sharing choices' }),
  ).toBeVisible()
  await userEvent.click(
    within(confirmation).getByRole('button', { name: 'Cancel' }),
  )
  expect(await screen.findByText('Returned to My Journal')).toBeVisible()
  expect(publishStory).not.toHaveBeenCalled()
})
it('reviews editable public choices once without changing private metadata or historical dates', async () => {
  show()
  await waitFor(() =>
    expect(screen.getByLabelText('Entry title')).not.toHaveValue(''),
  )
  const editor = await screen.findByRole(
    'textbox',
    { name: 'Journal body' },
    { timeout: 4000 },
  )
  await userEvent.click(screen.getByRole('button', { name: /Details & share/ }))
  expect(screen.queryByLabelText('Journal date')).toBeNull()
  expect(screen.queryByLabelText('Public category')).toBeNull()
  expect(screen.queryByLabelText('Public tags')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Publish story' }))
  const dialog = screen.getByRole('dialog', { name: 'Ready to publish?' })
  expect(publishStory).not.toHaveBeenCalled()
  expect(dialog).not.toHaveTextContent('private-tag')
  await waitFor(() =>
    expect(
      within(dialog).getByRole('button', { name: 'Publish now' }),
    ).toBeEnabled(),
  )
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Publish now' }),
  )
  await waitFor(() =>
    expect(publishStory).toHaveBeenCalledWith(
      expect.anything(),
      'A',
      expect.anything(),
      false,
      {
        public_username: 'quiet_writer',
        public_category: 'Personal',
        public_tags: ['private-tag'],
        share_mood: false,
        share_voice_notes: false,
      },
    ),
  )
  expect(screen.getByRole('textbox', { name: 'Journal body' })).toBe(editor)
}, 15000)

it('uses the journal category and tags directly in the public copy', async () => {
  vi.mocked(loadEntry).mockResolvedValue({
    ...fixture,
    writing_document: documentFromText(fixture.body),
  })
  show()
  await waitFor(() =>
    expect(screen.getByLabelText('Entry title')).not.toHaveValue(''),
  )
  await userEvent.click(screen.getByRole('button', { name: /Details & share/ }))
  expect(screen.queryByLabelText('Public category')).toBeNull()
  expect(screen.queryByLabelText('Public tags')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Publish story' }))
  const dialog = screen.getByRole('dialog', { name: 'Ready to publish?' })
  expect(publishStory).not.toHaveBeenCalled()
  await waitFor(
    () =>
      expect(
        within(dialog).getByRole('button', { name: 'Publish now' }),
      ).toBeEnabled(),
    { timeout: 4000 },
  )
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Publish now' }),
  )
  await waitFor(() =>
    expect(publishStory).toHaveBeenCalledWith(
      expect.anything(),
      'A',
      expect.anything(),
      false,
      {
        public_username: null,
        public_category: 'Personal',
        public_tags: ['private-tag'],
        share_mood: false,
        share_voice_notes: false,
      },
    ),
  )
  expect(vi.mocked(saveEntry).mock.calls.at(-1)?.[3]).toMatchObject({
    category: 'Personal',
    tags: ['private-tag'],
    entry_date: fixture.entry_date,
  })
}, 15000)
it('opens a compact mobile sheet, respects available keyboard space and returns to the same editor', async () => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  vi.stubGlobal('visualViewport', {
    height: 420,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })
  try {
    show()
    await waitFor(() =>
      expect(screen.getByLabelText('Entry title')).not.toHaveValue(''),
    )
    const editor = await screen.findByRole(
      'textbox',
      { name: 'Journal body' },
      { timeout: 4000 },
    )
    await userEvent.click(
      screen.getByRole('button', { name: /Details & share/ }),
    )
    const dialog = screen.getByRole('dialog', { name: 'Details & share' })
    expect(dialog).toHaveClass('editor-details-sheet')
    expect(dialog.style.getPropertyValue('--available-height')).toBe('420px')
    expect(
      screen.queryByRole('button', { name: 'Publish story' }),
    ).not.toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: 'Share & publish' }),
    )
    const publish = screen.getByRole('button', { name: 'Publish story' })
    expect(publish).toHaveClass('publication-action')
    expect(publish).toBeEnabled()
    fireEvent(dialog, new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Journal body' })).toBe(editor)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('retains legacy explicit public choices privately without copying private tags', async () => {
  const legacy = {
    ...fixture,
    writing_document: documentFromText(fixture.body),
  }
  vi.mocked(loadEntry).mockResolvedValue(legacy)
  const snapshot = {
    id: fixture.id,
    title: fixture.title,
    body: fixture.body,
    published_at: 'now',
    public_category: 'Travel',
    public_tags: ['previous-public'],
    public_username: null,
  }
  vi.mocked(readStories).mockResolvedValue([snapshot])
  show()
  await waitFor(() =>
    expect(screen.getByLabelText('Entry title')).not.toHaveValue(''),
  )
  await userEvent.click(screen.getByRole('button', { name: /Details & share/ }))
  await waitFor(() => expect(saveEntry).toHaveBeenCalled(), { timeout: 4000 })
  await userEvent.click(
    screen.getByRole('button', { name: 'Update public story' }),
  )
  await screen.findByRole('dialog', { name: 'Ready to publish?' })
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Close details' })).toBeNull(),
  )
  expect(screen.queryByLabelText('Public category')).toBeNull()
  expect(screen.queryByLabelText('Public tags')).toBeNull()
  expect(
    screen.queryByRole('checkbox', { name: /Attribute this story/ }),
  ).toBeNull()
})
it('preserves legacy plaintext when adding and removing a page icon', async () => {
  vi.mocked(loadEntry).mockResolvedValue({ ...fixture, writing_document: null })
  show()
  await waitFor(() =>
    expect(screen.getByLabelText('Entry title')).not.toHaveValue(''),
  )
  const editor = await screen.findByRole(
    'textbox',
    { name: 'Journal body' },
    { timeout: 4000 },
  )
  expect(editor).toHaveTextContent(fixture.body)
  await userEvent.click(
    screen.getByRole('button', { name: /Cover & page icon/ }),
  )
  await userEvent.click(screen.getByRole('button', { name: 'Use 🐱' }))
  expect(editor).toHaveTextContent(fixture.body)
  expect(screen.getByRole('textbox', { name: 'Journal body' })).toBe(editor)
})

it('keeps the writing page free of focus controls while preserving old preferences', async () => {
  localStorage.setItem('deardaily.writing-focus', 'true')
  show()
  await waitFor(() =>
    expect(screen.getByLabelText('Entry title')).not.toHaveValue(''),
  )
  await userEvent.click(screen.getByRole('button', { name: 'Details & share' }))
  expect(document.querySelector('.editor-page')).not.toHaveClass('writer-focus')
  expect(localStorage.getItem('deardaily.writing-focus')).toBe('true')
  expect(screen.queryByRole('button', { name: 'Enter focus mode' })).toBeNull()
})

it('keeps private editing available when publication lookup fails', async () => {
  vi.mocked(readStories).mockRejectedValueOnce(new Error('Unavailable'))
  show()
  const body = await screen.findByRole(
    'textbox',
    { name: 'Journal body' },
    { timeout: 4000 },
  )
  await waitFor(() => expect(body).toHaveTextContent(fixture.body))
  await userEvent.click(screen.getByRole('button', { name: 'Details & share' }))
  expect(screen.getByRole('button', { name: 'Publish story' })).toBeDisabled()
  expect(publishStory).not.toHaveBeenCalled()
  await userEvent.type(screen.getByLabelText('Entry title'), ' updated')
  await waitFor(
    () =>
      expect(saveEntry).toHaveBeenCalledWith(
        expect.anything(),
        'A',
        fixture.id,
        expect.objectContaining({ title: 'Synthetic details updated' }),
        fixture.version,
      ),
    { timeout: 3500 },
  )
  await userEvent.click(
    screen.getByRole('button', { name: 'Retry visibility check' }),
  )
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Publish story' })).toBeEnabled(),
  )
  expect(loadEntry).toHaveBeenCalledOnce()
  expect(publishStory).not.toHaveBeenCalled()
}, 12000)
