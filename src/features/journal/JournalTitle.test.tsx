import { act, fireEvent, render, screen } from '@testing-library/react'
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

it('coalesces observed width changes into a frame and cancels pending work on unmount', () => {
  let scrollHeight = 80
  let callback: ResizeObserverCallback | undefined
  let nextFrame = 1
  const frames = new Map<number, FrameRequestCallback>()
  const cancelAnimationFrame = vi.fn((id: number) => frames.delete(id))
  const requestAnimationFrame = vi.fn((frame: FrameRequestCallback) => {
    const id = nextFrame++
    frames.set(id, frame)
    return id
  })
  const originalHeight = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    'scrollHeight',
  )
  const originalRequest = Object.getOwnPropertyDescriptor(
    window,
    'requestAnimationFrame',
  )
  const originalCancel = Object.getOwnPropertyDescriptor(
    window,
    'cancelAnimationFrame',
  )
  Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', {
    configurable: true,
    get: () => scrollHeight,
  })
  Object.defineProperty(window, 'requestAnimationFrame', {
    configurable: true,
    value: requestAnimationFrame,
  })
  Object.defineProperty(window, 'cancelAnimationFrame', {
    configurable: true,
    value: cancelAnimationFrame,
  })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(next: ResizeObserverCallback) {
        callback = next
      }
      observe() {}
      disconnect() {}
    },
  )

  const { unmount } = render(
    <JournalTitle value="A title" placeholder="Today" onChange={vi.fn()} />,
  )
  const title = screen.getByRole('textbox') as HTMLTextAreaElement
  const observeWidth = (width: number) =>
    callback?.(
      [{ contentRect: { width } } as ResizeObserverEntry],
      {} as ResizeObserver,
    )

  expect(title.style.height).toBe('80px')
  scrollHeight = 120
  act(() => observeWidth(300))
  act(() => observeWidth(320))
  act(() => observeWidth(340))
  expect(title.style.height).toBe('80px')
  expect(requestAnimationFrame).toHaveBeenCalledTimes(1)

  act(() => frames.get(1)?.(0))
  expect(title.style.height).toBe('120px')

  scrollHeight = 150
  act(() => observeWidth(360))
  expect(requestAnimationFrame).toHaveBeenCalledTimes(2)
  unmount()
  expect(cancelAnimationFrame).toHaveBeenCalledWith(2)

  if (originalHeight)
    Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', originalHeight)
  else Reflect.deleteProperty(HTMLTextAreaElement.prototype, 'scrollHeight')
  if (originalRequest)
    Object.defineProperty(window, 'requestAnimationFrame', originalRequest)
  else Reflect.deleteProperty(window, 'requestAnimationFrame')
  if (originalCancel)
    Object.defineProperty(window, 'cancelAnimationFrame', originalCancel)
  else Reflect.deleteProperty(window, 'cancelAnimationFrame')
  vi.unstubAllGlobals()
})
