import {
  useCallback,
  useEffectEvent,
  useLayoutEffect,
  useState,
  type RefObject,
} from 'react'

// CSS reverses the current transition, including a partially completed entry.
// Only wait for this panel, never for a spinner or other child animation.
export function useOverlayDismiss(
  panel: RefObject<HTMLElement | null>,
  onClose: () => void,
) {
  const [closing, setClosing] = useState(false)
  const requestClose = useCallback(() => {
    if (
      !panel.current?.getAnimations ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      onClose()
      return
    }
    setClosing(true)
  }, [onClose, panel])
  const finish = useEffectEvent(() => {
    // Some owners keep the dialog mounted while saving.
    setClosing(false)
    onClose()
  })

  useLayoutEffect(() => {
    if (!closing) return
    let active = true
    const transitions = panel.current
      ?.getAnimations?.()
      .filter(
        (animation) =>
          'transitionProperty' in animation &&
          (animation.transitionProperty === 'transform' ||
            animation.transitionProperty === 'opacity'),
      )
    // This also handles zero-duration and cancelled transitions, including
    // a reduced-motion preference change while the panel is closing.
    void Promise.allSettled((transitions ?? []).map((a) => a.finished)).then(
      () => {
        if (active) finish()
      },
    )
    return () => {
      active = false
    }
  }, [closing, panel])

  return { closing, requestClose }
}
