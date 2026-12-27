/* global console */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import indexNowPlugin, { createIndexNowRequest, publicUrlsForChangedFiles } from '../netlify/plugins/indexnow/index.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (file) => readFile(path.join(root, file), 'utf8')
const sitemap = await read('public/sitemap.xml')
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, value]) => value)
assert.equal(new Set(urls).size, urls.length, 'sitemap URLs must be unique')
assert.ok(urls.every((url) => url.startsWith('https://deardaily.blog/')), 'sitemap must use the canonical host')
assert.ok(!urls.some((url) => /\/app|\/auth|\/account|\/dev|\/offline-app|\/u\//.test(url)), 'private routes must not be in sitemap')

const pages = [
  ['index.html', 'https://deardaily.blog/', 'DearDaily — Free Online Journal & Diary'],
  ['public/online-journal.html', 'https://deardaily.blog/online-journal', 'Online Journal'],
  ['public/journal-prompts.html', 'https://deardaily.blog/journal-prompts', 'Journal Prompts'],
  ['public/journal-entry-examples.html', 'https://deardaily.blog/journal-entry-examples', 'Journal Entry Examples'],
  ['public/guides/journaling-for-students.html', 'https://deardaily.blog/guides/journaling-for-students', 'Journaling for Students'],
  ['public/guides/gratitude-journaling.html', 'https://deardaily.blog/guides/gratitude-journaling', 'Gratitude Journaling'],
  ['public/guides/travel-journal.html', 'https://deardaily.blog/guides/travel-journal', 'Travel Journal'],
]
const faviconVersion = 'dd-logo-20261227-1'
const favicon = await read('public/favicon.svg')
assert.ok(favicon.includes('href="data:image/png;base64,iVBORw0KGgo'), 'favicon SVG must embed its PNG so browsers do not need an external image')
assert.ok(
  !favicon.includes('href="/') && !favicon.includes('href="http://') && !favicon.includes('href="https://'),
  'favicon SVG must not reference external image files',
)

const titles = new Set()
for (const [file, canonical, expectedTitle] of pages) {
  const html = await read(file)
  if (html.includes('/favicon.svg')) {
    assert.ok(html.includes(`/favicon.svg?v=${faviconVersion}`), `${file} must refresh the cached favicon`)
  }
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1]
  assert.ok(title, `${file} needs a title`)
  assert.ok(!titles.has(title), `duplicate title: ${title}`)
  titles.add(title)
  assert.match(html, /<meta\s+name="description"\s+content="[^"]+"\s*\/?\s*>/s)
  assert.ok(html.includes(`<link rel="canonical" href="${canonical}"`), `${file} canonical mismatch`)
  assert.match(html, /<h1\b[^>]*>[^<]+<\/h1>/, `${file} needs a visible main heading`)
  assert.match(html, /property="og:image"\s+content="https:\/\/deardaily\.blog\/social\/deardaily-social-1200x630\.png"/s, `${file} must use the supplied social artwork`)
  assert.match(html, /name="twitter:image" content="https:\/\/deardaily\.blog\/social\/deardaily-social-1200x630\.png"/, `${file} must use the supplied social artwork`)
  if (file !== 'index.html') assert.match(html, /href="\/app\/write"/, `${file} should link to the existing writer`)
  const jsonLd = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  assert.ok(jsonLd.length, `${file} needs structured data`)
  for (const [, json] of jsonLd) assert.doesNotThrow(() => JSON.parse(json), `${file} has invalid JSON-LD`)
  assert.ok(expectedTitle.toLowerCase().split(' ').some((word) => title.toLowerCase().includes(word)), `${file} title should identify its topic`)
  assert.ok(urls.includes(canonical), `${canonical} must be in sitemap`)
}

const registrationCopyPages = [
  'public/online-journal.html',
  'public/about.html',
  'public/journal-guide.html',
  'public/guides/journaling-for-students.html',
]
for (const file of registrationCopyPages) {
  const html = await read(file)
  assert.match(html, /href="\/auth\/sign-up"/, `${file} must link to live registration availability`)
  assert.doesNotMatch(
    html,
    /(?:registration|account registration) is currently closed|new account registration is closed/i,
    `${file} must not hard-code a registration state that can drift from the account screen`,
  )
  try {
    const built = await read(`dist/${file.slice('public/'.length)}`)
    assert.equal(built, html, `${file} must be present unchanged in the production build`)
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
}

const html = await read('index.html')
assert.match(html, /<!-- homepage-preview -->[\s\S]*<h1>DearDaily — Your personal journal<\/h1>[\s\S]*<!-- \/homepage-preview -->/, 'homepage needs a crawlable visible HTML preview')
assert.match(html, /href="\/online-journal"/, 'homepage should link to the online journal page')
assert.match(html, /property="og:image"\s+content="https:\/\/deardaily\.blog\/social\/deardaily-social-1200x630\.png"/s)
assert.ok(html.includes(`href="/favicon.svg?v=${faviconVersion}"`), 'homepage must refresh the cached SVG favicon')
assert.ok(html.includes(`sizes="96x96" href="/brand/deardaily-96.png?v=${faviconVersion}"`))
const graph = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1]
assert.ok(graph, 'homepage structured data missing')
assert.deepEqual(JSON.parse(graph)['@graph'].map((item) => item['@type']), ['Organization', 'WebSite', 'WebApplication'])
for (const [file, size] of [['public/brand/deardaily-48.png', '48 x 48'], ['public/brand/deardaily-96.png', '96 x 96'], ['public/icons/icon-192.png', '192 x 192'], ['public/icons/icon-512.png', '512 x 512']]) {
  const header = (await readFile(path.join(root, file))).subarray(0, 24).toString('hex')
  assert.ok(header.startsWith('89504e470d0a1a0a'), `${file} must be PNG`)
  const dimensions = `${parseInt(header.slice(32, 40), 16)} x ${parseInt(header.slice(40, 48), 16)}`
  assert.equal(dimensions, size, `${file} dimensions`)
}
const socialPng = (await readFile(path.join(root, 'public/social/deardaily-social-1200x630.png'))).subarray(0, 24).toString('hex')
assert.ok(socialPng.startsWith('89504e470d0a1a0a'))
assert.equal(`${parseInt(socialPng.slice(32, 40), 16)} x ${parseInt(socialPng.slice(40, 48), 16)}`, '1200 x 630')
const robots = await read('public/robots.txt')
assert.match(robots, /User-agent: OAI-SearchBot\s+Allow: \/\s+/)
assert.deepEqual(publicUrlsForChangedFiles([
  'public/journal-prompts.html',
  'src/features/editor/Editor.tsx',
  'public/account.html',
]), ['https://deardaily.blog/journal-prompts'])
assert.deepEqual(createIndexNowRequest([], 'unused'), null)
assert.equal(Object.hasOwn(indexNowPlugin, 'name'), false, 'Netlify plugin lifecycle object must only contain recognized event hooks')
assert.equal(typeof indexNowPlugin.onSuccess, 'function')
assert.ok((await read('public/72c2c1639547f56bd8ff3904172066e7.txt')).includes('72c2c1639547f56bd8ff3904172066e7'))
const headers = await read('netlify.toml')
for (const route of ['/app/*', '/auth/*', '/account/*', '/dev/*']) assert.ok(headers.includes(`for = "${route}"`), `missing privacy headers for ${route}`)
assert.doesNotMatch(headers, /from = "\/\*"\s+to = "\/index\.html"/, 'unknown paths must not fall through to the SPA')
for (const route of ['/explore/*', '/u/*', '/privacy', '/terms']) assert.match(headers, new RegExp(`from = "${route.replaceAll('*', '\\*')}"[\\s\\S]*?to = "/app-shell.html"`), `missing public SPA route ${route}`)
for (const route of ['/explore/samples/*', '/account/*', '/app/*', '/auth/*', '/dev/*']) assert.match(headers, new RegExp(`from = "${route.replaceAll('*', '\\*')}"[\\s\\S]*?to = "/private-app-shell.html"`), `missing private SPA route ${route}`)
assert.match(headers, /from = "\/app-shell\.html"[\s\S]*?to = "\/404\.html"[\s\S]*?status = 404[\s\S]*?force = true/, 'direct app shell access must not create a duplicate public URL')
assert.match(headers, /for = "\/private-app-shell\.html"[\s\S]*?X-Robots-Tag = "noindex, nofollow"/, 'private app shell must remain noindexed')
const notFound = await read('public/404.html')
assert.match(notFound, /name="robots" content="noindex, follow"/)
assert.match(notFound, /<title>Page not found \| DearDaily<\/title>/)
assert.ok(!urls.includes('https://deardaily.blog/404.html'))
console.log(`PASS SEO static checks: ${pages.length} pages, ${urls.length} sitemap URLs, icons, schema, crawler and privacy controls`)
