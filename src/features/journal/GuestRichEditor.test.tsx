import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import DemoEditor from './DemoEditor'
import { newDraft } from './journalApi'
import { saveDeviceDraft } from './localDrafts'

vi.mock('../rich-editor/config', () => ({
  richEditorEnabled: true,
  richPublicFields: '',
}))

vi.mock('../music/youtube', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../music/youtube')>()),
  youtubeMusicEnabled: true,
}))

it('uses the document canvas and opens sharing controls on demand in guest mode', async () => {
  localStorage.clear()
  saveDeviceDraft({ ...newDraft(), body: 'Guest editor test.' }, 'guest-test')
  const user = userEvent.setup()
  const { container } = render(
    <MemoryRouter initialEntries={['/app/write/guest-test']}>
      <Routes>
        <Route path="/app/write/:id" element={<DemoEditor />} />
      </Routes>
    </MemoryRouter>,
  )

  expect(
    container.querySelector('.notion-editor .writing-paper'),
  ).toBeInTheDocument()
  expect(container.querySelector('.editor-page')).toHaveClass('writer-focus')
  await user.click(screen.getByRole('button', { name: /exit focus/i }))
  expect(container.querySelector('.editor-page')).not.toHaveClass(
    'writer-focus',
  )
  await user.click(screen.getByRole('button', { name: 'Enter focus mode' }))
  expect(container.querySelector('.editor-page')).toHaveClass('writer-focus')
  expect(
    screen.queryByRole('complementary', { name: 'Share & details' }),
  ).not.toBeInTheDocument()
  await screen.findByRole(
    'textbox',
    { name: 'Journal body' },
    { timeout: 5000 },
  )
  await user.type(screen.getByLabelText('Entry title'), 'New title')
  await user.click(screen.getByRole('button', { name: 'Add music' }))
  await user.click(screen.getByLabelText('YouTube link'))
  await user.paste('https://youtu.be/abcdefghijk')
  await user.click(screen.getByRole('button', { name: 'Attach music' }))
  expect(
    screen.getByRole('button', { name: 'Play YouTube video' }),
  ).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Preview' })).toBeNull()
  expect(
    screen.getByRole('textbox', { name: 'Journal body' }),
  ).toHaveTextContent('Guest editor test.')

  const sharing = screen.getByRole('button', { name: 'Share & details' })
  await user.click(sharing)
  const details = screen.getByRole('complementary', { name: 'Share & details' })
  await user.selectOptions(
    within(details).getByLabelText('Journal category'),
    'Travel',
  )
  await user.click(within(details).getByRole('button', { name: 'Publish' }))
  expect(
    screen.getByRole('dialog', { name: 'Sign in to publish' }),
  ).toBeVisible()
  await user.keyboard('{Escape}')
  await user.click(
    within(details).getByRole('button', { name: 'Close details' }),
  )
  expect(sharing).toHaveAttribute('aria-expanded', 'false')
  await user.click(screen.getByRole('button', { name: 'Save now' }))
  expect(
    JSON.parse(localStorage.getItem('deardaily.device-drafts.v1') ?? '[]'),
  ).toEqual([
    expect.objectContaining({
      body: 'Guest editor test.',
      category: 'Travel',
      title: 'New title',
      music: {
        provider: 'youtube',
        kind: 'video',
        id: 'abcdefghijk',
        share: false,
      },
    }),
  ])
}, 10_000)
