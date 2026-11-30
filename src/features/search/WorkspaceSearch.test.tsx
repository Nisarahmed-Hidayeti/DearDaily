import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { SearchButton, SearchProvider } from './WorkspaceSearch'

const rpc = vi.hoisted(() => vi.fn())
const client = { rpc }
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ client, session: null }),
}))
vi.mock('../community/communityApi', () => ({
  communityEnabled: true,
  storyFields: 'id,title',
}))

function CurrentRoute() {
  return <output>{useLocation().pathname}</output>
}

it('opens by shortcut, searches public results for guests, and navigates by keyboard', async () => {
  rpc.mockImplementation(() => ({
    abortSignal: async () => ({
      data: {
        stories: [{ id: 'example', title: 'A public entry' }],
        profiles: [],
      },
      error: null,
    }),
  }))
  render(
    <MemoryRouter>
      <SearchProvider>
        <SearchButton />
        <CurrentRoute />
      </SearchProvider>
    </MemoryRouter>,
  )
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
  const dialog = await screen.findByRole('dialog', { name: 'Search DearDaily' })
  const search = within(dialog).getByRole('searchbox')
  fireEvent.change(search, { target: { value: 'public' } })
  expect(
    await within(dialog).findByRole('link', { name: 'A public entry' }),
  ).toBeVisible()
  expect(rpc.mock.calls).toEqual([
    ['search_public_directory', { query_text: 'public' }],
  ])
  fireEvent.change(search, { target: { value: 'public ' } })
  fireEvent.keyDown(search, { key: 'ArrowDown' })
  fireEvent.keyDown(search, { key: 'Enter' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText('/explore/published/example')).toBeVisible()
})
