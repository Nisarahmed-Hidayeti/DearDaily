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
import {
  commentsRolloutEnabled,
  loadOwnerCommentSettings,
  saveStoryCommentSettings,
} from '../community/commentsApi'
import { loadEntry, saveEntry, publishStory, readStories } from './journalApi'
import { documentFromText } from '../rich-editor/document'
vi.mock('../community/commentsApi', () => ({
  commentsFeatureEnabled: true,
  commentsRolloutEnabled: vi.fn(),
  loadOwnerCommentSettings: vi.fn(),
  saveStoryCommentSettings: vi.fn(),
}))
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
  vi.mocked(commentsRolloutEnabled).mockResolvedValue(true)
  vi.mocked(loadOwnerCommentSettings).mockResolvedValue({
    is_owner: true,
    mode: 'off',
    notifications_enabled: false,
  })
  vi.mocked(saveStoryCommentSettings).mockImplementation(
    async (_client, _storyId, mode, notifications_enabled) => ({
      is_owner: true,
      mode,
      notifications_enabled,
    }),
  )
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
async function showSharing() {
  show()
  await screen.findByRole(
    'button',
    { name: 'Details & share' },
    { timeout: 10000 },
  )
  await waitFor(() =>
    expect(screen.getByLabelText('Entry title')).not.toBeDisabled(),
  )
  await userEvent.click(screen.getByRole('button', { name: 'Details & share' }))
  await screen.findByRole('button', { name: 'Close details' })
  await userEvent.click(
    await screen.findByRole('button', { name: 'Share & publish' }),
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
  await showSharing()
  const files = await screen.findByText(
    'Import / export',
    {},
    { timeout: 10000 },
  )
  const share = screen.getByRole('button', { name: 'Details & share' })
  expect(screen.queryByRole('button', { name: '+ Add audio' })).toBeNull()
  expect(screen.queryByRole('region', { name: 'Voice notes' })).toBeNull()
  expect(
    files.compareDocumentPosition(share) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy()
  expect(screen.queryByText(/^\d+ words?$/)).not.toBeInTheDocument()
})
it('opens private entry details before sharing controls', async () => {
  show()
  await screen.findByRole('button', { name: 'Details & share' })
  await waitFor(() =>
    expect(screen.getByLabelText('Entry title')).not.toBeDisabled(),
  )
  await userEvent.click(screen.getByRole('button', { name: 'Details & share' }))
  await userEvent.click(
    await screen.findByRole('button', { name: 'Page details' }),
  )
  expect(screen.getByRole('button', { name: 'Page details' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(screen.queryByRole('button', { name: 'Publish story' })).toBeNull()
})
it('opens the existing publish consent flow from a quick action without publishing automatically', async () => {
  showQuickPublish()
  const confirmation = await screen.findByRole('dialog', {
    name: 'Ready to publish?',
  })
  expect(confirmation).not.toHaveTextContent('Publish this snapshot with only')
  expect(
    await within(confirmation).findByLabelText('Who can comment'),
  ).toHaveValue('both')
  expect(
    within(confirmation).queryByLabelText(/Send me in-app notifications/),
  ).not.toBeInTheDocument()
  expect(publishStory).not.toHaveBeenCalled()
  expect(
    within(confirmation).queryByRole('button', {
      name: 'Review sharing choices',
    }),
  ).not.toBeInTheDocument()
  await userEvent.click(
    within(confirmation).getByRole('button', { name: 'Cancel' }),
  )
  expect(await screen.findByText('Returned to My Journal')).toBeVisible()
  expect(saveStoryCommentSettings).not.toHaveBeenCalled()
  expect(publishStory).not.toHaveBeenCalled()
})
it('keeps existing public choices separate from private entry tags and mood', async () => {
  await showSharing()
  await waitFor(() =>
    expect(screen.getByLabelText('Entry title')).not.toHaveValue(''),
  )
  const editor = await screen.findByRole(
    'textbox',
    { name: 'Journal body' },
    { timeout: 4000 },
  )
  expect(screen.queryByLabelText('Public category')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Public tags')).not.toBeInTheDocument()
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
        public_category: 'Travel',
        public_tags: ['public', 'beta'],
        share_mood: false,
        share_voice_notes: false,
      },
    ),
  )
  await waitFor(() =>
    expect(saveStoryCommentSettings).toHaveBeenCalledWith(
      auth.client,
      fixture.id,
      'both',
      true,
      false,
    ),
  )
  expect(publishStory).toHaveBeenCalledBefore(
    vi.mocked(saveStoryCommentSettings),
  )
  expect(screen.getByRole('textbox', { name: 'Journal body' })).toBe(editor)
}, 15000)

it('keeps private entry tags and mood out of a new public story by default', async () => {
  vi.mocked(loadEntry).mockResolvedValue({
    ...fixture,
    writing_document: documentFromText(fixture.body),
  })
  await showSharing()
  await waitFor(() =>
    expect(screen.getByLabelText('Entry title')).not.toHaveValue(''),
  )
  expect(screen.queryByLabelText('Public category')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Public tags')).not.toBeInTheDocument()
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
        public_category: 'Uncategorized',
        public_tags: [],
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
      expect(screen.getByLabelText('Entry title')).not.toBeDisabled(),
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
  await showSharing()
  await waitFor(() =>
    expect(screen.getByLabelText('Entry title')).not.toHaveValue(''),
  )
  await waitFor(() => expect(saveEntry).toHaveBeenCalled(), { timeout: 4000 })
  expect(screen.queryByLabelText('Public category')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Public tags')).not.toBeInTheDocument()
  await userEvent.click(
    screen.getByRole('button', { name: 'Update public story' }),
  )
  await screen.findByRole('dialog', { name: 'Ready to publish?' })
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Close details' })).toBeNull(),
  )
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
  fireEvent.click(screen.getByRole('button', { name: 'Emoji' }))
  await userEvent.click(screen.getByRole('button', { name: 'Use 🐱' }))
  expect(editor).toHaveTextContent(fixture.body)
  expect(screen.getByRole('textbox', { name: 'Journal body' })).toBe(editor)
})

it('keeps the writing page free of focus controls while preserving old preferences', async () => {
  localStorage.setItem('deardaily.writing-focus', 'true')
  await showSharing()
  await waitFor(() =>
    expect(screen.getByLabelText('Entry title')).not.toHaveValue(''),
  )
  expect(document.querySelector('.editor-page')).not.toHaveClass('writer-focus')
  expect(localStorage.getItem('deardaily.writing-focus')).toBe('true')
  expect(screen.queryByRole('button', { name: 'Enter focus mode' })).toBeNull()
})

it('keeps private editing available when publication lookup fails', async () => {
  vi.mocked(readStories).mockRejectedValueOnce(new Error('Unavailable'))
  await showSharing()
  const body = await screen.findByRole(
    'textbox',
    { name: 'Journal body' },
    { timeout: 4000 },
  )
  await waitFor(() => expect(body).toHaveTextContent(fixture.body))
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

async function openSharing(published = false) {
  if (published)
    vi.mocked(readStories).mockResolvedValue([
      {
        id: fixture.id,
        title: fixture.title,
        body: fixture.body,
        published_at: 'now',
      },
    ])
  await showSharing()
  await screen.findByDisplayValue(fixture.title)
}
async function finishPublishing(update = false) {
  const publish = screen.getByRole('button', {
    name: update ? 'Update public story' : 'Publish story',
  })
  await waitFor(() => expect(publish).toBeEnabled())
  await userEvent.click(publish)
  const confirm = await screen.findByRole('button', { name: 'Publish now' })
  await waitFor(() => expect(confirm).toBeEnabled())
  await userEvent.click(confirm)
  await waitFor(() => expect(publishStory).toHaveBeenCalledOnce())
}
it('keeps a new story closed when Off is selected in the publish confirmation', async () => {
  await openSharing()
  expect(screen.queryByLabelText('Who can comment')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Publish story' }))
  const picker = await screen.findByLabelText('Who can comment')
  expect(picker).toHaveValue('both')
  await userEvent.selectOptions(picker, 'off')
  expect(await screen.findByLabelText('Who can comment')).toHaveValue('off')
  const confirm = screen.getByRole('button', { name: 'Publish now' })
  await waitFor(() => expect(confirm).toBeEnabled())
  await userEvent.click(confirm)
  await waitFor(() => expect(publishStory).toHaveBeenCalledOnce())
  expect(saveStoryCommentSettings).not.toHaveBeenCalled()
})
it('requires confirmation to reopen a closed story before publishing the update', async () => {
  await openSharing(true)
  expect(screen.queryByLabelText('Who can comment')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Update public story' }))
  const picker = await screen.findByLabelText('Who can comment')
  expect(picker).toHaveValue('off')
  await userEvent.selectOptions(picker, 'named')
  const consent = screen.getByLabelText(
    /previous comments may become visible/,
  )
  await userEvent.click(consent)
  const confirm = screen.getByRole('button', { name: 'Publish now' })
  await waitFor(() => expect(confirm).toBeEnabled())
  await userEvent.click(confirm)
  await waitFor(() =>
    expect(saveStoryCommentSettings).toHaveBeenCalledWith(
      auth.client,
      fixture.id,
      'named',
      true,
      true,
    ),
  )
  expect(publishStory).toHaveBeenCalledOnce()
})
it.each(['off', 'paused', 'named', 'both'] as const)(
  'keeps an existing %s preference on update',
  async (mode) => {
    vi.mocked(loadOwnerCommentSettings).mockResolvedValue({
      is_owner: true,
      mode,
      notifications_enabled: true,
    })
    await openSharing(true)
    expect(screen.queryByLabelText('Who can comment')).toBeNull()
    const update = screen.getByRole('button', { name: 'Update public story' })
    await waitFor(() => expect(update).toBeEnabled())
    await userEvent.click(update)
    expect(await screen.findByLabelText('Who can comment')).toHaveValue(mode)
    expect(
      screen.queryByLabelText(/Send me in-app notifications/),
    ).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Publish now' }))
    await waitFor(() => expect(publishStory).toHaveBeenCalledOnce())
    expect(saveStoryCommentSettings).not.toHaveBeenCalled()
  },
)
it('never opens a discussion when the publication itself fails', async () => {
  vi.mocked(publishStory).mockRejectedValueOnce(new Error('no connection'))
  await openSharing()
  await finishPublishing()
  expect(saveStoryCommentSettings).not.toHaveBeenCalled()
})
it('keeps comments closed when rollout is unavailable', async () => {
  vi.mocked(commentsRolloutEnabled).mockResolvedValue(false)
  await openSharing()
  expect(screen.queryByLabelText('Who can comment')).toBeNull()
  await finishPublishing()
  expect(saveStoryCommentSettings).not.toHaveBeenCalled()
})
it('never falls back to both when existing settings cannot be loaded', async () => {
  vi.mocked(loadOwnerCommentSettings).mockResolvedValue({ is_owner: false })
  await openSharing(true)
  expect(screen.queryByLabelText('Who can comment')).toBeNull()
  await finishPublishing(true)
  expect(saveStoryCommentSettings).not.toHaveBeenCalled()
})
it('shows a warning if publishing succeeds but the choice cannot be verified', async () => {
  vi.mocked(saveStoryCommentSettings).mockRejectedValueOnce(
    new Error('connection lost'),
  )
  await openSharing()
  await finishPublishing()
  expect(
    await screen.findByText(
      /Story published. Could not confirm comment settings/,
    ),
  ).toBeVisible()
  expect(saveStoryCommentSettings).toHaveBeenCalledOnce()
})

it('keeps comment controls out of the sharing details panel', async () => {
  vi.mocked(loadOwnerCommentSettings).mockResolvedValue({
    is_owner: true,
    mode: 'both',
    notifications_enabled: false,
  })
  await openSharing(true)
  expect(screen.queryByLabelText('Who can comment')).toBeNull()
  expect(
    screen.queryByRole('button', { name: 'Save comment settings only' }),
  ).toBeNull()
  expect(saveStoryCommentSettings).not.toHaveBeenCalled()
})

it('reconciles a lost response against the new story without resending the preference', async () => {
  vi.mocked(saveStoryCommentSettings).mockRejectedValueOnce(
    new Error('lost response'),
  )
  vi.mocked(loadOwnerCommentSettings).mockResolvedValue({
    is_owner: true,
    mode: 'named',
    notifications_enabled: true,
  })
  showQuickPublish()
  await userEvent.selectOptions(
    await screen.findByLabelText('Who can comment'),
    'named',
  )
  await userEvent.click(screen.getByRole('button', { name: 'Publish now' }))
  expect(await screen.findByText('Returned to My Journal')).toBeVisible()
  expect(saveStoryCommentSettings).toHaveBeenCalledWith(
    auth.client,
    fixture.id,
    'named',
    true,
    false,
  )
  expect(saveStoryCommentSettings).toHaveBeenCalledOnce()
  expect(loadOwnerCommentSettings).toHaveBeenCalledOnce()
})
