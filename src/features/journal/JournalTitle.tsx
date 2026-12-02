import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'

export function JournalTitle({
  value,
  placeholder,
  disabled = false,
  onChange,
}: {
  value: string
  placeholder: string
  disabled?: boolean
  onChange: (value: string) => void
}) {
  const input = useRef<HTMLTextAreaElement>(null)
  const fit = useCallback(() => {
    const element = input.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${element.scrollHeight}px`
  }, [])

  useLayoutEffect(fit, [fit, value])
  useEffect(() => {
    const element = input.current
    const parent = element?.parentElement
    if (!element || !parent) return

    let lastWidth = parent.getBoundingClientRect().width
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(([entry]) => {
            const width = entry?.contentRect.width
            if (width === undefined || width === lastWidth) return
            lastWidth = width
            fit()
          })
    observer?.observe(parent)
    const onResize = () => fit()
    window.addEventListener('resize', onResize)
    window.visualViewport?.addEventListener('resize', onResize)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', onResize)
      window.visualViewport?.removeEventListener('resize', onResize)
    }
  }, [fit])

  return (
    <textarea
      ref={input}
      id="entry-title"
      className="title-input"
      rows={1}
      maxLength={200}
      placeholder={placeholder}
      value={value}
      disabled={disabled}
      onInput={fit}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing)
          event.preventDefault()
      }}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}
