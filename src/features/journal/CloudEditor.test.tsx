import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CloudEditor from './CloudEditor'
import { newDraft, publishStory, saveEntry, unpublishStory } from './journalApi'
import { getDeviceDraft, saveDeviceDraft } from './localDrafts'
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ client: {}, session: { user: { id: 'writer-a' } } }),
}))
vi.mock('./journalApi', async (original) => ({
  ...(await original<typeof import('./journalApi')>()),
  saveEntry: vi.fn(),
  publishStory: vi.fn(),
  unpublishStory: vi.fn(),
  readStories: vi.fn().mockResolvedValue([]),
}))
beforeEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
  localStorage.clear()
  vi.mocked(saveEntry).mockImplementation(async (_client, user, id, draft) => ({
    ...draft,
    id,
    user_id: user,
    version: 1,
    created_at: '2026-10-28T12:00:00Z',
    updated_at: '2026-10-28T12:00:00Z',
  }))
  vi.mocked(publishStory).mockResolvedValue({
    id: 'test',
    title: 'My first page',
    body: 'Private words',
    published_at: '2026-10-28T12:00:00Z',
  })
  vi.mocked(unpublishStory).mockResolvedValue(undefined)
})
function editor(initialEntry = '/app/write') {
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/app/write" element={<CloudEditor />} />
      </Routes>
    </MemoryRouter>,
  )
}
describe('real editor presentation', () => {
  it('keeps sharing closed on Ctrl+S while writing saves automatically', async () => {
    editor()
    await userEvent.type(screen.getByLabelText('Entry title'), 'Shortcut page')
    await userEvent.type(screen.getByLabelText('Journal body'), 'Latest words')
    await userEvent.keyboard('{Control>}s{/Control}')
    expect(
      screen.getByRole('button', { name: 'Details & share' }),
    ).toHaveAttribute('aria-expanded', 'false')
    await waitFor(
      () =>
        expect(saveEntry).toHaveBeenCalledWith(
          {},
          'writer-a',
          expect.any(String),
          expect.objectContaining({ body: 'Latest words', status: 'saved' }),
          null,
        ),
      { timeout: 4000 },
    )
  })
  it('saves privately and requires confirmation for publishing and unpublishing', async () => {
    editor()
    await userEvent.click(
      screen.getByRole('button', { name: 'Details & share' }),
    )
    expect(screen.getByRole('button', { name: 'Publish story' })).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Entry title'), 'My first page')
    await userEvent.type(screen.getByLabelText('Journal body'), 'Private words')
    await waitFor(
      () =>
        expect(saveEntry).toHaveBeenCalledWith(
          expect.anything(),
          'writer-a',
          expect.any(String),
          expect.objectContaining({ body: 'Private words' }),
          null,
        ),
      { timeout: 4000 },
    )
    expect(publishStory).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Publish story' }))
    expect(publishStory).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'Publish this snapshot with only',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Publish now' }))
    await userEvent.click(
      screen.getByRole('button', { name: 'Details & share' }),
    )
    await screen.findByRole('button', { name: 'Unpublish story' })
    expect(publishStory).toHaveBeenCalledWith(
      {},
      'writer-a',
      expect.objectContaining({
        title: 'My first page',
        body: 'Private words',
      }),
      false,
    )
    await userEvent.type(
      screen.getByLabelText('Journal body'),
      ' NEW PRIVATE DRAFT',
    )
    expect(publishStory).toHaveBeenCalledTimes(1)
    await userEvent.click(
      screen.getByRole('button', { name: 'Unpublish story' }),
    )
    expect(unpublishStory).not.toHaveBeenCalled()
    await userEvent.click(
      screen.getByRole('button', { name: 'Confirm unpublish' }),
    )
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Unpublish story' }),
      ).not.toBeInTheDocument(),
    )
    expect(unpublishStory).toHaveBeenCalledOnce()
  })
  it('renders markup as text, never as executable journal HTML', async () => {
    editor()
    await userEvent.type(
      screen.getByLabelText('Journal body'),
      '<script>bad()</script>',
    )
    expect(screen.getByLabelText('Journal body')).toHaveValue(
      '<script>bad()</script>',
    )
    expect(document.querySelector('.editor-canvas script')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Preview' })).toBeNull()
  })

  it('keeps and identifies the guest copy when transfer cleanup cannot write', async () => {
    const id = '33000000-0000-4000-8000-000000000001'
    expect(
      await saveDeviceDraft(
        {
          ...newDraft(),
          title: 'Synthetic transfer',
          body: 'Synthetic transfer writing',
        },
        id,
      ),
    ).toBe(true)
    const original = localStorage.getItem('deardaily.device-drafts.v1')
    const setItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === 'deardaily.device-drafts.v1')
        throw new DOMException('Synthetic local write failure', 'SecurityError')
      return setItem.call(this, key, value)
    })

    editor(`/app/write?deviceDraft=${id}`)
    await waitFor(() => {
      expect(saveEntry).toHaveBeenCalledWith(
        {},
        'writer-a',
        id,
        expect.objectContaining({ body: 'Synthetic transfer writing' }),
        null,
      )
    }, { timeout: 4000 })
    expect(
      await screen.findByText(/The cloud copy is saved\./),
    ).toBeInTheDocument()
    expect(localStorage.getItem('deardaily.device-drafts.v1')).toBe(original)
  })

  it('retains a guest draft revised in another tab during cloud transfer', async () => {
    const id = '33000000-0000-4000-8000-000000000002'
    const originalDraft = {
      ...newDraft(),
      title: 'Transfer snapshot',
      body: 'Original writing',
    }
    expect(await saveDeviceDraft(originalDraft, id)).toBe(true)
    vi.mocked(saveEntry).mockImplementation(
      async (_client, user, entryId, draft) => {
        await saveDeviceDraft(
          { ...draft, body: 'Newer writing from another tab' },
          entryId,
        )
        return {
          ...draft,
          id: entryId,
          user_id: user,
          version: 1,
          created_at: '2026-10-28T12:00:00Z',
          updated_at: '2026-10-28T12:00:00Z',
        }
      },
    )

    editor(`/app/write?deviceDraft=${id}`)
    await waitFor(
      () =>
        expect(saveEntry).toHaveBeenCalledWith(
          {},
          'writer-a',
          id,
          expect.objectContaining({ body: 'Original writing' }),
          null,
        ),
      { timeout: 4000 },
    )
    expect(
      await screen.findByText(/guest copy remains in this browser/),
    ).toBeInTheDocument()
    expect(getDeviceDraft(id)?.body).toBe('Newer writing from another tab')
  })
})
