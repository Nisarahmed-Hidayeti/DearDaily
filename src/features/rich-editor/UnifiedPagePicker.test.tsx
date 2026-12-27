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
  const visibleButtons = [...covers.querySelectorAll('.cover-gallery button')]
  const visibleNames = visibleButtons.map((button) =>
    button.getAttribute('aria-label'),
  )
  const featuredCollections = [
    ...new Set(
      photographicCovers
        .filter((cover) => visibleNames.includes(cover.name))
        .map((cover) => cover.collection),
    ),
  ]
  expect(visibleButtons).toHaveLength(12)
  expect(
    within(covers)
      .getAllByRole('heading')
      .map((heading) => heading.textContent),
  ).toEqual(featuredCollections)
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
  expect(
    within(gallery)
      .getAllByRole('heading')
      .map((heading) => heading.textContent),
  ).toEqual([...new Set(photographicCovers.map((cover) => cover.collection))])
  fireEvent.click(screen.getByRole('button', { name: last.name }))
  expect(apply.mock.calls.at(-1)![0].document).toMatchObject({
    content: original.content,
    icon: '🐱',
    page: { cover: last.id },
  })
})
