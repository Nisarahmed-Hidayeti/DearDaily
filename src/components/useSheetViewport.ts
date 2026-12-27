import { useEffect, useState, type CSSProperties, type RefObject } from 'react'

// Fixed dialogs otherwise stay behind the software keyboard on mobile Safari.
function measure() {
  const viewport = window.visualViewport
  const height = viewport?.height ?? window.innerHeight
  const bottom = Math.max(
    0,
    window.innerHeight - height - (viewport?.offsetTop ?? 0),
  )
  return { height, bottom }
}

export function useSheetViewport(
  open: boolean,
  panel: RefObject<HTMLElement | null>,
) {
  const [size, setSize] = useState(measure)
  useEffect(() => {
    if (!open) return
    const viewport = window.visualViewport
    let frame = 0
    const update = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const next = measure()
        setSize((current) =>
          current.height === next.height && current.bottom === next.bottom
            ? current
            : next,
        )
      })
    }
    update()
    viewport?.addEventListener('resize', update)
    viewport?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    return () => {
      cancelAnimationFrame(frame)
      viewport?.removeEventListener('resize', update)
      viewport?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const field = document.activeElement
    if (
      !(field instanceof HTMLElement) ||
      !panel.current?.contains(field) ||
      !field.matches('input, textarea, [contenteditable="true"]')
    )
      return
    const frame = requestAnimationFrame(() => {
      if (document.activeElement !== field || !panel.current) return
      const rect = field.getBoundingClientRect()
      const bounds = panel.current.getBoundingClientRect()
      if (rect.bottom > bounds.bottom || rect.top < bounds.top)
        field.scrollIntoView({
          block: 'nearest',
          inline: 'nearest',
          behavior: 'instant',
        })
    })
    return () => cancelAnimationFrame(frame)
  }, [open, panel, size])

  return {
    '--available-height': `${size.height}px`,
    '--keyboard-inset': `${size.bottom}px`,
  } as CSSProperties
}
