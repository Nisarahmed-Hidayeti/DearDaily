/* global AbortSignal, console, fetch, process, URL */
import assert from 'node:assert/strict'

const origin = new URL(process.argv[2] ?? 'https://deardaily.blog')
const production = 'https://deardaily.blog'
const request = (path) => fetch(new URL(path, origin), { signal: AbortSignal.timeout(15000) })

const sitemap = await request('/sitemap.xml')
assert.equal(sitemap.status, 200)
const urls = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url)
assert.deepEqual(urls, ['/', '/explore', '/privacy', '/terms', '/journal-guide.html'].map((path) => new URL(path, production).href))

const robots = await request('/robots.txt')
assert.equal(robots.status, 200)
assert.match(await robots.text(), /Sitemap: https:\/\/deardaily\.blog\/sitemap\.xml/)

for (const path of ['/app', '/app/journal', '/app/write', '/account', '/account/privacy', '/auth/sign-in', '/moderation']) {
  const response = await request(path)
  assert.match(response.headers.get('x-robots-tag') ?? '', /\bnoindex\b/, path)
  console.log(`PASS noindex ${path}`)
}
const landing = await request('/')
assert.equal(landing.status, 200)
assert.match(await landing.text(), /property="og:title"/)
console.log('PASS public sitemap, crawler discovery and landing sharing metadata')

const guide = await request('/journal-guide.html')
assert.equal(guide.status, 200)
const guideHtml = await guide.text()
assert.match(guideHtml, /<h1>How to start journaling<\/h1>/)
assert.match(guideHtml, /rel="canonical" href="https:\/\/deardaily\.blog\/journal-guide\.html"/)
assert.match(guideHtml, /href="\/app\/write"/)
