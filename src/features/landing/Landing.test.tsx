import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import Landing from './Landing'
const state = vi.hoisted(() => ({
  session: null as object | null,
  loading: false,
  signupAvailable: false,
}))
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => state }))
vi.mock('../../lib/supabase/client', () => ({
  authConfig: {
    get allowSignup() {
      return state.signupAvailable
    },
    get captchaSiteKey() {
      return state.signupAvailable ? 'test-site-key' : null
    },
  },
}))
function show() {
  render(
    <MemoryRouter>
      <Landing />
    </MemoryRouter>,
  )
}
it('makes guest writing the primary action and keeps sign-in available', () => {
  state.session = null
  state.loading = false
  state.signupAvailable = false
  show()
  expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
    'href',
    '/auth/sign-in',
  )
  expect(screen.getByRole('link', { name: 'Start writing' })).toHaveAttribute(
    'href',
    '/app/write',
  )
  expect(screen.queryByRole('link', { name: 'Get started' })).toBeNull()
})
it('shows account creation only when signup and its CAPTCHA are available', () => {
  state.session = null
  state.loading = false
  state.signupAvailable = true
  show()
  expect(screen.getByRole('link', { name: 'Get started' })).toHaveAttribute(
    'href',
    '/auth/sign-up',
  )
})
it('shows the account and real journal for a signed-in reader', () => {
  state.session = {}
  state.loading = false
  show()
  expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull()
  expect(screen.getByRole('link', { name: 'Your account' })).toHaveAttribute(
    'href',
    '/account',
  )
  expect(
    screen.getByRole('link', { name: 'Continue writing' }),
  ).toHaveAttribute('href', '/app/write')
  expect(screen.queryByText('Try the demo')).toBeNull()
})
it('does not flash signed-out navigation while restoring a session', () => {
  state.session = null
  state.loading = true
  show()
  expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull()
  expect(screen.getByRole('status')).toHaveTextContent('Restoring')
})
