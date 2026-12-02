import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { JournalTitle } from './JournalTitle'

it('keeps long titles in a wrapping single-line title field', () => {
  const onChange = vi.fn()
  render(
    <JournalTitle
      value="A title that can wrap instead of clipping at the edge"
      placeholder="Today"
      onChange={onChange}
    />,
  )
  const title = screen.getByRole('textbox') as HTMLTextAreaElement
  expect(title).toHaveAttribute('rows', '1')
  expect(title).toHaveAttribute('maxLength', '200')
  fireEvent.keyDown(title, { key: 'Enter', isComposing: false })
  expect(onChange).not.toHaveBeenCalled()
  fireEvent.change(title, { target: { value: 'A revised title' } })
  expect(onChange).toHaveBeenCalledWith('A revised title')
})

it('recalculates the title height when the writing viewport changes', () => {
  let scrollHeight = 80
  const original = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    'scrollHeight',
  )
  Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', {
    configurable: true,
    get: () => scrollHeight,
  })
  const { unmount } = render(
    <JournalTitle value="A title" placeholder="Today" onChange={vi.fn()} />,
  )
  const title = screen.getByRole('textbox') as HTMLTextAreaElement
  expect(title.style.height).toBe('80px')
  scrollHeight = 140
  fireEvent(window, new Event('resize'))
  expect(title.style.height).toBe('140px')
  unmount()
  if (original)
    Object.defineProperty(
      HTMLTextAreaElement.prototype,
      'scrollHeight',
      original,
    )
  else
    delete (HTMLTextAreaElement.prototype as { scrollHeight?: number })
      .scrollHeight
})
