/* global URL */
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import console from 'node:console'

const files = await readdir('dist', { recursive: true })
for (const name of files.filter((n) => n.endsWith('.html'))) {
  const html = await readFile('dist/' + name, 'utf8')
  assert.doesNotMatch(html, /registration (?:is )?(?:currently )?closed/i, name)
  assert.doesNotMatch(html, /fonts\.(?:googleapis|gstatic)\.com/i, name)
}
assert.deepEqual(
  files.filter((n) =>
    /^assets\/.*(?:SecurityCheck|CommunityPreview|Workshop)-.*\.js$/.test(n),
  ),
  [],
)
const manifest = JSON.parse(await readFile('dist/manifest.webmanifest', 'utf8'))
const html = await readFile('dist/index.html', 'utf8')
assert.equal(
  manifest.theme_color,
  html.match(/name="theme-color" content="(#[0-9a-f]+)"/)?.[1],
)
assert.equal(manifest.background_color, manifest.theme_color)
const security = await readFile('dist/.well-known/security.txt', 'utf8')
assert.equal(
  security,
  await readFile('public/.well-known/security.txt', 'utf8'),
  'The built reporting file must preserve the source bytes',
)
assert.match(
  security,
  /^Contact: https:\/\/github.com\/Nisarahmed-Hidayeti\/DearDaily\/security\/advisories\/new$/m,
)
const expires = security.match(/^Expires: (.+)$/m)?.[1]
assert.match(
  expires ?? '',
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/,
)
assert.ok(Date.parse(expires ?? '') > Date.now())
assert.ok(Date.parse(expires ?? '') < Date.now() + 366 * 24 * 60 * 60 * 1000)
const redirects = (await readFile('netlify.toml', 'utf8'))
  .split('[[redirects]]')
  .slice(1)
for (const rule of redirects) {
  const from = rule.match(/^\s*from\s*=\s*"([^"]+)"/m)?.[1]
  if (!from) continue
  const path = from.startsWith('http') ? new URL(from).pathname : from
  const pattern = new RegExp(
    '^' + path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*') + '$',
  )
  const force = /^\s*force\s*=\s*true\s*$/m.test(rule)
  assert.ok(
    !force || !pattern.test('/.well-known/security.txt'),
    `A forced Netlify redirect must not shadow security.txt: ${from}`,
  )
}
console.log(
  'PASS built copy, local fonts, dev chunks, manifest and preserved security.txt; no forced redirect shadows it',
)
