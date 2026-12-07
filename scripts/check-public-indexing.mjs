/* global AbortSignal, console, fetch, process, URL */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const origin = new URL(process.argv[2] ?? 'https://deardaily.blog')
const production = 'https://deardaily.blog'
const request = (path) =>
  fetch(new URL(path, origin), { signal: AbortSignal.timeout(15000) })

const sitemap = await request('/sitemap.xml')
assert.equal(sitemap.status, 200)
const urls = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(
  ([, url]) => url,
)
const sourceSitemap = await readFile(
  new URL('../public/sitemap.xml', import.meta.url),
  'utf8',
)
const expectedUrls = [...sourceSitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
  ([, url]) => url,
)
assert.ok(
  expectedUrls.length > 0,
  'The source sitemap must list canonical public URLs',
)
assert.deepEqual(
  urls,
  expectedUrls,
  'Hosted sitemap must match the canonical public URLs in the repository',
)

const robots = await request('/robots.txt')
assert.equal(robots.status, 200)
assert.match(
  await robots.text(),
  /Sitemap: https:\/\/deardaily\.blog\/sitemap\.xml/,
)

for (const path of [
  '/app',
  '/app/journal',
  '/app/write',
  '/account',
  '/account/privacy',
  '/auth/sign-in',
  '/moderation',
]) {
  const response = await request(path)
  assert.match(response.headers.get('x-robots-tag') ?? '', /\bnoindex\b/, path)
  console.log(`PASS noindex ${path}`)
}
const landing = await request('/')
assert.equal(landing.status, 200)
assert.match(await landing.text(), /property="og:title"/)
console.log(
  'PASS public sitemap, crawler discovery and landing sharing metadata',
)

const guide = await request('/journal-guide.html')
assert.equal(guide.status, 200)
const guideHtml = await guide.text()
assert.match(guideHtml, /<h1>How to start journaling<\/h1>/)
assert.match(
  guideHtml,
  /rel="canonical" href="https:\/\/deardaily\.blog\/journal-guide\.html"/,
)
assert.match(guideHtml, /href="\/app\/write"/)

for (const [path, type, title] of [
  ['/about.html', 'AboutPage', 'About DearDaily'],
  ['/journal-guide.html', 'Article', 'How to start journaling'],
]) {
  const response = await request(path)
  assert.equal(response.status, 200)
  if (origin.origin === production)
    assert.doesNotMatch(response.headers.get('x-robots-tag') ?? '', /noindex/i)
  const html = await response.text()
  assert.ok(html.includes('<h1>' + title + '</h1>'), path)
  assert.ok(html.includes('rel="canonical" href="' + production + path + '"'))
  assert.ok(
    html.includes('property="og:url" content="' + production + path + '"'),
  )
  const markup = html.match(
    /<script type="application\/ld\+json">([\s\S]+?)<\/script>/,
  )?.[1]
  assert.equal(JSON.parse(markup)['@type'], type)
  assert.ok(html.includes('href="/app/write"'), path)
  console.log('PASS static content and structured data', path)
}
