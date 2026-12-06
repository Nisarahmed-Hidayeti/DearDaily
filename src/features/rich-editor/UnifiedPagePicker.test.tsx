import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { PageAppearance } from './PageAppearance'
import { photographicCovers } from './covers'
import { documentFromText } from './document'
it('shows icons and every named cover collection together and applies both without losing writing', () => {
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
  const icons = screen.getByRole('group', { name: 'Choose a page icon' })
  const cat = within(icons).getByRole('button', { name: 'Use 🐱' })
  fireEvent.click(cat)
  const last = photographicCovers.at(-1)!
  fireEvent.click(within(covers).getByRole('button', { name: last.name }))
  expect(cat).toHaveAttribute('aria-pressed', 'true')
  expect(apply.mock.calls.at(-1)![0].document).toMatchObject({
    content: original.content,
    icon: '🐱',
    page: { cover: last.id },
  })
})
