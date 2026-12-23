import { describe, expect, it } from 'vitest'
import {
  hostedFixturePreflightFailure,
  hostedTestSignInCredentials,
  hostedTestSignInFailure,
} from './hostedTestLogin'

describe('development hosted-test login', () => {
  it('passes a Turnstile token to Supabase without changing ordinary credentials', () => {
    expect(
      hostedTestSignInCredentials('test@example.invalid', 'synthetic', 'token'),
    ).toEqual({
      email: 'test@example.invalid',
      password: 'synthetic',
      options: { captchaToken: 'token' },
    })
  })

  it('omits CAPTCHA options only when no site token is configured', () => {
    expect(
      hostedTestSignInCredentials('test@example.invalid', 'synthetic', ''),
    ).toEqual({ email: 'test@example.invalid', password: 'synthetic' })
  })

  it('shows safe guidance for known provider rejection codes only', () => {
    expect(hostedTestSignInFailure('captcha_failed')).toContain('CAPTCHA')
    expect(hostedTestSignInFailure('email_not_confirmed')).toContain(
      'not confirmed',
    )
    expect(hostedTestSignInFailure('invalid_credentials')).toContain(
      'Sign-in failed',
    )
    expect(hostedTestSignInFailure('unknown-provider-code')).toBe(
      'Sign-in failed. Use a confirmed, distinct test account and complete its CAPTCHA challenge.',
    )
  })

  it('explains why fixture preflight stopped without exposing account data', () => {
    expect(hostedFixturePreflightFailure('A', 'user_settings', 'existing-row'))
      .toBe('User A: existing user_settings data was found; no test rows were written.')
    expect(hostedFixturePreflightFailure('B', 'profiles', 'query-error')).toBe(
      'User B: could not safely check profiles; no test rows were written.',
    )
  })
})
