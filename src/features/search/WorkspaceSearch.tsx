import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { useLocation } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { communityEnabled } from '../community/communityApi'
import { journalEnabled } from '../journal/journalApi'
import './search.css'

const OpenSearch = createContext<(() => void) | undefined>(undefined)

export function SearchButton() {
  const open = useContext(OpenSearch)
  if (!open) return null
  return (
    <button
      type="button"
      className="global-search-trigger"
      aria-label="Search DearDaily"
      aria-keyshortcuts="Control+K Meta+K"
      onClick={open}
    >
      <Search size={19} aria-hidden="true" />
      <span>Search</span>
    </button>
  )
}

export function SearchProvider({ children }: { children: ReactNode }) {
  const { client, session } = useAuth()
  const enabled =
    !!client && (communityEnabled || (journalEnabled && !!session))
  const { key } = useLocation()
  const scope = `${key}:${session?.user.id ?? 'guest'}`
  const [requested, setRequested] = useState<string>()
  const [failed, setFailed] = useState<string>()
  const [Dialog, setDialog] =
    useState<(typeof import('./SearchDialog'))['default']>()
  if (requested && requested !== scope) setRequested(undefined)
  const open = requested === scope
  useEffect(() => {
    if (!enabled || !open || Dialog) return
    let active = true
    void import('./SearchDialog').then(
      ({ default: component }) => {
        if (active) setDialog(() => component)
      },
      () => {
        if (active) {
          setFailed(scope)
          setRequested(undefined)
        }
      },
    )
    return () => {
      active = false
    }
  }, [enabled, open, Dialog, scope])
  useEffect(() => {
    if (!enabled) return
    const shortcut = (event: KeyboardEvent) => {
      if (
        event.isComposing ||
        !(event.metaKey || event.ctrlKey) ||
        event.altKey ||
        event.key.toLowerCase() !== 'k'
      )
        return
      event.preventDefault()
      setFailed(undefined)
      setRequested(scope)
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [enabled, scope])
  return (
    <OpenSearch.Provider
      value={
        enabled
          ? () => {
              setFailed(undefined)
              setRequested(scope)
            }
          : undefined
      }
    >
      {children}
      {enabled &&
        open &&
        (Dialog ? (
          <Dialog
            key={scope}
            close={() => setRequested(undefined)}
            signedIn={!!session && journalEnabled}
          />
        ) : (
          <p role="status" className="sr-only">
            Opening search…
          </p>
        ))}
      {enabled && failed === scope && (
        <p role="status" className="search-unavailable">
          Search did not open. Reload the page and try again.
        </p>
      )}
    </OpenSearch.Provider>
  )
}
