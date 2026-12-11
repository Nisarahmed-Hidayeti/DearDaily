/* global URL, console */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const config = await readFile(
  new URL('../netlify.toml', import.meta.url),
  'utf8',
)

assert.match(
  config,
  /for\s*=\s*"\/\*"[\s\S]*?\[headers\.values\][\s\S]*?Permissions-Policy\s*=\s*"camera=\(\), geolocation=\(\), microphone=\(self\)"/,
  'Global browser permissions must deny unused camera/location and allow same-origin microphone recording',
)
const csp = config.match(
  /Content-Security-Policy-Report-Only\s*=\s*"([^"]+)"/,
)?.[1]
assert.ok(
  csp,
  'Start CSP in report-only mode while existing integrations are verified',
)
assert.match(csp, /object-src 'none'/)
assert.match(csp, /base-uri 'self'/)
assert.match(csp, /frame-ancestors 'none'/)
assert.match(csp, /https:\/\/\*\.supabase\.co/)
assert.doesNotMatch(
  csp,
  /unsafe-eval|script-src[^;]*unsafe-inline|\*\s*(?:;|$)/,
)
assert.doesNotMatch(
  config,
  /Content-Security-Policy\s*=/,
  'Do not enforce CSP until compatibility checks pass',
)
assert.match(
  config,
  /\[build\.environment\][\s\S]*?VITE_ALLOW_SIGNUP\s*=\s*"false"/,
  'Non-production Netlify builds must keep registration closed',
)
assert.match(
  config,
  /\[context\.production\.environment\][\s\S]*?VITE_ALLOW_SIGNUP\s*=\s*"true"/,
  'The production build must expose the public signup flow',
)

console.log('PASS Netlify browser permissions policy')
console.log('PASS restrictive CSP report-only policy')
console.log('PASS production-only registration UI configuration')
