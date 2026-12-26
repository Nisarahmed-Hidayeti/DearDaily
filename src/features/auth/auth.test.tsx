import { act, render, screen, waitFor } from '@testing-library/react'
import { webcrypto } from 'node:crypto'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  AuthChangeEvent,
  Session,
  SupabaseClient,
} from '@supabase/supabase-js'
import { AuthProvider, AuthStatus, useAuth } from './AuthProvider'
import { AuthPage, RequireAccount } from './AuthPages'
import { recoveryStorageKey } from '../journal/recoveryStorage'
import { newDraft } from '../journal/journalApi'
import { getDeviceDraftStorageSnapshot, saveDeviceDraft } from '../journal/localDrafts'
const flags = vi.hoisted(() => ({
  allowSignup: false,
  googleEnabled: false,
  captchaSiteKey: null as string | null,
}))
vi.mock('../../lib/supabase/client', () => ({
  supabase: null,
  authConfig: flags,
}))
vi.mock('../../lib/supabase/config', async (original) => ({
  ...(await original<typeof import('../../lib/supabase/config')>()),
  authRedirect: (path: string) => 'http://localhost:5173' + path,
}))
vi.mock('./BotCheck', async () => {
  const { useEffect } = await import('react')
  return {
    default: function TestBotCheck({
      onToken,
    }: {
      onToken: (value: string) => void
    }) {
      useEffect(() => {
        onToken('synthetic-token')
      }, [onToken])
      return null
    },
  }
})
beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('crypto', webcrypto)
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: (_name: string, _options: unknown, callback: () => unknown) =>
        Promise.resolve().then(callback),
    },
  })
  flags.allowSignup = false
  flags.googleEnabled = false
  flags.captchaSiteKey = null
})
const sessionA = { user: { id: 'user-a' } } as Session
const sessionB = { user: { id: 'user-b' } } as Session
function mockClient(initial: Session | null = null) {
  let callback: (
    event: AuthChangeEvent,
    session: Session | null,
  ) => void = () => {}
  const unsubscribe = vi.fn()
  const auth = {
    onAuthStateChange: vi.fn((listener) => {
      callback = listener
      return { data: { subscription: { unsubscribe } } }
    }),
    getSession: vi
      .fn()
      .mockResolvedValue({ data: { session: initial }, error: null }),
    signInWithPassword: vi
      .fn()
      .mockResolvedValue({ data: { session: sessionA }, error: null }),
    verifyOtp: vi.fn().mockResolvedValue({
      data: { session: null },
      error: { message: 'invalid' },
    }),
    signUp: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
    resetPasswordForEmail: vi.fn().mockResolvedValue({ data: {}, error: null }),
    updateUser: vi.fn().mockResolvedValue({ data: {}, error: null }),
    mfa: {
      getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({
        data: { currentLevel: 'aal1', nextLevel: 'aal1' },
        error: null,
      }),
      listFactors: vi.fn().mockResolvedValue({
        data: {
          totp: [{ id: 'synthetic-totp', factor_type: 'totp' }],
          phone: [],
        },
        error: null,
      }),
      challengeAndVerify: vi.fn().mockResolvedValue({ data: {}, error: null }),
      challenge: vi.fn().mockResolvedValue({
        data: { id: 'synthetic-challenge' },
        error: null,
      }),
      verify: vi.fn().mockResolvedValue({ data: {}, error: null }),
    },
    signInWithOAuth: vi.fn().mockResolvedValue({ data: {}, error: null }),
    signOut: vi.fn().mockResolvedValue({ error: null }),
  }
  return {
    client: { auth } as unknown as SupabaseClient,
    auth,
    unsubscribe,
    emit: (event: AuthChangeEvent, session: Session | null) =>
      act(() => callback(event, session)),
  }
}
function form(
  mode: 'sign-in' | 'sign-up' | 'forgot-password' | 'reset-password',
  mock = mockClient(),
) {
  render(
    <MemoryRouter>
      <AuthProvider client={mock.client}>
        <Routes>
          <Route path="/" element={<AuthPage mode={mode} />} />
          <Route
            path="/auth/reset-password"
            element={<AuthPage key="reset" mode="reset-password" />}
          />
          <Route
            path="/account"
            element={<h1>Private account destination</h1>}
          />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
  return mock
}
function StateProbe() {
  const { session, loading, recovery, error, signOut, beginSignIn } = useAuth()
  return (
    <>
      <p data-testid="session">
        {loading ? 'loading' : (session?.user.id ?? 'guest')}
      </p>
      <p>{recovery ? 'Recovery verified' : 'No recovery'}</p>
      <p role="status">{error}</p>
      <button onClick={() => void signOut()}>Leave account</button>
      <button onClick={beginSignIn}>Start another login</button>
    </>
  )
}
describe('auth foundation with mocked Supabase SDK (not live integration)', () => {
  it('keeps forms disabled when configuration is absent', () => {
    render(
      <MemoryRouter>
        <AuthProvider client={null}>
          <AuthPage mode="sign-in" />
        </AuthProvider>
      </MemoryRouter>,
    )
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled()
    expect(
      screen.getByText(/Account services are not configured/),
    ).toBeVisible()
  })
  it('blocks signup by default, including Google registration', async () => {
    const mock = form('sign-up')
    await waitFor(() => expect(mock.auth.getSession).toHaveBeenCalled())
    expect(
      screen.getByRole('button', { name: 'Create account' }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Continue with Google' }),
    ).toBeDisabled()
    expect(mock.auth.signUp).not.toHaveBeenCalled()
  })
  it('keeps signup closed when the build flag is open but the Turnstile site key is missing', async () => {
    flags.allowSignup = true
    flags.captchaSiteKey = null
    const mock = form('sign-up')
    await waitFor(() => expect(mock.auth.getSession).toHaveBeenCalled())
    expect(
      screen.getByRole('button', { name: 'Create account' }),
    ).toBeDisabled()
    expect(
      screen.getByText(/Registration is currently closed/),
    ).toBeVisible()
    expect(mock.auth.signUp).not.toHaveBeenCalled()
  })
  it('does not advertise closed registration from the sign-in page', async () => {
    form('sign-in')
    await waitFor(() =>
      expect(screen.getByLabelText('Email address')).toBeEnabled(),
    )
    expect(screen.queryByRole('link', { name: 'Create an account' })).toBeNull()
  })
  it('keeps the account link when signup and CAPTCHA are enabled', async () => {
    flags.allowSignup = true
    flags.captchaSiteKey = 'synthetic-site-key'
    form('sign-in')
    await waitFor(() =>
      expect(screen.getByLabelText('Email address')).toBeEnabled(),
    )
    expect(
      screen.getByRole('link', { name: 'Create an account' }),
    ).toHaveAttribute('href', '/auth/sign-up')
  })
  it('submits credentials to the SDK and navigates on success', async () => {
    const mock = form('sign-in')
    await waitFor(() =>
      expect(screen.getByLabelText('Email address')).toBeEnabled(),
    )
    await userEvent.type(
      screen.getByLabelText('Email address'),
      'test@example.test',
    )
    await userEvent.type(screen.getByLabelText('Password'), 'example-password')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(mock.auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'test@example.test',
      password: 'example-password',
    })
    expect(
      await screen.findByRole('heading', {
        name: 'Private account destination',
      }),
    ).toBeVisible()
  })
  it('does not expose provider errors or account existence', async () => {
    const mock = mockClient()
    mock.auth.signInWithPassword.mockResolvedValue({
      error: { message: 'secret-provider-message user exists' },
    })
    form('sign-in', mock)
    await waitFor(() =>
      expect(screen.getByLabelText('Email address')).toBeEnabled(),
    )
    await userEvent.type(
      screen.getByLabelText('Email address'),
      'test@example.test',
    )
    await userEvent.type(screen.getByLabelText('Password'), 'example-password')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Unable to sign in')
    expect(
      screen.queryByText(/secret-provider-message/),
    ).not.toBeInTheDocument()
  })
  it('distinguishes rejected security verification without exposing provider details', async () => {
    const mock = mockClient()
    mock.auth.signInWithPassword.mockResolvedValue({
      error: { code: 'captcha_failed', message: 'private provider details' },
    })
    form('sign-in', mock)
    await waitFor(() =>
      expect(screen.getByLabelText('Email address')).toBeEnabled(),
    )
    await userEvent.type(
      screen.getByLabelText('Email address'),
      'test@example.test',
    )
    await userEvent.type(screen.getByLabelText('Password'), 'example-password')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Security verification was rejected',
    )
    expect(screen.getByRole('alert')).not.toHaveTextContent(
      'private provider details',
    )
    expect(screen.queryByText(/Unable to sign in/)).not.toBeInTheDocument()
  })
  it('keeps an unconfigured Google provider disabled without blocking password login', async () => {
    const mock = form('sign-in')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled(),
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Continue with Google' }),
    )
    expect(mock.auth.signInWithOAuth).not.toHaveBeenCalled()
    expect(screen.getByText(/Google sign-in is being prepared/)).toBeVisible()
  })
  it('requests only login scopes and an exact OAuth callback', async () => {
    flags.googleEnabled = true
    const mock = form('sign-in')
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Continue with Google' }),
      ).toBeEnabled(),
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Continue with Google' }),
    )
    flags.googleEnabled = false
    expect(mock.auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: {
        redirectTo: 'http://localhost:5173/auth/callback',
        scopes: 'openid email profile',
      },
    })
  })
  it('gives a neutral recovery response', async () => {
    const mock = form('forgot-password')
    await waitFor(() =>
      expect(screen.getByLabelText('Email address')).toBeEnabled(),
    )
    await userEvent.type(
      screen.getByLabelText('Email address'),
      'test@example.test',
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Send recovery link' }),
    )
    expect(mock.auth.resetPasswordForEmail).toHaveBeenCalledWith(
      'test@example.test',
      { redirectTo: 'http://localhost:5173/auth/reset-password' },
    )
    expect(
      await screen.findByRole('form', { name: 'Verify password recovery' }),
    ).toBeVisible()
    expect(screen.getByLabelText('Recovery email')).toHaveValue(
      'test@example.test',
    )
    expect(screen.getByLabelText('New password')).toBeDisabled()
    expect(screen.getByText(/If this address can receive/)).toBeVisible()
  })
  it('requires a verified recovery event, not just an existing session', async () => {
    const mock = form('reset-password', mockClient(sessionA))
    await waitFor(() =>
      expect(
        screen.queryByText('Restoring your session…'),
      ).not.toBeInTheDocument(),
    )
    expect(
      screen.getByRole('button', { name: 'Update password' }),
    ).toBeDisabled()
    mock.emit('PASSWORD_RECOVERY', sessionA)
    await userEvent.type(
      screen.getByLabelText('New password'),
      'new-example-password',
    )
    await userEvent.type(
      screen.getByLabelText('Confirm password'),
      'new-example-password',
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Update password' }),
    )
    expect(mock.auth.updateUser).toHaveBeenCalledWith({
      password: 'new-example-password',
    })
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your password was updated',
    )
  })
  it('requires the enrolled MFA factor before retrying a recovery password update', async () => {
    const mock = form('reset-password', mockClient(sessionA))
    await waitFor(() =>
      expect(
        screen.queryByText('Restoring your session…'),
      ).not.toBeInTheDocument(),
    )
    mock.emit('PASSWORD_RECOVERY', sessionA)
    await userEvent.type(
      screen.getByLabelText('New password'),
      'new-example-password',
    )
    await userEvent.type(
      screen.getByLabelText('Confirm password'),
      'new-example-password',
    )
    vi.mocked(mock.auth.updateUser).mockResolvedValueOnce({
      data: { user: null },
      error: { code: 'insufficient_aal', message: 'provider detail' },
    })
    await userEvent.click(
      screen.getByRole('button', { name: 'Update password' }),
    )
    expect(await screen.findByLabelText('Authenticator code')).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Verify and update password' }),
    ).toBeEnabled()
    await userEvent.type(screen.getByLabelText('Authenticator code'), '123456')
    await userEvent.click(
      screen.getByRole('button', { name: 'Verify and update password' }),
    )
    expect(mock.auth.mfa.challengeAndVerify).toHaveBeenCalledWith({
      factorId: 'synthetic-totp',
      code: '123456',
    })
    expect(mock.auth.updateUser).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your password was updated',
    )
  })
  it.each([
    ['same_password', /different from your current password/],
    ['weak_password', /stronger, unique password/],
    ['session_expired', /recovery session expired/],
  ])('gives actionable reset feedback for %s', async (code, message) => {
    const mock = form('reset-password', mockClient(sessionA))
    vi.mocked(mock.auth.updateUser).mockResolvedValueOnce({
      data: { user: null },
      error: { code, message: 'provider details must stay private' },
    })
    await waitFor(() =>
      expect(
        screen.queryByText('Restoring your session…'),
      ).not.toBeInTheDocument(),
    )
    mock.emit('PASSWORD_RECOVERY', sessionA)
    await userEvent.type(
      screen.getByLabelText('New password'),
      'new-example-password',
    )
    await userEvent.type(
      screen.getByLabelText('Confirm password'),
      'new-example-password',
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Update password' }),
    )
    expect(screen.getByText(message)).toBeVisible()
    expect(
      screen.queryByText('provider details must stay private'),
    ).not.toBeInTheDocument()
  })
  it('does not unlock password changes for an invalid recovery code', async () => {
    const mock = form('reset-password')
    await waitFor(() =>
      expect(screen.getByLabelText('Recovery email')).toBeEnabled(),
    )
    await userEvent.type(
      screen.getByLabelText('Recovery email'),
      'test@example.test',
    )
    await userEvent.type(screen.getByLabelText('Recovery code'), '123456')
    await userEvent.click(
      screen.getByRole('button', { name: 'Verify recovery code' }),
    )
    expect(mock.auth.verifyOtp).toHaveBeenCalledWith({
      email: 'test@example.test',
      token: '123456',
      type: 'recovery',
    })
    expect(
      screen.getByRole('button', { name: 'Update password' }),
    ).toBeDisabled()
    expect(mock.auth.updateUser).not.toHaveBeenCalled()
  })
  it('opens an account chooser for Google registration without adding broader scopes', async () => {
    flags.allowSignup = true
    flags.googleEnabled = true
    flags.captchaSiteKey = 'synthetic-site-key'
    try {
      const mock = form('sign-up')
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Continue with Google' }),
        ).toBeEnabled(),
      )
      await userEvent.click(
        screen.getByRole('button', { name: 'Continue with Google' }),
      )
      expect(mock.auth.signInWithOAuth).toHaveBeenCalledWith({
        provider: 'google',
        options: {
          redirectTo: 'http://localhost:5173/auth/callback',
          scopes: 'openid email profile',
          queryParams: { prompt: 'select_account' },
        },
      })
    } finally {
      flags.allowSignup = false
      flags.googleEnabled = false
      flags.captchaSiteKey = null
    }
  })
  it('uses neutral signup confirmation even for obfuscated duplicate accounts', async () => {
    flags.allowSignup = true
    flags.captchaSiteKey = 'synthetic-site-key'
    try {
      const mock = form('sign-up')
      await waitFor(() =>
        expect(screen.getByLabelText('Email address')).toBeEnabled(),
      )
      await userEvent.type(
        screen.getByLabelText('Email address'),
        'test@example.test',
      )
      await userEvent.type(
        screen.getByLabelText('Password'),
        'new-example-password',
      )
      await userEvent.type(
        screen.getByLabelText('Confirm password'),
        'new-example-password',
      )
      await userEvent.click(
        screen.getByRole('button', { name: 'Create account' }),
      )
      expect(mock.auth.signUp).toHaveBeenCalledWith({
        email: 'test@example.test',
        password: 'new-example-password',
        options: {
          emailRedirectTo: 'http://localhost:5173/auth/callback',
          captchaToken: 'synthetic-token',
        },
      })
      expect(screen.getByRole('status')).toHaveTextContent(
        'If registration is available',
      )
    } finally {
      flags.allowSignup = false
      flags.captchaSiteKey = null
    }
  })
  it('offers a private guest copy during signup and preserves the browser original', async () => {
    flags.allowSignup = true
    flags.captchaSiteKey = 'synthetic-site-key'
    const localId = 'b7000000-0000-4000-8000-000000000001'
    expect(
      await saveDeviceDraft(
        { ...newDraft(), title: 'Local story', body: 'Still local' },
        localId,
      ),
    ).toBe(true)
    const mock = mockClient()
    mock.auth.signUp.mockResolvedValue({
      data: {
        user: { id: 'new-account-a' },
        session: null,
      },
      error: null,
    } as never)
    form('sign-up', mock)
    await waitFor(() =>
      expect(
        screen.getByRole('radio', { name: 'Copy my journal to the new account' }),
      ).toBeEnabled(),
    )
    await userEvent.type(
      screen.getByLabelText('Email address'),
      'new@example.test',
    )
    await userEvent.type(screen.getByLabelText('Password'), 'new-example-password')
    await userEvent.type(
      screen.getByLabelText('Confirm password'),
      'new-example-password',
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Create account & copy 1 entry' }),
    )
    await waitFor(() => expect(mock.auth.signUp).toHaveBeenCalled())
    const options = mock.auth.signUp.mock.calls[0][0].options
    expect(options.data?.deardaily_guest_journal).toMatchObject({
      decision: 'copy',
    })
    expect(typeof options.data?.deardaily_guest_journal.source_id).toBe('string')
    expect(getDeviceDraftStorageSnapshot().drafts[0]).toMatchObject({
      id: localId,
      title: 'Local story',
      body: 'Still local',
    })
    expect(localStorage.getItem('deardaily.guest-journal-copy.pending.v1')).toContain(
      'new-account-a',
    )
  })
  it('restores a session, switches identities and unsubscribes on unmount', async () => {
    const mock = mockClient(sessionA)
    const view = render(
      <AuthProvider client={mock.client}>
        <StateProbe />
      </AuthProvider>,
    )
    expect(screen.getByTestId('session')).toHaveTextContent('loading')
    await waitFor(() =>
      expect(screen.getByTestId('session')).toHaveTextContent('user-a'),
    )
    mock.emit('SIGNED_IN', sessionB)
    expect(screen.getByTestId('session')).toHaveTextContent('user-b')
    mock.emit('SIGNED_OUT', null)
    expect(screen.getByTestId('session')).toHaveTextContent('guest')
    view.unmount()
    expect(mock.unsubscribe).toHaveBeenCalledOnce()
  })
  it('ignores a stale session restore after sign-out', async () => {
    const mock = mockClient()
    let resolve!: (value: unknown) => void
    mock.auth.getSession.mockReturnValue(
      new Promise((done) => {
        resolve = done
      }),
    )
    render(
      <AuthProvider client={mock.client}>
        <StateProbe />
      </AuthProvider>,
    )
    mock.emit('SIGNED_OUT', null)
    await act(async () => {
      resolve({ data: { session: sessionA }, error: null })
    })
    expect(screen.getByTestId('session')).toHaveTextContent('guest')
  })
  it('clears visible account state immediately when signing out fails', async () => {
    const mock = mockClient(sessionA)
    mock.auth.signOut.mockResolvedValue({ error: new Error('Offline') })
    render(
      <AuthProvider client={mock.client}>
        <StateProbe />
      </AuthProvider>,
    )
    await waitFor(() =>
      expect(screen.getByTestId('session')).toHaveTextContent('user-a'),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Leave account' }))
    expect(screen.getByTestId('session')).toHaveTextContent('guest')
    expect(screen.getByRole('status')).toHaveTextContent(
      'Sign-out could not finish',
    )
  })
  it('keeps the account available for recovery-copy review before sign-out', async () => {
    const mock = mockClient(sessionA)
    const ownKey = recoveryStorageKey('user-a', 'synthetic-entry')
    const otherKey = recoveryStorageKey('user-b', 'synthetic-entry')
    localStorage.setItem(ownKey, '{"draft":{"body":"Disposable writing"}}')
    localStorage.setItem(otherKey, '{"draft":{"body":"Other disposable writing"}}')
    try {
      render(
        <MemoryRouter>
          <AuthProvider client={mock.client}>
            <StateProbe />
            <AuthStatus />
          </AuthProvider>
        </MemoryRouter>,
      )
      await waitFor(() =>
        expect(screen.getByTestId('session')).toHaveTextContent('user-a'),
      )
      await userEvent.click(screen.getByRole('button', { name: 'Leave account' }))
      expect(mock.auth.signOut).not.toHaveBeenCalled()
      expect(screen.getByTestId('session')).toHaveTextContent('user-a')
      expect(screen.getByRole('link', { name: 'Review recovery copies' }))
        .toHaveAttribute('href', '/account/privacy')

      localStorage.removeItem(ownKey)
      await userEvent.click(screen.getByRole('button', { name: 'Leave account' }))
      await waitFor(() => expect(mock.auth.signOut).toHaveBeenCalledOnce())
      expect(localStorage.getItem(otherKey)).not.toBeNull()
    } finally {
      localStorage.removeItem(ownKey)
      localStorage.removeItem(otherKey)
    }
  })
  it.each(['success', 'failure'])(
    'ignores stale sign-out %s after a newer login',
    async (outcome) => {
      const mock = mockClient(sessionA)
      let complete!: (value: { error: Error | null }) => void
      mock.auth.signOut.mockReturnValue(
        new Promise((resolve) => {
          complete = resolve
        }),
      )
      render(
        <AuthProvider client={mock.client}>
          <StateProbe />
        </AuthProvider>,
      )
      await waitFor(() =>
        expect(screen.getByTestId('session')).toHaveTextContent('user-a'),
      )
      await userEvent.click(
        screen.getByRole('button', { name: 'Leave account' }),
      )
      await userEvent.click(
        screen.getByRole('button', { name: 'Start another login' }),
      )
      mock.emit('SIGNED_IN', sessionB)
      await act(async () => {
        complete({ error: outcome === 'failure' ? new Error('Offline') : null })
      })
      expect(screen.getByTestId('session')).toHaveTextContent('user-b')
      expect(screen.getByRole('status')).toBeEmptyDOMElement()
    },
  )
  it('ignores refresh events after a failed sign-out', async () => {
    const mock = mockClient(sessionA)
    mock.auth.signOut.mockResolvedValue({ error: new Error('Offline') })
    render(
      <AuthProvider client={mock.client}>
        <StateProbe />
      </AuthProvider>,
    )
    await waitFor(() =>
      expect(screen.getByTestId('session')).toHaveTextContent('user-a'),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Leave account' }))
    mock.emit('TOKEN_REFRESHED', sessionA)
    expect(screen.getByTestId('session')).toHaveTextContent('guest')
    expect(screen.getByRole('status')).toHaveTextContent(
      'Sign-out could not finish',
    )
  })
  it('never renders protected data while loading or signed out', async () => {
    const mock = mockClient()
    render(
      <MemoryRouter initialEntries={['/account']}>
        <AuthProvider client={mock.client}>
          <Routes>
            <Route
              path="/account"
              element={
                <RequireAccount>
                  <p>Secret account content</p>
                </RequireAccount>
              }
            />
            <Route path="/auth/sign-in" element={<p>Sign in destination</p>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )
    expect(screen.queryByText('Secret account content')).not.toBeInTheDocument()
    await screen.findByText('Sign in destination')
    expect(screen.queryByText('Secret account content')).not.toBeInTheDocument()
  })
  it('returns to the local journal after a signed-in account session ends', async () => {
    const mock = mockClient(sessionA)
    render(
      <MemoryRouter initialEntries={['/account']}>
        <AuthProvider client={mock.client}>
          <Routes>
            <Route path="/" element={<p>Local guest workspace</p>} />
            <Route
              path="/account"
              element={
                <RequireAccount>
                  <p>Private account destination</p>
                </RequireAccount>
              }
            />
            <Route path="/auth/sign-in" element={<p>Sign in destination</p>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )
    await screen.findByText('Private account destination')
    act(() => mock.emit('SIGNED_OUT', null))
    await screen.findByText('Local guest workspace')
    expect(screen.queryByText('Private account destination')).not.toBeInTheDocument()
  })

  it('preserves an internal protected destination for an unauthenticated guest', async () => {
    function SignInLocation() {
      const location = useLocation()
      return <p>{location.search}</p>
    }
    const mock = mockClient()
    render(
      <MemoryRouter initialEntries={['/account/privacy?tab=exports']}>
        <AuthProvider client={mock.client}>
          <Routes>
            <Route
              path="/account/privacy"
              element={
                <RequireAccount>
                  <p>Private account destination</p>
                </RequireAccount>
              }
            />
            <Route path="/auth/sign-in" element={<SignInLocation />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )
    expect(
      await screen.findByText(
        '?next=%2Faccount%2Fprivacy%3Ftab%3Dexports',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText('Private account destination')).not.toBeInTheDocument()
  })

})
