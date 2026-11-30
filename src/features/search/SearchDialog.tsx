import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Modal } from '../../components/Shared'
import { useAuth } from '../auth/AuthProvider'
import { communityEnabled } from '../community/communityApi'
import { searchWorkspace } from './searchApi'

export default function SearchDialog({
  close,
  signedIn,
}: {
  close: () => void
  signedIn: boolean
}) {
  const { client } = useAuth()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(-1)
  const [response, setResponse] = useState<{
    query: string
    result?: Awaited<
      ReturnType<(typeof import('./searchApi'))['searchWorkspace']>
    >
  }>()
  const input = useRef<HTMLInputElement>(null)
  const term = query.trim()
  useEffect(() => input.current?.focus(), [])
  useEffect(() => {
    if (!client || term.length < 2) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        controller.signal.throwIfAborted()
        const result = await searchWorkspace(
          client,
          term,
          signedIn,
          communityEnabled,
          controller.signal,
        )
        if (!controller.signal.aborted) setResponse({ query: term, result })
      } catch {
        if (!controller.signal.aborted) setResponse({ query: term })
      }
    }, 220)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [client, term, signedIn])

  const current = response?.query === term ? response : undefined
  const groups = current?.result?.groups ?? []
  const results = groups.flatMap(({ items }) => items)
  return (
    <Modal
      title="Search DearDaily"
      className="global-search-dialog"
      onClose={close}
    >
      <input
        ref={input}
        type="search"
        aria-label="Search journal, stories and profiles"
        placeholder="Search journal, stories and profiles"
        maxLength={100}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setActive(-1)
          if (term !== event.target.value.trim()) setResponse(undefined)
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || !results.length) return
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            const next =
              event.key === 'ArrowDown'
                ? (active + 1) % results.length
                : active < 0
                  ? results.length - 1
                  : (active - 1 + results.length) % results.length
            setActive(next)
            document
              .getElementById(`global-search-result-${next}`)
              ?.scrollIntoView?.({ block: 'nearest' })
          } else if (event.key === 'Enter' && active >= 0 && results[active]) {
            event.preventDefault()
            close()
            navigate(results[active].to)
          }
        }}
        aria-controls="global-search-results"
      />
      <div id="global-search-results">
        <p role="status">
          {term.length < 2
            ? 'Enter at least two characters.'
            : !current
              ? 'Searching…'
              : !current.result || current.result.incomplete
                ? 'Some results are unavailable.'
                : results.length
                  ? active >= 0
                    ? results[active]?.label
                    : `${results.length} results. Use the arrow keys and Enter to open a result.`
                  : 'No matching results.'}
        </p>
        {groups.map(({ label, items }) => (
          <section key={label}>
            <h3>{label}</h3>
            <ul>
              {items.map((item) => {
                const index = results.indexOf(item)
                return (
                  <li key={item.to}>
                    <Link
                      id={`global-search-result-${index}`}
                      data-active={index === active}
                      to={item.to}
                      onClick={close}
                    >
                      {item.label}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  )
}
