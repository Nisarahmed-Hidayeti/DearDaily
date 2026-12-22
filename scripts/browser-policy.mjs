/* global URL */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const config = await readFile(
  new URL('../netlify.toml', import.meta.url),
  'utf8',
)
const globalHeaders = config
  .split(/^\[\[headers\]\]/m)
  .slice(1)
  .filter((section) => /^\s*for\s*=\s*"\/\*"\s*$/m.test(section))
assert.equal(
  globalHeaders.length,
  1,
  'Expected one global Netlify header block',
)
const policies = [
  ...globalHeaders[0].matchAll(
    /^\s*Content-Security-Policy\s*=\s*"([^"]+)"\s*$/gim,
  ),
]
assert.equal(policies.length, 1, 'Expected one enforced global CSP')
export const browserPolicy = policies[0][1]

export function assertDocumentPolicy(response, expected = browserPolicy) {
  assert.equal(
    response?.headers()['content-security-policy'],
    expected,
    'The browser must receive the enforced policy on the document',
  )
}
