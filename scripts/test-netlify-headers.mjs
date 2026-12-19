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
const baseline = config.match(
  /(?:^|\n)\s*Content-Security-Policy\s*=\s*"([^"]+)"/,
 )?.[1]
assert.ok(baseline, 'Deploy a tested narrow enforcing CSP baseline')
assert.match(baseline, /base-uri 'self'/)
assert.match(baseline, /object-src 'none'/)
assert.match(baseline, /form-action 'self'/)
assert.match(baseline, /frame-ancestors 'none'/)
assert.doesNotMatch(
  baseline,
  /(?:default-src|script-src|style-src|img-src|connect-src|frame-src)\s/,
  'Keep resource policy in report-only until integration coverage is complete',
)
assert.match(
  config,
  /Content-Security-Policy-Report-Only\s*=/,
  'Keep the stricter CSP in report-only mode while integrations are verified',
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
console.log('PASS narrow enforcing CSP baseline')
console.log('PASS restrictive CSP report-only policy')
console.log('PASS production-only registration UI configuration')
