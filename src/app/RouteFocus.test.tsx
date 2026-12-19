import { render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import RouteFocus from './RouteFocus'

it.each([
  ['/app/write/4f013-personal-title', 'Private writing | DearDaily'],
  ['/app/journal', 'Your journal | DearDaily'],
  ['/app/settings', 'Settings | DearDaily'],
])('uses a generic, private-safe title for %s', async (path, title) => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <RouteFocus />
    </MemoryRouter>,
  )
  await waitFor(() => expect(document.title).toBe(title))
  expect(document.title).not.toContain('4f013-personal-title')
})
