/* global process, console, setTimeout, URL, window, document, localStorage, requestAnimationFrame, getComputedStyle */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createServer as createNetServer } from 'node:net'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'

import { securityPreview } from './security-preview.mjs'
import { assertDocumentPolicy, browserPolicy } from './browser-policy.mjs'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const output = process.env.DD_MATRIX_OUTPUT ?? '/tmp/deardaily-release-matrix.jsonl'
// Only the matrix uses a separate, synthetic API origin.
const browserCsp = browserPolicy.replace(
  /connect-src ([^;]+)/,
  'connect-src $1 http://127.0.0.1:54321',
)
const htmlHeaders = { 'content-security-policy': browserCsp }
const uuid = 'a1000000-0000-4000-8000-000000000001'
const guestEntry = 'a2000000-0000-4000-8000-000000000001'
const story = {
  id: uuid,
  title: 'Synthetic public story',
  body: 'A synthetic story with enough words to give the public detail page a real readable body.',
  published_at: '2026-12-19T09:00:00.000Z',
  public_username: 'synthetic',
  public_category: 'Personal growth',
  public_tags: ['synthetic'],
  public_mood: null,
  cover_preset: null,
  page_icon: null,
  writing_document: null,
}
const profile = {
  username: 'synthetic',
  display_name: 'Synthetic profile',
  bio: 'A profile used only by the local browser verification fixture.',
  avatar: 'moon',
  visible: true,
  joined_month: '2026-12',
  stories_collapsed: false,
}
const core = ['/', '/app/write', '/app/journal', '/app/settings', '/explore', '/auth/sign-up', `/explore/published/${uuid}`]
const widths = [320, 360, 390, 430, 768, 1024, 1199, 1440, 1920]
const extras = [
  '/online-journal', '/journal-prompts', '/journal-entry-examples',
  '/guides/journaling-for-students', '/guides/gratitude-journaling',
  '/guides/travel-journal', '/journal-guide.html', '/about.html', '/privacy',
  '/terms', '/auth/sign-in', '/auth/forgot-password', '/auth/reset-password',
  '/auth/callback', '/app', '/offline.html', '/404.html', '/explore/samples',
  '/account', '/account/owner', '/account/public-profile', '/account/privacy',
  '/app/published', '/moderation', '/dev/editor-workshop', '/dev/security-check',
  '/dev/renaissance-check', '/dev/voice-check', '/dev/profile-image-check',
  '/dev/owner-check', '/dev/registration-check', '/dev/community-preview',
  '/dev/journal-check', '/dev/rich-check', '/dev/community-check',
  '/dev/profile-photo-workshop', '/explore/samples/not-found',
  `/explore/${uuid}`, '/app/entries/morning', '/u/synthetic',
  `/app/write/${guestEntry}`,
]
assert.equal(core.length * widths.length * 3 + extras.length, 230)

const staticPages = new Map([
  ['/online-journal', 'online-journal.html'],
  ['/journal-prompts', 'journal-prompts.html'],
  ['/journal-entry-examples', 'journal-entry-examples.html'],
  ['/guides/journaling-for-students', 'guides/journaling-for-students.html'],
  ['/guides/gratitude-journaling', 'guides/gratitude-journaling.html'],
  ['/guides/travel-journal', 'guides/travel-journal.html'],
])
const timeoutMs = 12000
const records = []
const failures = []
async function flushRecords() {
  await writeFile(output, records.map((item) => JSON.stringify(item)).join('\n') + '\n')
}

