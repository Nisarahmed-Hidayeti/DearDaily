import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { it, expect, vi } from 'vitest'
import CloudEditor from './CloudEditor'
import { saveEntry } from './journalApi'
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    client: {},
    session: { user: { id: 'synthetic-writer' } },
  }),
}))
vi.mock('../rich-editor/config', () => ({
  richEditorEnabled: true,
  richPublicFields: ',writing_document,page_icon,cover_preset',
}))
vi.mock('./journalApi', async (original) => ({
  ...(await original<typeof import('./journalApi')>()),
  saveEntry: vi.fn(async (_client, user, id, draft) => ({
    ...draft,
    id,
    user_id: user,
    version: 1,
    created_at: '2026-10-29T00:00:00Z',
    updated_at: '2026-10-29T00:00:00Z',
  })),
}))
// jsdom has no layout engine; these geometry shims keep real ProseMirror
// keyboard transactions operational. The editor and commands are not mocked.
Object.defineProperty(Document.prototype, 'elementFromPoint', {
  configurable: true,
  value: () => document.querySelector('.tiptap'),
})
Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
  configurable: true,
  value: () => new DOMRect(),
})
Object.defineProperty(Range.prototype, 'getClientRects', {
  configurable: true,
  value: () => Object.assign([], { item: () => null }),
})

it(
  'autosaves while keeping the editor and selection stable without manual controls',
  { timeout: 10000 },
  async () => {
    render(
      <MemoryRouter>
        <CloudEditor />
      </MemoryRouter>,
    )
    const body = await screen.findByRole(
      'textbox',
      { name: 'Journal body' },
      { timeout: 4000 },
    )
    expect(screen.queryByRole('button', { name: 'Save now' })).toBeNull()
    expect(screen.queryByText('Page options')).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Enter focus mode' }),
    ).toBeNull()
    const user = userEvent.setup()
    await user.click(body)
    await user.paste('Synthetic autosaved words')
    const before = document.getSelection()?.anchorOffset
    expect(body).toHaveFocus()
    await waitFor(
      () =>
        expect(saveEntry).toHaveBeenCalledWith(
          {},
          'synthetic-writer',
          expect.any(String),
          expect.objectContaining({ body: 'Synthetic autosaved words' }),
          null,
        ),
      { timeout: 4000 },
    )
    expect(screen.getByRole('textbox', { name: 'Journal body' })).toBe(body)
    expect(document.getSelection()?.anchorOffset).toBe(before)
  },
)

it('dismisses the slash menu without entering a hidden focus mode', async () => {
  render(
    <MemoryRouter>
      <CloudEditor />
    </MemoryRouter>,
  )
  const body = await screen.findByRole(
    'textbox',
    { name: 'Journal body' },
    { timeout: 4000 },
  )
  await userEvent.click(body)
  await userEvent.keyboard('/')
  expect(
    screen.getByRole('listbox', { name: 'Block commands' }),
  ).toBeInTheDocument()
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('listbox', { name: 'Block commands' })).toBeNull()
  expect(document.querySelector('.writer-focus')).toBeNull()
})

it('opens Details & share from the editor without replacing the writing surface', async () => {
  render(
    <MemoryRouter>
      <CloudEditor />
    </MemoryRouter>,
  )
  const body = await screen.findByRole(
    'textbox',
    { name: 'Journal body' },
    { timeout: 4000 },
  )
  const user = userEvent.setup()
  await user.click(body)
  await user.paste('Synthetic selection remains')
  const offset = document.getSelection()?.anchorOffset
  await user.keyboard('{Control>}s{/Control}')
  expect(
    screen.getByRole('button', { name: 'Details & share' }),
  ).toHaveAttribute('aria-expanded', 'true')
  expect(body).toHaveFocus()
  expect(screen.getByRole('textbox', { name: 'Journal body' })).toBe(body)
  expect(document.getSelection()?.anchorOffset).toBe(offset)
  expect(screen.queryByLabelText('Journal date')).toBeNull()
})
