import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import DemoEditor from '../journal/DemoEditor'
import { newDraft } from '../journal/journalApi'
import { saveDeviceDraft } from '../journal/localDrafts'
import {
  EntryQuickActions,
  EntryQuickActionsProvider,
} from './EntryQuickActions'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    client: { rpc },
    session: { user: { id: 'fixture' } },
  }),
}))

function renderActions(
  props: Partial<ComponentProps<typeof EntryQuickActions>> = {},
) {
  return render(
    <MemoryRouter initialEntries={['/app/journal']}>
      <EntryQuickActionsProvider>
        <Routes>
          <Route
            path="/app/journal"
            element={
              <EntryQuickActions
                id="22000000-0000-4000-8000-000000000001"
                draft={{ title: 'A private page', entry_date: '2026-12-13' }}
                storage="cloud"
                pinned={false}
                published={false}
                {...props}
              />
            }
          />
          <Route path="/app/write/:id" element={<DemoEditor />} />
        </Routes>
      </EntryQuickActionsProvider>
    </MemoryRouter>,
  )
}

it('offers cloud actions according to publication state', async () => {
  const user = userEvent.setup()
  renderActions()
  await user.click(screen.getByRole('button', { name: /More actions/ }))
  expect(screen.getByRole('menuitem', { name: 'Publish story' })).toBeVisible()
  expect(screen.queryByRole('menuitem', { name: 'Unpublish' })).toBeNull()
  expect(
    screen.queryByRole('menuitem', { name: 'View public story' }),
  ).toBeNull()
  expect(screen.getByRole('menuitem', { name: 'Export entry' })).toBeVisible()
  expect(screen.getByRole('menuitem', { name: 'Delete entry' })).toBeVisible()
})

it('opens the selected local entry from its journal menu', async () => {
  const id = '22000000-0000-4000-8000-000000000001'
  expect(
    await saveDeviceDraft(
      { ...newDraft(), title: 'The saved local page', body: 'Original words' },
      id,
    ),
  ).toBe(true)
  const user = userEvent.setup()
  renderActions({ id, storage: 'device', published: null })
  await user.click(screen.getByRole('button', { name: /More actions/ }))
  expect(screen.queryByRole('menuitem', { name: 'Publish story' })).toBeNull()
  expect(screen.queryByRole('menuitem', { name: 'Unpublish' })).toBeNull()
  await user.click(screen.getByRole('menuitem', { name: 'Edit entry' }))
  expect(await screen.findByLabelText('Entry title')).toHaveValue(
    'The saved local page',
  )
  expect(await screen.findByLabelText('Journal body')).toHaveValue(
    'Original words',
  )
})

it('offers view and unpublish actions for an existing public story', async () => {
  const user = userEvent.setup()
  renderActions({ published: true })
  await user.click(screen.getByRole('button', { name: /More actions/ }))
  expect(screen.queryByRole('menuitem', { name: 'Publish story' })).toBeNull()
  expect(screen.getByRole('menuitem', { name: 'Unpublish' })).toHaveAttribute(
    'href',
    '/app/write/22000000-0000-4000-8000-000000000001?quickAction=unpublish',
  )
  expect(
    screen.getByRole('menuitem', { name: 'View public story' }),
  ).toHaveAttribute(
    'href',
    '/explore/published/22000000-0000-4000-8000-000000000001',
  )
})

it('returns focus from the popup to its trigger on Escape', async () => {
  const user = userEvent.setup()
  renderActions()
  const trigger = screen.getByRole('button', { name: /More actions/ })
  await user.click(trigger)
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
  expect(screen.queryByRole('menu')).toBeNull()
  await vi.waitFor(() => expect(trigger).toHaveFocus())
})
