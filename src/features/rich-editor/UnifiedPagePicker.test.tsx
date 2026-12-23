import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { PageAppearance } from './PageAppearance'
import { photographicCovers } from './covers'
import { documentFromText } from './document'
it('switches between icons and all cover collections without losing writing', () => {
  const original = documentFromText('Preserve these synthetic words')
  const apply = vi.fn()
  render(<PageAppearance document={original} onApply={apply} />)
  fireEvent.click(screen.getByRole('button', { name: /Cover & page icon/ }))
  expect(
    screen.queryByRole('combobox', { name: 'Cover collection' }),
  ).toBeNull()
  expect(screen.queryByRole('button', { name: /^Page icon$/ })).toBeNull()
  const covers = screen.getByRole('region', { name: 'Cover collections' })
  expect(covers).toHaveAttribute('tabindex', '0')
  const headings = within(covers)
    .getAllByRole('heading')
    .map((heading) => heading.textContent)
  expect(headings).toEqual([
    ...new Set(photographicCovers.map((c) => c.collection)),
  ])
  fireEvent.click(screen.getByRole('button', { name: 'Emoji' }))
  expect(screen.queryByRole('region', { name: 'Cover collections' })).toBeNull()
  const icons = screen.getByRole('group', { name: 'Choose a page icon' })
  const cat = within(icons).getByRole('button', { name: 'Use 🐱' })
  fireEvent.click(cat)
  const last = photographicCovers.at(-1)!
  expect(cat).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Cover' }))
  const gallery = screen.getByRole('region', { name: 'Cover collections' })
  expect(gallery.querySelectorAll('.cover-gallery button')).toHaveLength(12)
  fireEvent.click(screen.getByRole('button', { name: 'Browse all covers' }))
  expect(gallery.querySelectorAll('.cover-gallery button')).toHaveLength(
    photographicCovers.length,
  )
  fireEvent.click(screen.getByRole('button', { name: last.name }))
  expect(apply.mock.calls.at(-1)![0].document).toMatchObject({
    content: original.content,
    icon: '🐱',
    page: { cover: last.id },
  })
})
