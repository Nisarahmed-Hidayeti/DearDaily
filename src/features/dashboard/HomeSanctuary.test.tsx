import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import { HomeSanctuary } from './HomeSanctuary'

it('continues the most recently updated page and starts reflection on a fresh page', () => {
  render(
    <MemoryRouter>
      <HomeSanctuary
        memories={[
          {
            id: 'older-entry-updated-latest',
            title: 'An older dated page',
            entry_date: '2025-01-01',
            updated_at: '2026-12-18T23:00:00.000Z',
            body: 'Recent edit',
          },
          {
            id: 'newer-entry-updated-earlier',
            title: 'A newer dated page',
            entry_date: '2026-12-19',
            updated_at: '2026-12-18T12:00:00.000Z',
            body: 'Earlier edit',
          },
        ]}
      />
    </MemoryRouter>,
  )
  expect(screen.getByRole('link', { name: /Continue writing/ })).toHaveAttribute(
    'href',
    '/app/write/older-entry-updated-latest',
  )
  const reflection = screen.getByRole('link', { name: /Begin with this/ })
  expect(reflection.getAttribute('href')).toMatch(/^\/app\/write\?prompt=/)
  expect(reflection.getAttribute('href')).not.toContain('/older-entry-updated-latest')
})


it('gives an empty journal a clear first-writing action without implying saved activity', () => {
  render(
    <MemoryRouter>
      <HomeSanctuary memories={[]} total={0} words={0} activeDates={[]} />
    </MemoryRouter>,
  )

  expect(
    screen.getByRole('heading', { level: 1, name: 'Start where you are.' }),
  ).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Write today/ })).toHaveAttribute(
    'href',
    '/app/write',
  )
  expect(
    screen.getByRole('link', { name: /Begin with this/ }).getAttribute('href'),
  ).toMatch(/^\/app\/write\?prompt=/)
  expect(screen.getByText('0 pages · 0 words saved')).toBeInTheDocument()
})
