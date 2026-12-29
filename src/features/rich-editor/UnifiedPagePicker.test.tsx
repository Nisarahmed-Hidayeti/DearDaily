import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { PageAppearance } from './PageAppearance'
import { photographicCovers } from './covers'
import { documentFromText } from './document'

const visibleCoverCount =
  photographicCovers.length -
  photographicCovers.filter(
    (cover) => 'pickerHidden' in cover && Boolean(cover.pickerHidden),
  ).length

it('switches between icons and all cover collections without losing writing', () => {
  const original = documentFromText('Preserve these synthetic words')
  const apply = vi.fn()
  render(<PageAppearance document={original} onApply={apply} onUpload={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: /Cover & page icon/ }))
  expect(
    screen.queryByRole('combobox', { name: 'Cover collection' }),
  ).toBeNull()
  expect(screen.queryByText('Page icon', { selector: 'button' })).toBeNull()
  const covers = screen.getByRole('region', { name: 'Cover collections' })
  expect(covers).toHaveAttribute('tabindex', '0')
  expect(covers.querySelectorAll('.cover-gallery button')).toHaveLength(
    visibleCoverCount,
  )
  expect(screen.queryByText(/Private upload ·|^Cover gallery$|^Show selected covers$/)).toBeNull()
  const tabs = screen.getByRole('group', { name: 'Choose page style' })
  fireEvent.click(within(tabs).getByRole('button', { name: 'Emoji' }))
  expect(screen.queryByRole('region', { name: 'Cover collections' })).toBeNull()
  const icons = screen.getByRole('group', { name: 'Choose a page icon' })
  const cat = within(icons).getByRole('button', { name: 'Use 🐱' })
  fireEvent.click(cat)
  const last = photographicCovers.at(-1)!
  expect(cat).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(within(tabs).getByRole('button', { name: 'Cover' }))
  const gallery = screen.getByRole('region', { name: 'Cover collections' })
  expect(gallery.querySelectorAll('.cover-gallery button')).toHaveLength(
    visibleCoverCount,
  )
  expect(
    within(gallery)
      .getAllByRole('heading')
      .map((heading) => heading.textContent),
  ).toEqual([
    'Love & connection',
    'Nature & seasons',
    'Space & cosmos',
    'Art & museums',
    'Flowers & botanicals',
    'City & architecture',
    'Japanese art & prints',
    'Daily life & nightfall',
  ])
  fireEvent.click(screen.getByRole('button', { name: last.name }))
  expect(apply.mock.calls.at(-1)![0].document).toMatchObject({
    content: original.content,
    icon: '🐱',
    page: { cover: last.id },
  })
})
