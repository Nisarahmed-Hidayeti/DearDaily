import { useLayoutEffect, type RefObject } from 'react'

// Track the software keyboard on the sheet itself. Viewport events during a
// keyboard animation shouldn't re-render the form or the surrounding page.
export function useSheetViewport(
  open: boolean,
  panel: RefObject<HTMLElement | null>,
) {
  useLayoutEffect(() => {
    const sheet = panel.current
    if (!open || !sheet) return
    const viewport = window.visualViewport
    let resizeFrame = 0
    let focusFrame = 0
    let lastHeight: number | undefined
    let lastBottom: number | undefined

    function measure(element: HTMLElement) {
      const height = viewport?.height ?? window.innerHeight
      const bottom = Math.max(
        0,
        window.innerHeight - height - (viewport?.offsetTop ?? 0),
      )
      if (height === lastHeight && bottom === lastBottom) return
      lastHeight = height
      lastBottom = bottom
      element.style.setProperty('--available-height', `${height}px`)
      element.style.setProperty('--keyboard-inset', `${bottom}px`)

      // Read layout on the following frame, after the new bounds take effect.
      cancelAnimationFrame(focusFrame)
      focusFrame = requestAnimationFrame(() => {
        const field = document.activeElement
        if (
          !(field instanceof HTMLElement) ||
          !element.contains(field) ||
          !field.matches('input, textarea, [contenteditable="true"]')
        )
          return
        const rect = field.getBoundingClientRect()
        const bounds = element.getBoundingClientRect()
        if (rect.bottom > bounds.bottom || rect.top < bounds.top)
          field.scrollIntoView({
            block: 'nearest',
            inline: 'nearest',
            behavior: 'instant',
          })
      })
    }

    const update = () => {
      if (resizeFrame) return
      resizeFrame = requestAnimationFrame(() => {
        resizeFrame = 0
        measure(sheet)
      })
    }
    measure(sheet)
    viewport?.addEventListener('resize', update)
    viewport?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    return () => {
      cancelAnimationFrame(resizeFrame)
      cancelAnimationFrame(focusFrame)
      viewport?.removeEventListener('resize', update)
      viewport?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      sheet.style.removeProperty('--available-height')
      sheet.style.removeProperty('--keyboard-inset')
    }
  }, [open, panel])
}
