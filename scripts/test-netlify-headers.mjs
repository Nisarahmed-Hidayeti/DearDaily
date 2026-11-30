/* global URL, console */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const config = await readFile(new URL('../netlify.toml', import.meta.url), 'utf8')

assert.match(
  config,
  /for\s*=\s*"\/\*"[\s\S]*?\[headers\.values\][\s\S]*?Permissions-Policy\s*=\s*"camera=\(\), geolocation=\(\), microphone=\(self\)"/,
  'Global browser permissions must deny unused camera/location and allow same-origin microphone recording',
)
assert.match(
  config,
  /\[build\.environment\][\s\S]*?VITE_ALLOW_SIGNUP\s*=\s*"false"/,
  'Every Netlify deploy context must present registration as closed until explicitly reopened',
)

console.log('PASS Netlify browser permissions policy')
console.log('PASS closed registration UI configuration')
