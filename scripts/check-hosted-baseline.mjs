/* global process, console, URL, fetch, AbortSignal */
import assert from 'node:assert/strict'

const site = new URL(process.argv[2] ?? 'https://deardaily.blog')
const expectedRevision = process.argv[3]
if (expectedRevision !== undefined) assert.match(expectedRevision, /^[a-f0-9]{40}$/)
assert.equal(site.protocol, 'https:')
assert.equal(site.href, site.origin + '/')
const get = (path) => fetch(new URL(path, site), {
  redirect: 'manual',
  signal: AbortSignal.timeout(15000),
})

const routes = ['/', '/auth/sign-in', '/app', '/app/journal', '/app/write',
  '/app/published', '/explore', '/account/public-profile', '/app/settings',
  '/account/privacy', '/privacy', '/terms']
const html = await Promise.all(routes.map(async (path) => {
  const response = await get(path)
  assert.equal(response.status, 200, `Expected DearDaily shell at ${path}`)
  assert.match(response.headers.get('content-type') ?? '', /^text\/html/)
  if (path === '/') {
    assert.match(
      response.headers.get('permissions-policy') ?? '',
      /camera=\(\),\s*geolocation=\(\),\s*microphone=\(self\)/i,
      'Expected camera and geolocation disabled, with microphone limited to this origin',
    )
  }
  const body = await response.text()
  assert.match(body, /<title[^>]*>[^<]*DearDaily[^<]*<\/title>/i)
  console.log('PASS HTTP shell', path)
  return body
}))
if (expectedRevision) {
  const revision = /<meta name="deardaily-revision" content="([a-f0-9]{40})"/.exec(html[0])?.[1]
  assert.equal(revision, expectedRevision, 'The hosted HTML revision must match the intended commit')
  console.log('PASS deployed revision', revision)
}
const assets = [...new Set([
  ...[...html[0].matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]),
  '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png',
  '/brand/deardaily-64.png', '/brand/deardaily-maskable-512.png',
  '/brand/deardaily-16.png', '/brand/deardaily-32.png',
  '/brand/deardaily-48.png', '/brand/deardaily-64.png',
  '/brand/deardaily-96.png', '/brand/deardaily-180.png',
  '/brand/deardaily-192.png', '/brand/deardaily-256.png',
  '/brand/deardaily-512.png', '/brand/deardaily-1024.png',
  '/brand/deardaily-2048.png',
  '/favicon.ico', '/favicon.svg', '/social/deardaily-social-1200x630.png',
  '/offline.html', '/sw.js',
])]
const expectedTypes = new Map([
  ['/manifest.webmanifest', /^application\/(?:manifest\+json|json)/],
  ['/favicon.ico', /^image\/(?:x-icon|vnd\.microsoft\.icon)/],
  ['/favicon.svg', /^image\/svg\+xml/],
  ['/social/deardaily-social-1200x630.png', /^image\/png/],
])
assert(assets.some((path) => path.endsWith('.js')), 'Missing application entry script')
await Promise.all(assets.map(async (path) => {
  const response = await get(path)
  assert.equal(response.status, 200, `Asset unavailable: ${path}`)
  if (path !== '/offline.html')
    assert.doesNotMatch(response.headers.get('content-type') ?? '', /^text\/html/, `Unexpected SPA fallback for ${path}`)
  if (path === '/sw.js')
    assert.match(response.headers.get('cache-control') ?? '', /no-cache/)
  const expectedType = expectedTypes.get(path)
  if (expectedType)
    assert.match(response.headers.get('content-type') ?? '', expectedType, `Unexpected content type for ${path}`)
  await response.body?.cancel()
}))
console.log(`PASS ${assets.length} linked and offline assets`)
