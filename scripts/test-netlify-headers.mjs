/* global URL, console */
import { browserPolicy as csp } from './browser-policy.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const config = await readFile(
  new URL('../netlify.toml', import.meta.url),
  'utf8',
)
const homepage = await readFile(new URL('../index.html', import.meta.url), 'utf8')
const bootRoute = await readFile(
  new URL('../public/boot-route.js', import.meta.url),
  'utf8',
)

assert.match(
  config,
  /for\s*=\s*"\/\*"[\s\S]*?\[headers\.values\][\s\S]*?Permissions-Policy\s*=\s*"camera=\(\), geolocation=\(\), microphone=\(self\)"/,
  'Global browser permissions must deny unused camera/location and allow same-origin microphone recording',
)
assert.match(csp, /object-src 'none'/)
assert.match(csp, /base-uri 'self'/)
assert.match(csp, /frame-ancestors 'none'/)
assert.match(csp, /default-src 'self'/)
assert.match(csp, /form-action 'self'/)
assert.match(csp, /https:\/\/\*\.supabase\.co/)
assert.match(csp, /script-src[^;]*'wasm-unsafe-eval'/)
assert.match(csp, /style-src 'self' 'unsafe-inline'/)
assert.match(csp, /img-src 'self' data: blob:/)
assert.match(csp, /connect-src 'self'/)
assert.match(csp, /frame-src https:\/\/challenges\.cloudflare\.com/)
assert.match(csp, /worker-src 'self' blob:/)
assert.doesNotMatch(
  csp,
  /(?:^|[\s;'])unsafe-eval(?:[\s;']|$)|script-src[^;]*unsafe-inline|https:\/\/\*(?:[\x2f;\s]|$)|\*\s*(?:;|$)/,
)
assert.match(
  homepage,
  /<script src="\/boot-route\.js"><\/script>/,
  'First-paint route selection must use a same-origin script permitted by CSP',
)
assert.match(
  bootRoute,
  /location\.pathname\.startsWith\('\/explore'\)/,
  'The boot script selects the Explore first-paint loader from the current route',
)
assert.doesNotMatch(
  config,
  /Content-Security-Policy-Report-Only\s*=/,
  'Do not leave a weaker parallel report-only policy behind',
)
assert.match(
  config,
  /from\s*=\s*"\/app-shell\.html"[\s\S]*?to\s*=\s*"\/404\.html"[\s\S]*?status\s*=\s*404[\s\S]*?force\s*=\s*true/,
  'Missing SPA records must use the forced HTTP 404 sentinel',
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
console.log('PASS enforced resource policy and narrow external allowlist')
console.log('PASS first-paint loader routing stays within the strict CSP')
console.log('PASS production-only registration UI configuration')