async function freePort() {
  const server = createNetServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const port = server.address().port
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  return port
}
function buildSynthetic(commentsEnabled = false) {
  const env = {
    ...process.env,
    VITE_ENABLE_RICH_EDITOR: 'true',
    VITE_ENABLE_COMMUNITY: 'true',
    VITE_ENABLE_JOURNALS: 'true',
    VITE_ENABLE_COMMENTS: commentsEnabled ? 'true' : 'false',
    VITE_ALLOW_SIGNUP: 'true',
    VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_syntheticfixturekey',
    VITE_TURNSTILE_SITE_KEY: 'syntheticfixture123',
  }
  const result = spawnSync('npm', ['run', 'build'], { cwd: repo, env, encoding: 'utf8' })
  if (result.stdout) process.stdout.write(result.stdout)
  if (result.stderr) process.stderr.write(result.stderr)
  assert.equal(result.status, 0, 'Synthetic browser-only build must complete')
}
function pathFor(path) {
  if (path === '/app/entries/:fixture-id') return '/app/entries/morning'
  if (path === '/app/write/:fixture-id') return `/app/write/${guestEntry}`
  if (path === '/explore/:fixture-id') return `/explore/${uuid}`
  if (path === '/explore/published/:fixture-id') return `/explore/published/${uuid}`
  return path
}
function evidencePath(engine, viewport, path) {
  const safePath = path.replace(/[^a-z0-9]+/gi, '-').slice(0, 72)
  return `/tmp/deardaily-release-${process.pid}-${engine}-${viewport}-${safePath}.png`
}
function contract(path) {
  if (path === '/') return { name: 'guest home', selector: '.home-sanctuary', final: '/' }
  if (path === '/app/write') return { name: 'new writer', selector: '#entry-title', body: '[contenteditable="true"][role="textbox"][aria-label="Journal body"]', final: '/app/write' }
  if (path === `/app/write/${guestEntry}`) return { name: 'saved guest writer', selector: '#entry-title', body: '[contenteditable="true"][role="textbox"][aria-label="Journal body"]', final: `/app/write/${guestEntry}`, text: 'Synthetic guest writing' }
  if (path === '/app/journal') return { name: 'journal library', selector: 'input[aria-label="Search your pages"]', heading: 'My Journal', final: path }
  if (path === '/app/settings') return { name: 'settings', selector: 'input[type="radio"][name="website-theme"]', heading: 'Make yourself at home.', final: path }
  if (path === '/explore') return { name: 'seeded public feed', selector: `.story-card[data-story-id="${uuid}"]`, heading: 'Explore', final: path }
  if (path === '/auth/sign-up') return { name: 'registration form', selector: 'input[type="email"]', heading: 'A new chapter begins here.', final: path }
  if (path === '/auth/sign-in') return { name: 'sign-in form', selector: 'input[type="email"]', heading: 'Welcome back to your space.', final: path }
  if (path === '/auth/forgot-password') return { name: 'password recovery form', selector: 'input[type="email"]', heading: 'Find your way back.', final: path }
  if (path === '/auth/reset-password') return { name: 'expired recovery state', selector: 'form[aria-label="Verify password recovery"]', heading: 'A fresh start, safely.', final: path }
  if (path === '/auth/callback') return { name: 'safe callback error state', selector: 'a[href="/auth/sign-in"]', heading: 'Let’s try that again.', final: path }
  if (path === '/app') return { name: 'legacy route redirect', selector: '.home-sanctuary', final: '/' }
  if (path === '/app/entries/morning') return { name: 'demo entry detail', selector: 'h1', heading: 'The quiet before the world wakes', final: path }
  if (path === '/explore/samples') return { name: 'fictional sample stories', selector: '.story-grid .story-card', heading: 'Different lives. Shared feelings.', final: path }
  if (path === '/explore/samples/not-found') return { name: 'missing sample story', selector: 'h1', heading: 'That page is missing.', final: path }
  if (path === `/explore/${uuid}` || path === `/explore/published/${uuid}`) return { name: 'seeded public story', selector: 'h1', heading: story.title, final: path }
  if (path === '/u/synthetic') return { name: 'seeded public profile', selector: 'h1', heading: profile.display_name, final: path }
  if (['/account', '/account/owner', '/account/privacy', '/account/public-profile', '/app/published', '/moderation'].includes(path)) return { name: 'anonymous protected redirect', selector: 'input[type="email"]', heading: 'Welcome back to your space.', final: '/auth/sign-in' }
  if (staticPages.has(path)) return { name: 'static content page', selector: 'h1', final: path, static: true }
  if (path === '/about.html') return { name: 'about content', selector: 'h1', heading: 'About DearDaily', final: path, staticFile: 'about.html' }
  if (path === '/journal-guide.html') return { name: 'journal guide content', selector: 'h1', heading: 'How to start journaling', final: path, staticFile: 'journal-guide.html' }
  if (path === '/privacy') return { name: 'privacy page', selector: 'h1', heading: 'Your privacy, plainly.', final: path }
  if (path === '/terms') return { name: 'terms page', selector: 'h1', heading: 'A thoughtful space, shared responsibly.', final: path }
  if (path === '/offline.html') return { name: 'offline fallback', selector: 'h1', heading: 'You’re offline', final: path, staticFile: 'offline.html', minChars: 30 }
  if (path === '/404.html') return { name: 'static not-found page', selector: 'h1', heading: 'We couldn’t find that page.', final: path, staticFile: '404.html' }
  return { name: 'production dev-route not-found', selector: 'h1', heading: 'A little off the beaten path.', final: path }
}
async function installFixture(context, path) {
  await context.addInitScript(() => {
    window.__dearDailyCspEvents = []
    window.addEventListener('securitypolicyviolation', (event) => {
      window.__dearDailyCspEvents.push({ directive: event.violatedDirective, blocked: event.blockedURI })
    })
  })
  await context.addInitScript(({ guestEntry, path }) => {
    if (path === `/app/write/${guestEntry}`) {
      localStorage.setItem('deardaily.device-drafts.v1', JSON.stringify([{
        id: guestEntry,
        updated_at: '2026-12-19T09:00:00.000Z',
        title: 'Synthetic guest title',
        body: 'Synthetic guest writing',
        mood: 'Calm', tags: [], category: 'Personal',
        entry_date: '2026-12-19', status: 'saved', writing_document: null,
      }]))
    }
  }, { guestEntry, path })
  await context.route('**/auth/v1/**', (route) => route.fulfill({
    status: route.request().method() === 'OPTIONS' ? 200 : 401,
    headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS' },
    body: route.request().method() === 'OPTIONS' ? '' : JSON.stringify({ message: 'Synthetic anonymous session' }),
  }))
  await context.route('**/rest/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS' }, body: '' })
    let data = []
    if (url.pathname.endsWith('/rpc/dd_comments_rollout_enabled')) {
      data = true
    } else if (url.pathname.endsWith('/rpc/dd_get_comment_roots')) {
      data = {
        available: true,
        thread_id: 'b1000000-0000-4000-8000-000000000001',
        generation: 'b2000000-0000-4000-8000-000000000001',
        mode: 'both',
        total_count: 1,
        roots: [{
          id: 'b3000000-0000-4000-8000-000000000001',
          parent_id: null,
          body: 'Synthetic visual reference conversation.',
          created_at: '2026-12-19T09:30:00.000Z',
          author: { kind: 'anonymous', label: 'Anonymous' },
          reply_count: 0,
          has_more_replies: false,
        }],
        has_more: false,
        next_cursor: null,
      }
    } else if (url.pathname.endsWith('/public_stories')) {
      data = [story]
      if (url.searchParams.has('id') && !url.searchParams.get('id').includes(uuid)) data = []
    } else if (url.pathname.endsWith('/public_profiles')) {
      data = profile
    }
    return route.fulfill({
      status: 200,
      headers: { 'content-type': 'application/json', 'content-range': data.length ? '0-0/1' : '*/0', 'access-control-allow-origin': '*' },
      body: JSON.stringify(data),
    })
  })
  for (const [path, file] of staticPages) {
    await context.route((url) => url.pathname === path, async (route) => route.fulfill({
      status: 200,
      headers: htmlHeaders, contentType: 'text/html; charset=utf-8',
      body: await readFile(`${repo}/dist/${file}`, 'utf8'),
    }))
  }
  for (const [path, file] of [['/about.html', 'about.html'], ['/journal-guide.html', 'journal-guide.html'], ['/offline.html', 'offline.html'], ['/404.html', '404.html']]) {
    await context.route((url) => url.pathname === path, async (route) => route.fulfill({ status: 200, headers: htmlHeaders, contentType: 'text/html; charset=utf-8', body: await readFile(`${repo}/dist/${file}`, 'utf8') }))
  }
  await context.route((url) => url.pathname === '/app-shell.html' || url.pathname === '/private-app-shell.html', async (route) => route.fulfill({ status: 404, headers: htmlHeaders, contentType: 'text/html; charset=utf-8', body: await readFile(`${repo}/dist/404.html`, 'utf8') }))
  await context.route('https://**/*', (route) => route.abort())
}
async function waitReady(page, spec) {
  await page.locator(spec.selector).first().waitFor({ state: 'visible', timeout: timeoutMs })
  if (spec.body) await page.locator(spec.body).waitFor({ state: 'visible', timeout: timeoutMs })
  if (spec.heading) await page.getByRole('heading', { name: spec.heading, exact: true }).waitFor({ state: 'visible', timeout: timeoutMs })
  if (spec.text) await page.getByText(spec.text, { exact: true }).waitFor({ state: 'visible', timeout: timeoutMs })
  if (spec.name === 'new writer') {
    await page.locator('[data-placeholder="Write something..."]').waitFor({ state: 'visible', timeout: timeoutMs })
    assert.equal(await page.locator('#entry-title').isEnabled(), true, 'writer title must be editable')
    assert.equal(await page.locator(spec.body).isEditable(), true, 'writer body must be editable')
  }
  if (spec.name === 'saved guest writer') {
    await page.getByText('Synthetic guest writing', { exact: true }).waitFor({ state: 'visible', timeout: timeoutMs })
    assert.equal(await page.locator('#entry-title').isEnabled(), true, 'saved writer title must be editable')
    assert.equal(await page.locator(spec.body).isEditable(), true, 'saved writer body must be editable')
  }
  if (spec.name === 'seeded public feed') {
    await page.waitForFunction((id) => {
      const grid = document.querySelector('.story-grid')
      return grid?.getAttribute('aria-busy') === 'false' && !!document.querySelector(`[data-story-id="${id}"]`)
    }, uuid, { timeout: timeoutMs })
  }
  if (spec.name === 'seeded public story') {
    await page.getByText(story.body, { exact: true }).waitFor({ state: 'visible', timeout: timeoutMs })
    assert.equal(await page.getByRole('heading', { name: 'Comments', exact: true }).count(), 0, 'comments remain absent when the feature flag is off')
  }
  if (spec.name === 'seeded public profile') {
    await page.getByText(profile.bio, { exact: true }).waitFor({ state: 'visible', timeout: timeoutMs })
  }
  if (spec.name === 'anonymous protected redirect') {
    await page.waitForURL(/\/auth\/sign-in(?:\?|$)/, { timeout: timeoutMs })
  }
  assert.equal(new URL(page.url()).pathname, spec.final, `${spec.name} final path`)
  const stuck = await page.getByText(/^(Opening your space|Loading public stories|Loading profile|Loading story)[.…]*$/).count()
  assert.equal(stuck, 0, `${spec.name} must not remain on a loading fallback`)
}
async function settleLayout(page, viewport) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].map((image) => image.decode().catch(() => undefined)))
  })
  let previous
  for (let attempt = 0; attempt < 8; attempt++) {
    const current = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll('main, .page, h1, img')].slice(0, 12)
      return nodes.map((element) => {
        const rect = element.getBoundingClientRect()
        return [rect.x, rect.y, rect.width, rect.height].map((value) => Math.round(value * 10) / 10)
      })
    })
    if (previous && JSON.stringify(previous) === JSON.stringify(current)) return current
    previous = current
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  }
  assert.fail(`Layout did not stabilize at ${viewport}px`)
}
async function checkOne(browser, engine, viewport, requestedPath) {
  const path = pathFor(requestedPath)
  const spec = contract(path)
  const context = await browser.newContext({ viewport: { width: viewport, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  await installFixture(context, path)
  const page = await context.newPage()
  const localFailures = []
  const exceptions = []
  const consoleErrors = []
  const blockedExternal = []
  page.on('pageerror', (error) => exceptions.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push({ text: message.text(), url: message.location().url })
  })
  page.on('requestfailed', (request) => {
    const url = request.url()
    const failure = request.failure()?.errorText ?? ''
    if (failure.includes('ERR_ABORTED')) return
    if (!url.startsWith('http://127.0.0.1:') && !url.startsWith('https://127.0.0.1:')) blockedExternal.push(url)
    else localFailures.push({ url, failure })
  })
  let responseStatus = null
  let measured
  let bodyText = ''
  try {
    const response = await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    assertDocumentPolicy(response, browserCsp)
    responseStatus = response?.status() ?? null
    assert.equal(responseStatus, 200, `${path} initial HTTP status`)
    await waitReady(page, spec)
    measured = await settleLayout(page, viewport)
    bodyText = (await page.locator('body').innerText()).slice(0, 280)
    const layout = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      bodyChars: (document.body.innerText || '').trim().length,
      brandLabel: (() => {
        const label = document.querySelector('.studio-sidebar .studio-brand .logo > span')
        if (!label) return null
        const rect = label.getBoundingClientRect()
        const style = getComputedStyle(label)
        return { display: style.display, visibility: style.visibility, width: rect.width }
      })(),
      sidebar: (() => {
        const sidebar = document.querySelector('.studio-sidebar')
        if (!sidebar) return null
        return {
          display: getComputedStyle(sidebar).display,
          width: sidebar.getBoundingClientRect().width,
          brandAccessibleName: sidebar.querySelector('.studio-brand .logo')?.getAttribute('aria-label') ?? null,
        }
      })(),
      imageCount: document.images.length,
      cspEvents: window.__dearDailyCspEvents.length,
      brokenImages: [...document.images].filter((image) => !image.complete || image.naturalWidth === 0).map((image) => image.currentSrc || image.src),
    }))
    const overflow = layout.scrollWidth - layout.width
    assert.equal(overflow > 1, false, `${path} horizontal overflow ${overflow}px at ${viewport}px`)
    if (viewport >= 768 && layout.sidebar && layout.sidebar.display !== 'none') {
      assert.equal(layout.sidebar.width, 70, `Workspace sidebar should stay collapsed at ${viewport}px`)
      assert.equal(layout.sidebar.brandAccessibleName, 'DearDaily home', 'Collapsed rail keeps the accessible DearDaily brand link')
      assert.ok(
        layout.brandLabel && layout.brandLabel.display === 'none',
        `DearDaily wordmark should be hidden inside the collapsed rail at ${viewport}px: ${JSON.stringify(layout.brandLabel)}`,
      )
    }
    assert.ok(layout.bodyChars > (spec.minChars ?? 70), `${path} unexpectedly blank: ${bodyText}`)
    assert.equal(layout.cspEvents, 0, `${path} triggered an enforced CSP violation`)
    assert.deepEqual(layout.brokenImages, [], `${path} has broken images`)
    assert.deepEqual(localFailures, [], `${path} has local resource failures`)
    assert.deepEqual(exceptions, [], `${path} raised page exceptions`)
    assert.deepEqual(consoleErrors.filter((item) => !item.url || item.url.startsWith(`${origin}/`)), [], `${path} raised local browser console errors`)
    const record = {
      engine, viewport, path: requestedPath, expected: spec.name, finalUrl: new URL(page.url()).pathname,
      status: responseStatus, bodyChars: layout.bodyChars, overflowPx: overflow,
      images: layout.imageCount, missingResources: localFailures.length,
      cspEvents: layout.cspEvents,
      blockedExternal: blockedExternal.length, exceptions: exceptions.length,
      consoleErrors: consoleErrors.length,
      stableBoxes: measured.length, result: 'PASS',
    }
    records.push(record)
  } catch (error) {
    const screenshot = evidencePath(engine, viewport, requestedPath)
    await page.screenshot({ path: screenshot, fullPage: true }).catch(() => undefined)
    const record = {
      engine, viewport, path: requestedPath, expected: spec.name,
      finalUrl: (() => { try { return new URL(page.url()).pathname } catch { return '' } })(),
      status: responseStatus, body: bodyText, missingResources: localFailures,
      exceptions, consoleErrors, blockedExternal: blockedExternal.length,
      screenshot, result: 'FAIL', error: String(error?.stack ?? error),
    }
    records.push(record)
    failures.push(record)
  } finally {
    await context.close()
  }
}
async function checkCommentsStory(browser, engine, viewport) {
  const context = await browser.newContext({
    viewport: { width: viewport, height: 900 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  })
  await installFixture(context, `/explore/published/${uuid}`)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  try {
    const response = await page.goto(`${origin}/explore/published/${uuid}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    assertDocumentPolicy(response, browserCsp)
    await page.getByRole('heading', { name: story.title, exact: true }).waitFor({ state: 'visible', timeout: timeoutMs })
    await page.getByText(story.body, { exact: true }).waitFor({ state: 'visible', timeout: timeoutMs })
    await page.getByRole('heading', { name: 'Comments', exact: true }).waitFor({ state: 'visible', timeout: timeoutMs })
    await page.getByText('Synthetic visual reference conversation.', { exact: true }).waitFor({ state: 'visible', timeout: timeoutMs })
    await page.getByRole('link', { name: 'Sign in' }).waitFor({ state: 'visible', timeout: timeoutMs })
    const layout = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      cspEvents: window.__dearDailyCspEvents.length,
      panel: (() => {
        const rect = document.querySelector('.comments-panel')?.getBoundingClientRect()
        return rect ? { x: rect.x, right: rect.right, width: rect.width } : null
      })(),
      sortStyle: (() => {
        const select = document.querySelector('.comments-sort select')
        if (!select) return null
        const style = getComputedStyle(select)
        return { appearance: style.appearance, backgroundColor: style.backgroundColor, color: style.color }
      })(),
    }))
    assert.ok(layout.scrollWidth <= layout.width + 1, `comments story overflows at ${viewport}px: ${JSON.stringify(layout)}`)
    assert.equal(layout.cspEvents, 0, 'Comments triggered an enforced CSP violation')
    assert.ok(layout.panel && layout.panel.x >= 0 && layout.panel.right <= viewport + 1, `comments panel escapes the viewport at ${viewport}px: ${JSON.stringify(layout.panel)}`)
    assert.equal(layout.sortStyle?.appearance, 'none', `sort control uses native platform styling in ${engine}`)
    assert.notEqual(layout.sortStyle?.backgroundColor, 'rgba(0, 0, 0, 0)', 'sort control has an explicit theme surface')
    assert.deepEqual(errors, [], `${engine} comments page raised browser exceptions`)
    const screenshot = [390, 1440].includes(viewport)
      ? `/tmp/deardaily-release-comments-${engine}-${viewport}.png`
      : undefined
    if (screenshot) await page.screenshot({ path: screenshot, fullPage: true })
    records.push({ engine, viewport, path: `/explore/published/${uuid} [comments enabled, read-only visitor]`, expected: 'story and public comments render with sign-in prompt', overflowPx: layout.scrollWidth - layout.width, cspEvents: layout.cspEvents, screenshot, result: 'PASS' })
  } catch (error) {
    const screenshot = evidencePath(engine, viewport, `/explore-published-comments-${viewport}`)
    await page.screenshot({ path: screenshot, fullPage: true }).catch(() => undefined)
    const record = { engine, viewport, path: `/explore/published/${uuid} [comments enabled, read-only visitor]`, expected: 'story and public comments render with sign-in prompt', screenshot, result: 'FAIL', error: String(error?.stack ?? error) }
    records.push(record)
    failures.push(record)
  } finally {
    await context.close()
  }
}
async function checkDelayedChunk(browser, chunk, path, readySelector) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  await installFixture(context, path)
  const page = await context.newPage()
  let delayed = 0
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await context.route((url) => url.pathname.includes(`/assets/${chunk}-`) && url.pathname.endsWith('.js'), async (route) => {
    delayed++
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  try {
    await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await new Promise((resolve) => setTimeout(resolve, 300))
    assert.ok(delayed > 0, `${chunk} negative control did not intercept its lazy chunk`)
    assert.equal(await page.locator(readySelector).count(), 0, `${chunk} page reported readiness while its lazy chunk was delayed`)
    await page.locator(readySelector).waitFor({ state: 'visible', timeout: timeoutMs })
    assert.deepEqual(errors, [], `${chunk} negative control raised browser errors`)
    records.push({ engine: 'chromium', viewport: 390, path, expected: `${chunk} readiness waits for delayed lazy chunk`, delayedMs: 1500, result: 'PASS' })
  } catch (error) {
    const screenshot = evidencePath('chromium', 390, `${path}-${chunk}-delayed`)
    await page.screenshot({ path: screenshot, fullPage: true }).catch(() => undefined)
    const record = { engine: 'chromium', viewport: 390, path, expected: `${chunk} readiness waits for delayed lazy chunk`, screenshot, result: 'FAIL', error: String(error?.stack ?? error) }
    records.push(record)
    failures.push(record)
  } finally {
    await context.close()
  }
}
async function checkKeyboardZoomAndMenus(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  await installFixture(context, '/app/settings')
  const page = await context.newPage()
  try {
    await page.goto(`${origin}/app/settings`, { waitUntil: 'domcontentloaded' })
    await waitReady(page, contract('/app/settings'))
    assert.equal(await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches), true)
    const accountMenu = page.locator('summary[aria-label="Open account menu"]')
    await accountMenu.focus()
    await page.keyboard.press('Enter')
    const accountDetails = page.locator('details.studio-account')
    await page.waitForFunction(() => document.querySelector('details.studio-account')?.open === true)
    await page.keyboard.press('Escape')
    assert.equal(await accountDetails.evaluate((node) => node.open), false, 'Escape closes the keyboard-opened account menu')
    assert.equal(await accountMenu.evaluate((node) => document.activeElement === node), true, 'keyboard menu returns focus to its trigger')

    // A 640 CSS px viewport approximates 200% browser zoom from a 1280 px
    // desktop. It exercises responsive reflow, not physical-device zoom.
    await page.setViewportSize({ width: 640, height: 900 })
    const zoomLayout = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }))
    assert.ok(zoomLayout.scrollWidth <= zoomLayout.width + 1, `200% zoom viewport overflows: ${JSON.stringify(zoomLayout)}`)
    records.push({ engine: 'chromium', viewport: 640, path: '/app/settings [keyboard, reduced motion, 200% zoom emulation]', expected: 'focus return and reflow', overflowPx: zoomLayout.scrollWidth - zoomLayout.width, result: 'PASS' })

    await page.setViewportSize({ width: 390, height: 844 })
    const mobileTrigger = page.getByRole('button', { name: 'Open account controls' })
    await mobileTrigger.click()
    const accountSheet = page.getByRole('dialog', { name: 'Your workspace' })
    await accountSheet.waitFor({ state: 'visible' })
    await page.keyboard.press('Escape')
    await accountSheet.waitFor({ state: 'hidden' })
    assert.equal(await mobileTrigger.evaluate((node) => document.activeElement === node), true, 'mobile menu returns focus to its trigger')
    records.push({ engine: 'chromium', viewport: 390, path: '/app/settings [mobile account sheet]', expected: 'Escape closes sheet and restores focus', result: 'PASS' })

    await page.goto(`${origin}/explore`, { waitUntil: 'domcontentloaded' })
    await waitReady(page, contract('/explore'))
    const filterTrigger = page.getByRole('button', { name: 'Filters and sorting' })
    await filterTrigger.click()
    const dialog = page.getByRole('dialog', { name: 'Filters and sorting' })
    await dialog.waitFor({ state: 'visible' })
    const bounds = await dialog.boundingBox()
    assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 391 && bounds.y >= 0 && bounds.y + bounds.height <= 845, `Explore filter menu does not fit at 390px: ${JSON.stringify(bounds)}`)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await filterTrigger.evaluate((node) => document.activeElement === node), true, 'Escape returns focus to the Explore filter trigger')
    await filterTrigger.click()
    await page.getByLabel('Sort by').selectOption('latest')
    await page.getByRole('button', { name: 'Apply filters and sort' }).click()
    await page.locator(`.story-card[data-story-id="${uuid}"]`).waitFor({ state: 'visible', timeout: timeoutMs })
    await page.getByRole('button', { name: 'Personal', exact: true }).click()
    await page.getByRole('button', { name: 'Personal', exact: true }).waitFor()
    records.push({ engine: 'chromium', viewport: 390, path: '/explore [filter menu, sort, topic navigation]', expected: 'menu fits, keyboard focus returns, filters remain interactive', result: 'PASS' })
  } catch (error) {
    const screenshot = evidencePath('chromium', 390, '/app-settings-keyboard-mobile-filters')
    await page.screenshot({ path: screenshot, fullPage: true }).catch(() => undefined)
    const record = {
      engine: 'chromium', viewport: 390,
      path: '/app/settings and /explore [keyboard, mobile, filters]',
      expected: 'focus return and responsive menu behavior',
      screenshot, result: 'FAIL', error: String(error?.stack ?? error),
    }
    records.push(record)
    failures.push(record)
  } finally {
    await context.close()
  }
}

buildSynthetic()
const port = await freePort()
const origin = `http://127.0.0.1:${port}`
const preview = await securityPreview(port, browserCsp)
let browser
try {
  const engines = (process.env.DD_MATRIX_ENGINES ?? 'chromium,firefox,webkit').split(',').map((name) => name.trim())
  const browserTypes = { chromium, firefox, webkit }
  for (const engine of (process.env.DD_MATRIX_ONLY_STATES === '1' ? [] : engines)) {
    const type = browserTypes[engine]
    assert.ok(type, `Unsupported engine: ${engine}`)
    try {
      browser = await type.launch({ headless: true })
    } catch (error) {
      records.push({ engine, result: 'UNAVAILABLE', error: String(error) })
      failures.push(records.at(-1))
      continue
    }
    const matrixWidths = process.env.DD_MATRIX_SMOKE === '1' ? [390] : widths
    for (const route of core) for (const width of matrixWidths) await checkOne(browser, engine, width, route)
    if (engine === 'chromium') for (const route of extras) await checkOne(browser, engine, 390, route)
    if (engine === 'chromium') {
      await checkDelayedChunk(browser, 'Editor', '/app/write', '#entry-title')
      await checkDelayedChunk(browser, 'Explore', '/explore', `.story-card[data-story-id="${uuid}"]`)
      await checkKeyboardZoomAndMenus(browser)
    }
    await browser.close()
    browser = undefined
  }
  buildSynthetic(true)
  for (const engine of engines) {
    const type = browserTypes[engine]
    assert.ok(type, `Unsupported engine: ${engine}`)
    browser = await type.launch({ headless: true })
    for (const width of widths) await checkCommentsStory(browser, engine, width)
    await browser.close()
    browser = undefined
  }
  await flushRecords()

  const chromiumBrowser = await chromium.launch({ headless: true })
  for (const mode of ['empty', 'retry']) {
    const context = await chromiumBrowser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
    const page = await context.newPage()
    let feedCalls = 0
    let keepFeedUnavailable = mode === 'retry'
    const feedResponses = []
    page.on('response', (response) => {
      if (response.url().includes('/rest/v1/public_stories')) feedResponses.push({ status: response.status(), url: response.url() })
    })
    await context.route('**/auth/v1/**', (route) => route.fulfill({ status: 401, contentType: 'application/json', body: '{"message":"synthetic"}' }))
    await context.route('**/rest/v1/**', (route) => {
      const url = new URL(route.request().url())
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS' }
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, body: '', headers: cors })
      if (!url.pathname.endsWith('/public_stories')) return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: cors })
      feedCalls++
      // Keep concurrent bootstrap reads unavailable until the visible Retry
      // control is activated, then let the same feed recover deterministically.
      if (mode === 'retry' && keepFeedUnavailable) return route.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"synthetic unavailable"}', headers: cors })
      const data = mode === 'empty' ? [] : [story]
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data), headers: { ...cors, 'content-range': data.length ? '0-0/1' : '*/0' } })
    })
    await page.goto(`${origin}/explore`, { waitUntil: 'domcontentloaded' })
    if (mode === 'empty') await page.getByText('No public stories yet. A good story takes its time.', { exact: true }).waitFor({ timeout: timeoutMs })
    else {
      const alert = page.getByRole('alert')
      try {
        await alert.waitFor({ timeout: timeoutMs })
      } catch (error) {
        console.error(JSON.stringify({ mode, feedCalls, feedResponses, body: await page.locator('body').innerText() }, null, 2))
        throw error
      }
      assert.match(await alert.innerText(), /Could not load public stories\./)
      keepFeedUnavailable = false
      await page.getByRole('button', { name: 'Retry' }).click()
      await page.locator(`.story-card[data-story-id="${uuid}"]`).waitFor({ timeout: timeoutMs })
    }
    records.push({ engine: 'chromium', viewport: 390, path: `/explore [${mode}]`, expected: mode === 'empty' ? 'explicit empty feed' : 'retry to seeded feed', finalUrl: new URL(page.url()).pathname, result: 'PASS' })
    await context.close()
    await flushRecords()
  }
  for (const kind of ['missing', 'unpublished']) {
    const context = await chromiumBrowser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
    await context.addInitScript(() => localStorage.removeItem('deardaily.device-drafts.v1'))
    await context.route('**/auth/v1/**', (route) => route.fulfill({ status: 401, contentType: 'application/json', body: '{"message":"synthetic"}' }))
    await context.route('**/rest/v1/**', (route) => {
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS' }
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, body: '', headers: cors })
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: { ...cors, 'content-range': '*/0' } })
    })
    await context.route((url) => url.pathname === '/app-shell.html' || url.pathname === '/private-app-shell.html', async (route) => route.fulfill({ status: 404, headers: htmlHeaders, contentType: 'text/html; charset=utf-8', body: await readFile(`${repo}/dist/404.html`, 'utf8') }))
    const page = await context.newPage()
    const missingStatus = new Promise((resolve) => page.on('response', (response) => { if (response.url().endsWith('/app-shell.html')) resolve(response.status()) }))
    await page.goto(`${origin}/explore/published/b1000000-0000-4000-8000-00000000000${kind === 'missing' ? '1' : '2'}`, { waitUntil: 'domcontentloaded' })
    await page.waitForURL('**/app-shell.html', { timeout: timeoutMs })
    assert.equal(await missingStatus, 404)
    await page.getByRole('heading', { name: 'We couldn’t find that page.' }).waitFor()
    records.push({ engine: 'chromium', viewport: 390, path: `/explore/published/${kind}`, expected: 'real 404 fallback', finalUrl: new URL(page.url()).pathname, status: 404, result: 'PASS' })
    await context.close()
    await flushRecords()
  }
  await chromiumBrowser.close()

  await flushRecords()
  console.log(`Matrix wrote ${records.length} records to ${output}; ${failures.length} failures`)
  if (failures.length) {
    console.error(JSON.stringify(failures.slice(0, 12), null, 2))
    process.exitCode = 1
  }
} finally {
  await browser?.close().catch(() => undefined)
  await preview.close()
}
