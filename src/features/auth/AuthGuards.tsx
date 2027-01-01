import { useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { LoadingState, Logo, WorkspaceLoading } from '../../components/Shared'
import { useAuth } from './AuthProvider'
import { ExploreLoading } from '../explore/ExploreLoading'

export function RequireAccount({ children }: { children: React.ReactNode }) {
  const { client, session, loading, error, recovery, signedOut } = useAuth()
  const location = useLocation()

  if (loading)
    return (
      <div className="page" role="status">
        Restoring your account…
      </div>
    )
  if (recovery) return <Navigate replace to="/auth/reset-password" />
  if (!session || error) {
    if (signedOut) return <Navigate replace to="/" />
    const next = `${location.pathname}${location.search}`
    return (
      <Navigate
        replace
        to={`/auth/sign-in?next=${encodeURIComponent(next)}`}
      />
    )
  }
  if (!client) return <Navigate replace to="/" />
  return (
    <AccountAssuranceGate
      key={session.user.id}
      client={client}
      userId={session.user.id}
    >
      {children}
    </AccountAssuranceGate>
  )
}

export function RequirePrivateAssurance({
  children,
}: {
  children: React.ReactNode
}) {
  const { client, session, loading, recovery } = useAuth()
  if (loading)
    return (
      <div className="page" role="status">
        Restoring your account…
      </div>
    )
  if (recovery) return <Navigate replace to="/auth/reset-password" />
  // Device-only writing remains available without an account session.
  if (!session) return children
  if (!client)
    return (
      <div className="page" role="status">
        Checking your account security…
      </div>
    )
  return (
    <AccountAssuranceGate
      key={session.user.id}
      client={client}
      userId={session.user.id}
    >
      {children}
    </AccountAssuranceGate>
  )
}

type AccountFactor = {
  id: string
  type: 'totp' | 'phone' | 'webauthn' | 'recovery_code'
}
type AccountAssuranceState =
  | { status: 'checking' }
  | { status: 'ready' }
  | { status: 'error'; message: string }
  | {
      status: 'challenge'
      factor: AccountFactor
      factors: AccountFactor[]
      challengeId?: string
    }

function AccountAssuranceGate({
  client,
  userId,
  children,
}: {
  client: NonNullable<ReturnType<typeof useAuth>['client']>
  userId: string
  children: React.ReactNode
}) {
  const { session, signOut } = useAuth()
  const [state, setState] = useState<AccountAssuranceState>({
    status: 'checking',
  })
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [checkVersion, setCheckVersion] = useState(0)

  useEffect(() => {
    let active = true
    void (async () => {
      const assurance = await client.auth.mfa.getAuthenticatorAssuranceLevel()
      if (assurance.error || !assurance.data) throw Error()
      if (
        assurance.data.currentLevel === 'aal2' ||
        assurance.data.currentLevel === 'aal3' ||
        (assurance.data.currentLevel === 'aal1' &&
          assurance.data.nextLevel === 'aal1')
      ) {
        if (active) setState({ status: 'ready' })
        return
      }
      const factors = await client.auth.mfa.listFactors()
      if (factors.error || !factors.data) throw Error()
      const availableFactors: AccountFactor[] = [
        ...factors.data.totp
          .filter((item) => item.status === 'verified')
          .map((item) => ({ id: item.id, type: 'totp' as const })),
        ...factors.data.phone
          .filter((item) => item.status === 'verified')
          .map((item) => ({ id: item.id, type: 'phone' as const })),
        ...factors.data.webauthn
          .filter((item) => item.status === 'verified')
          .map((item) => ({ id: item.id, type: 'webauthn' as const })),
        ...factors.data.recovery_code
          .filter((item) => item.status === 'verified')
          .map((item) => ({ id: item.id, type: 'recovery_code' as const })),
      ]
      const factor = availableFactors[0]
      if (!factor) {
        // The database gate counts verified factors only. A stale or pending
        // enrollment must not lock out the account before it is verified.
        if (active) setState({ status: 'ready' })
        return
      }
      if (active)
        setState({
          status: 'challenge',
          factor,
          factors: availableFactors,
        })
    })().catch(() => {
      if (active)
        setState({
          status: 'error',
          message:
            'We could not verify this sign-in. Private pages remain locked; check your connection and retry.',
        })
    })
    return () => {
      active = false
    }
  }, [client, userId, session?.access_token, checkVersion])

  async function sendPhoneCode() {
    if (state.status !== 'challenge' || state.factor.type !== 'phone' || busy)
      return
    setBusy(true)
    setMessage('')
    try {
      const challenge = await client.auth.mfa.challenge({
        factorId: state.factor.id,
        channel: 'sms',
      })
      if (challenge.error || !challenge.data?.id) throw Error()
      setState({ ...state, challengeId: challenge.data.id })
      setMessage('A code was sent to the verified phone on this account.')
    } catch {
      setMessage('We could not send a code. Try again in a moment.')
    } finally {
      setBusy(false)
    }
  }

  function selectFactor(id: string) {
    if (state.status !== 'challenge' || busy) return
    const factor = state.factors.find((item) => item.id === id)
    if (!factor) return
    setCode('')
    setMessage('')
    setState({ status: 'challenge', factor, factors: state.factors })
  }

  async function verify(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (state.status !== 'challenge' || busy || !code.trim()) return
    if (state.factor.type === 'phone' && !state.challengeId) {
      setMessage('Send a fresh text code before entering it.')
      return
    }
    setBusy(true)
    setMessage('')
    try {
      const result =
        state.factor.type === 'recovery_code'
          ? await client.auth.mfa.recoveryCodes.verify({ code: code.trim() })
          : state.factor.type === 'webauthn'
            ? await client.auth.mfa.webauthn.authenticate({
                factorId: state.factor.id,
              })
            : state.factor.type === 'totp'
              ? await client.auth.mfa.challengeAndVerify({
                  factorId: state.factor.id,
                  code: code.trim(),
                })
              : await client.auth.mfa.verify({
                  factorId: state.factor.id,
                  challengeId: state.challengeId!,
                  code: code.trim(),
                })
      if (result.error) throw Error()
      const assurance = await client.auth.mfa.getAuthenticatorAssuranceLevel()
      if (
        assurance.error ||
        (assurance.data?.currentLevel !== 'aal2' &&
          assurance.data?.currentLevel !== 'aal3')
      )
        throw Error()
      setCode('')
      setState({ status: 'ready' })
    } catch {
      setCode('')
      setMessage('That code could not be verified. Try a fresh code.')
    } finally {
      setBusy(false)
    }
  }

  async function verifyPasskey() {
    if (
      state.status !== 'challenge' ||
      state.factor.type !== 'webauthn' ||
      busy
    )
      return
    setBusy(true)
    setMessage('')
    try {
      const result = await client.auth.mfa.webauthn.authenticate({
        factorId: state.factor.id,
      })
      if (result.error) throw Error()
      const assurance = await client.auth.mfa.getAuthenticatorAssuranceLevel()
      if (
        assurance.error ||
        (assurance.data?.currentLevel !== 'aal2' &&
          assurance.data?.currentLevel !== 'aal3')
      )
        throw Error()
      setState({ status: 'ready' })
    } catch {
      setMessage(
        'Your passkey or security key could not be verified. Try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  if (state.status === 'ready') return children
  if (state.status === 'checking') return <AccountAssuranceLoading />
  return (
    <main id="main" tabIndex={-1} className="auth-layout account-mfa-prompt">
      <Logo />
      <section className="panel auth-card" aria-labelledby="mfa-title">
        <h1 id="mfa-title">Verify your sign-in</h1>
        {state.status === 'error' ? (
          <>
            <p role="alert">{state.message}</p>
            <button
              className="button secondary"
              onClick={() => {
                setState({ status: 'checking' })
                setCode('')
                setMessage('')
                setCheckVersion((version) => version + 1)
              }}
            >
              Check again
            </button>
            <button
              className="button secondary"
              onClick={() => void signOut()}
              disabled={busy}
            >
              Sign out
            </button>
          </>
        ) : (
          <>
            <p>
              This account has a verified second factor. Verify it to open
              private pages.
            </p>
            {state.factors.length > 1 && (
              <label htmlFor="account-mfa-factor">
                Choose a verification method
                <select
                  id="account-mfa-factor"
                  value={state.factor.id}
                  onChange={(event) => selectFactor(event.target.value)}
                  disabled={busy}
                >
                  {state.factors.map((factor) => (
                    <option key={factor.id} value={factor.id}>
                      {factor.type === 'totp'
                        ? 'Authenticator app'
                        : factor.type === 'phone'
                          ? 'Text message'
                          : factor.type === 'webauthn'
                            ? 'Passkey or security key'
                            : 'MFA backup code'}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {state.factor.type === 'webauthn' ? (
              <>
                <p>Use the passkey or security key enrolled on this account.</p>
                <button
                  className="button"
                  onClick={() => void verifyPasskey()}
                  disabled={busy}
                >
                  Verify with passkey
                </button>
                {message && <p role="status">{message}</p>}
                <button
                  className="button secondary"
                  onClick={() => void signOut()}
                  disabled={busy}
                >
                  Sign out
                </button>
              </>
            ) : (
              <>
                {state.factor.type === 'phone' && !state.challengeId && (
                  <button
                    className="button"
                    onClick={() => void sendPhoneCode()}
                    disabled={busy}
                  >
                    Send a verification code
                  </button>
                )}
                <form onSubmit={(event) => void verify(event)}>
                  <label htmlFor="account-mfa-code">
                    {state.factor.type === 'totp'
                      ? 'Authenticator code'
                      : state.factor.type === 'recovery_code'
                        ? 'MFA backup code'
                        : 'Text message code'}
                  </label>
                  <input
                    id="account-mfa-code"
                    inputMode={
                      state.factor.type === 'recovery_code' ? 'text' : 'numeric'
                    }
                    autoComplete={
                      state.factor.type === 'recovery_code'
                        ? 'off'
                        : 'one-time-code'
                    }
                    maxLength={state.factor.type === 'recovery_code' ? 64 : 12}
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    disabled={
                      busy ||
                      (state.factor.type === 'phone' && !state.challengeId)
                    }
                    required
                  />
                  <button
                    className="button"
                    disabled={
                      busy ||
                      !code.trim() ||
                      (state.factor.type === 'phone' && !state.challengeId)
                    }
                  >
                    Verify and continue
                  </button>
                </form>
                {state.factor.type === 'totp' && (
                  <p className="muted">
                    Use your authenticator app code, not the emailed password
                    recovery code.
                  </p>
                )}
                {state.factor.type === 'recovery_code' && (
                  <p className="muted">
                    Use one unused MFA backup code, not the emailed password
                    recovery code.
                  </p>
                )}
                {state.factor.type === 'phone' && state.challengeId && (
                  <button
                    className="button secondary"
                    onClick={() => void sendPhoneCode()}
                    disabled={busy}
                  >
                    Send a fresh code
                  </button>
                )}
                {message && <p role="status">{message}</p>}
              </>
            )}
          </>
        )}
      </section>
    </main>
  )
}

function AccountAssuranceLoading() {
  const { pathname } = useLocation()
  if (pathname.startsWith('/explore')) return <ExploreLoading />
  if (pathname === '/' || pathname === '/app')
    return <WorkspaceLoading view="home">Opening your home…</WorkspaceLoading>
  if (pathname === '/app/journal')
    return (
      <WorkspaceLoading view="journal">Opening your journal…</WorkspaceLoading>
    )
  if (pathname.startsWith('/app/write'))
    return (
      <WorkspaceLoading view="write">
        Preparing your writing space…
      </WorkspaceLoading>
    )
  return <LoadingState>Opening your space…</LoadingState>
}
