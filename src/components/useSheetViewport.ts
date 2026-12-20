import { useEffect, useState, type CSSProperties } from 'react'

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

export function useSheetViewport(open: boolean) {
  const [size, setSize] = useState(measure)
  useEffect(() => {
    if (!open) return
    const update = () => setSize(measure())
    const frame = requestAnimationFrame(update)
    window.visualViewport?.addEventListener('resize', update)
    window.visualViewport?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    return () => {
      cancelAnimationFrame(frame)
      window.visualViewport?.removeEventListener('resize', update)
      window.visualViewport?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [open])
  return {
    height: size.height,
    style: {
      '--available-height': `${size.height}px`,
      '--keyboard-inset': `${size.bottom}px`,
    } as CSSProperties,
  }
}
