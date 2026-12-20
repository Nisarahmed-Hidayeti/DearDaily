import { describe, expect, it } from 'vitest'
import { authRedirect, readAuthConfig, safeNext } from './config'
const valid = {
  VITE_SUPABASE_URL: 'https://dev-project.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example_key_for_testing_only',
}
describe('authentication configuration and redirect boundaries', () => {
  it('accepts a publishable development key and defaults registration closed', () => {
    expect(readAuthConfig(valid)).toMatchObject({
      allowSignup: false,
      googleEnabled: false,
    })
  })
  it('enables Google only with an explicit flag, independently of signup', () => {
    expect(
      readAuthConfig({ ...valid, VITE_ENABLE_GOOGLE_AUTH: 'true' }),
    ).toMatchObject({ googleEnabled: true, allowSignup: false })
    expect(
      readAuthConfig({ ...valid, VITE_ENABLE_GOOGLE_AUTH: true }),
    ).toMatchObject({ googleEnabled: false })
  })
  it.each(['deploy-preview', 'branch-deploy'])(
    'never initializes the production client for Netlify %s builds',
    (context) => {
      expect(
        readAuthConfig({ ...valid, VITE_NETLIFY_CONTEXT: context }),
      ).toBeNull()
    },
  )
  it('keeps production and local configuration available', () => {
    expect(
      readAuthConfig({ ...valid, VITE_NETLIFY_CONTEXT: 'production' }),
    ).not.toBeNull()
    expect(
      readAuthConfig({
        VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
        VITE_SUPABASE_PUBLISHABLE_KEY: valid.VITE_SUPABASE_PUBLISHABLE_KEY,
        VITE_NETLIFY_CONTEXT: 'dev',
      }),
    ).not.toBeNull()
    expect(
      readAuthConfig({
        VITE_SUPABASE_URL: 'http://127.0.0.1:55431',
        VITE_SUPABASE_PUBLISHABLE_KEY: valid.VITE_SUPABASE_PUBLISHABLE_KEY,
        VITE_NETLIFY_CONTEXT: 'dev',
      }),
    ).not.toBeNull()
  })
  it.each([
    {},
    { ...valid, VITE_SUPABASE_URL: 'https://evil.example' },
    { ...valid, VITE_SUPABASE_URL: 'http://dev-project.supabase.co' },
    { ...valid, VITE_SUPABASE_URL: 'http://192.168.1.10:55431' },
    { ...valid, VITE_SUPABASE_URL: 'http://127.0.0.1' },
    {
      ...valid,
      VITE_SUPABASE_URL: 'https://user:password@dev-project.supabase.co',
    },
    { ...valid, VITE_SUPABASE_URL: 'https://dev-project.supabase.co/path' },
    { ...valid, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_never_allowed' },
    { ...valid, VITE_SUPABASE_PUBLISHABLE_KEY: 'eyJlegacy_or_privileged_jwt' },
  ])('rejects missing, malformed or privileged configuration %#', (env) => {
    expect(readAuthConfig(env)).toBeNull()
  })
  it('accepts only exact approved callback origins', () => {
    expect(
      authRedirect('/auth/callback', 'https://deardailyy.netlify.app'),
    ).toBe('https://deardailyy.netlify.app/auth/callback')
    expect(() =>
      authRedirect('/auth/callback', 'https://attacker.netlify.app'),
    ).toThrow()
    expect(() =>
      authRedirect(
        '/auth/callback',
        'https://deardailyy.netlify.app.evil.example',
      ),
    ).toThrow()
  })
  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/account?next=https://evil.example',
    'javascript:alert(1)',
    null,
  ])('never follows untrusted next parameter %s', (next) => {
    expect(safeNext(next)).toBe('/account')
  })
  it('returns to an exact published story UUID after sign-in', () => {
    const path = '/explore/published/a1000000-0000-4000-8000-000000000001'
    expect(safeNext(path)).toBe(path)
  })
  it.each([
    '/explore/published/not-a-uuid',
    '/explore/published/a1000000-0000-4000-8000-000000000001?next=https://evil.example',
    '/explore/published/a1000000-0000-4000-8000-000000000001/extra',
    '/explore/published/a1000000-0000-4000-8000-000000000001/../account',
  ])('rejects malformed published-story return path %s', (path) => {
    expect(safeNext(path)).toBe('/account')
  })
})

it('uses the official domain for web authentication redirects', () => {
  expect(authRedirect('/auth/callback', 'https://deardaily.blog')).toBe(
    'https://deardaily.blog/auth/callback',
  )
  expect(authRedirect('/auth/reset-password', 'https://deardaily.blog')).toBe(
    'https://deardaily.blog/auth/reset-password',
  )
})
