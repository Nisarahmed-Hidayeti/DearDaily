import { listVaults } from '../offline/database'
import { offlineJournalEnabled } from '../offline/shell'
import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase/client'
import { hasAccountRecovery } from '../journal/recoveryStorage'

const offlineSignOutMessage =
  'Remove the offline journal in Settings before signing out. Pending writing must sync or be resolved first.'

const recoverySignOutMessage =
  'Private recovery copies remain on this device. Review or export them in Data & privacy before signing out.'

interface AuthState {
  client: SupabaseClient | null
  session: Session | null
  loading: boolean
  recovery: boolean
  error: string
  signedOut: boolean
  signOut: () => Promise<boolean>
  finishRecovery: () => void
  beginSignIn: () => void
}
const AuthContext = createContext<AuthState>({
  client: null,
  session: null,
  loading: false,
  recovery: false,
  error: '',
  signedOut: false,
  signOut: async () => false,
  finishRecovery: () => {},
  beginSignIn: () => {},
})
export function AuthProvider({
  children,
  client = supabase,
}: {
  children: ReactNode
  client?: SupabaseClient | null
}) {
  const signedOutLocally = useRef(false)
  const lastSignOutUser = useRef<string | null>(null)
  const intentVersion = useRef(0)
  const [state, setState] = useState<{
    session: Session | null
    loading: boolean
    recovery: boolean
    error: string
    signedOut: boolean
  }>({
    session: null,
    loading: Boolean(client),
    recovery: false,
    error: '',
    signedOut: false,
  })
  useEffect(() => {
    if (!client) return
    let active = true
    let revision = 0
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      if (!active) return
      revision++
      if (signedOutLocally.current && event !== 'SIGNED_OUT') return
      // Keep callback synchronous: awaiting other auth calls here can deadlock.
      setState((previous) => ({
        session,
        loading: false,
        error: '',
        signedOut:
          event === 'SIGNED_OUT'
            ? true
            : event === 'SIGNED_IN'
              ? false
              : previous.signedOut,
        recovery:
          event === 'PASSWORD_RECOVERY' ||
          (Boolean(session) &&
            session?.user.id === previous.session?.user.id &&
            previous.recovery),
      }))
    })
    const initialRevision = revision
    const initialIntent = intentVersion.current
    void client.auth
      .getSession()
      .then(({ data, error }) => {
        if (
          active &&
          !signedOutLocally.current &&
          initialIntent === intentVersion.current &&
          revision === initialRevision
        ) {
          setState({
            session: error ? null : data.session,
            loading: false,
            recovery: false,
            error: error
              ? 'Your session could not be restored. Please sign in again.'
              : '',
            signedOut: false,
          })
        }
      })
      .catch(() => {
        if (
          active &&
          !signedOutLocally.current &&
          initialIntent === intentVersion.current &&
          revision === initialRevision
        )
          setState({
            session: null,
            loading: false,
            recovery: false,
            error: 'Your session could not be restored. Please sign in again.',
            signedOut: false,
          })
      })
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [client])

  async function signOut() {
    if (!client) return false
    const accountId = state.session?.user.id ?? lastSignOutUser.current
    if (accountId && offlineJournalEnabled) {
      const vaults = await listVaults().catch(() => null)
      if (!vaults || vaults.some((vault) => vault.account === accountId)) {
        setState((previous) => ({ ...previous, error: offlineSignOutMessage }))
        return false
      }
    }
    if (accountId) {
      try {
        if (hasAccountRecovery(accountId)) {
          setState((previous) => ({
            ...previous,
            error: recoverySignOutMessage,
          }))
          return false
        }
      } catch {
        // Unavailable local storage cannot hold a readable recovery copy.
      }
    }
    lastSignOutUser.current = accountId ?? null
    signedOutLocally.current = true
    const signOutIntent = ++intentVersion.current
    // Hide all account state before making a network request, even when offline.
    setState({ session: null, loading: true, recovery: false, error: '', signedOut: true })
    try {
      const { error } = await client.auth.signOut({ scope: 'local' })
      if (error) throw error
      if (signOutIntent !== intentVersion.current) return false
      setState({ session: null, loading: false, recovery: false, error: '', signedOut: true })
      return true
    } catch {
      if (signOutIntent !== intentVersion.current) return false
      setState({
        session: null,
        loading: false,
        recovery: false,
        error:
          'Sign-out could not finish. Reconnect and retry before leaving this shared device.',
        signedOut: true,
      })
      return false
    }
  }
  const beginSignIn = useCallback(() => {
    signedOutLocally.current = false
    lastSignOutUser.current = null
    intentVersion.current++
    setState((previous) => ({ ...previous, signedOut: false }))
  }, [])
  return (
    <AuthContext.Provider
      value={{
        ...state,
        client,
        signOut,
        beginSignIn,
        finishRecovery: () =>
          setState((previous) => ({ ...previous, recovery: false })),
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
export function useAuth() {
  return useContext(AuthContext)
}

export function AuthStatus() {
  const { error, signOut } = useAuth()
  if (!error) return null
  return (
    <div className="auth-notice" role="alert">
      {error}
      {error === offlineSignOutMessage ? (
        <Link className="button secondary small" to="/app/settings">
          Offline settings
        </Link>
      ) : error === recoverySignOutMessage ? (
        <Link className="button secondary small" to="/account/privacy">
          Review recovery copies
        </Link>
      ) : (
        <button
          className="button secondary small"
          onClick={() => void signOut()}
        >
          Retry sign-out
        </button>
      )}
    </div>
  )
}
