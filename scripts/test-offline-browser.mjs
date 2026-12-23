/* global process, console, window, document, requestAnimationFrame, Buffer, URL, setTimeout, clearTimeout, fetch, navigator, indexedDB, caches, localStorage, TextDecoder, Response, Event, MessageChannel, IDBObjectStore, DOMException */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'

import { securityPreview } from './security-preview.mjs'
import { assertDocumentPolicy, browserPolicy } from './browser-policy.mjs'

const engine = process.env.DEARDAILY_TEST_BROWSER ?? 'chromium'
const browserType = { chromium, firefox, webkit }[engine]
assert.ok(browserType, 'Choose chromium, firefox or webkit')
const browserLaunchOptions = () => ({
  headless: true,
  ...(engine === 'webkit' && process.env.DEARDAILY_TEST_BROWSER_EXECUTABLE
    ? { executablePath: process.env.DEARDAILY_TEST_BROWSER_EXECUTABLE }
    : {}),
})
async function freePort() {
  const server = createNetServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const { port } = server.address()
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  )
  return port
}

const previewPort = await freePort()
const origin = `http://127.0.0.1:${previewPort}`
const backendOrigin = 'http://127.0.0.1:54321'
async function enforceCsp(context) {
  await context.addInitScript(() => {
    window.__dearDailyCspEvents = []
    window.addEventListener('securitypolicyviolation', (event) => {
      window.__dearDailyCspEvents.push(event.violatedDirective)
    })
  })
}
async function setOffline(context, offline) {
  await context.setOffline(offline)
}
const account = 'aa000000-0000-4000-8000-000000000001'
const entryId = 'bb000000-0000-4000-8000-000000000001'
const photoId = 'cc000000-0000-4000-8000-000000000001'
const cleanupEntryId = 'dd000000-0000-4000-8000-000000000001'
const cleanupPhotoId = 'ee000000-0000-4000-8000-000000000001'
const quotaEntryId = 'fa000000-0000-4000-8000-000000000001'
const interruptedEntryId = 'fa000000-0000-4000-8000-000000000002'
const interruptedPhotoEntryId = 'fa000000-0000-4000-8000-000000000003'
const interruptedPhotoId = 'fa000000-0000-4000-8000-000000000004'
const coverFixtureEntryId = 'ab000000-0000-4000-8000-000000000001'
const coverFixtureAssetId = 'ab000000-0000-4000-8000-000000000002'
const coverUploads = []
let rejectNextCoverUpload = false
const photo = Buffer.from(
  'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==',
  'base64',
)
const email = 'offline-fixture@example.test'
const password = 'synthetic-password-only'
const passphrase = 'synthetic trail aubergine window'
// Supabase's MFA assurance helper decodes the access token to determine AAL.
// Use a minimal synthetic AAL1 JWT so this no-MFA fixture exercises the real
// account assurance gate instead of failing on a non-JWT placeholder token.
const token =
  'eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJhYWwiOiJhYWwxIiwiYW1yIjpbXX0.c3ludGhldGljLWZpeHR1cmUtc2lnbmF0dXJl'
const otherEmail = 'other-fixture@example.test'
const otherToken =
  'eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJhYWwiOiJhYWwxIiwiYW1yIjpbXX0.b3RoZXItc3ludGhldGljLXNpZ25hdHVyZQ'
const otherAccount = 'aa000000-0000-4000-8000-000000000002'
const user = (id = account, address = email) => ({
  id,
  email: address,
  aud: 'authenticated',
  role: 'authenticated',
  app_metadata: { provider: 'email' },
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
})
const rows = new Map([
  [
    entryId,
    {
      id: entryId,
      user_id: account,
      title: 'Downloaded fixture',
      body: 'Original cloud writing',
      mood: 'Calm',
      tags: [],
      category: 'Personal',
      entry_date: '2026-01-01',
      status: 'saved',
      version: 1,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      writing_document: {
        version: 1,
        page: { cover: 'upload', assetId: photoId, position: 50 },
        content: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Original cloud writing' }],
            },
          ],
        },
      },
      cover_preset: null,
      page_icon: null,
    },
  ],
])
function fixtureRow(id, title, body, mediaId = photoId, version = 1) {
  const original = rows.get(entryId)
  return {
    ...original,
    id,
    title,
    body,
    version,
    writing_document: {
      ...original.writing_document,
      page: { cover: 'upload', assetId: mediaId, position: 50 },
      content: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: body }] },
        ],
      },
    },
  }
}
const authenticatedWrites = []
const backendRequests = []
let dropNextResponse = false
let rejectJournalWrites = false
let interruptNextJournalDownload = false
let interruptNextPhotoTransfer = false

const backend = createServer(async (request, response) => {
  backendRequests.push(`${request.method} ${request.url}`)
  response.setHeader('cache-control', 'no-store')
  response.setHeader('access-control-allow-origin', origin)
  response.setHeader(
    'access-control-allow-headers',
    'authorization, apikey, content-type, x-client-info, x-supabase-api-version, accept-profile, content-profile, prefer, range, x-action, x-entry-id',
  )
  response.setHeader(
    'access-control-allow-methods',
    'GET, POST, PATCH, OPTIONS',
  )
  const send = (status, data) =>
    response
      .writeHead(status, { 'content-type': 'application/json' })
      .end(JSON.stringify(data))
  if (request.method === 'OPTIONS') return send(200, {})
  const uri = new URL(request.url, backendOrigin)
  // Closing a browser context can interrupt a pending private preview read.
  const body = await Array.fromAsync(request).catch((error) => {
    if (request.aborted && error.code === 'ECONNRESET') return null
    throw error
  })
  if (!body) return
  const rawCoverUpload =
    uri.pathname === '/functions/v1/media-gateway' &&
    request.headers['x-action'] === 'upload'
  const json =
    body.length && !rawCoverUpload ? JSON.parse(Buffer.concat(body)) : null
  const bearer = request.headers.authorization
  const identity =
    bearer === 'Bearer ' + token
      ? user()
      : bearer === 'Bearer ' + otherToken
        ? user(otherAccount, otherEmail)
        : undefined

  if (rawCoverUpload) {
    const bytes = Buffer.concat(body)
    const type = request.headers['content-type']
    const supported =
      (type === 'image/webp' &&
        bytes.toString('ascii', 0, 4) === 'RIFF' &&
        bytes.toString('ascii', 8, 12) === 'WEBP') ||
      (type === 'image/png' &&
        bytes
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
      (type === 'image/jpeg' &&
        bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])))
    if (
      identity?.id !== account ||
      request.headers['x-entry-id'] !== coverFixtureEntryId ||
      rows.get(coverFixtureEntryId)?.user_id !== identity.id ||
      !bytes.length ||
      bytes.length > 5 * 1024 * 1024 ||
      !supported
    )
      return send(400, { error: 'Invalid synthetic cover upload' })
    coverUploads.push({ size: bytes.length, type })
    if (rejectNextCoverUpload) {
      rejectNextCoverUpload = false
      return send(403, { error: 'Synthetic quota rejection' })
    }
    return send(200, { id: coverFixtureAssetId })
  }

  if (uri.pathname === '/auth/v1/token') {
    if (
      uri.searchParams.get('grant_type') !== 'password' ||
      json?.password !== password ||
      ![email, otherEmail].includes(json?.email)
    )
      return send(400, { code: 'invalid_credentials' })
    const second = json.email === otherEmail
    return send(200, {
      access_token: second ? otherToken : token,
      refresh_token: 'unused-synthetic-refresh',
      expires_in: 3600,
      token_type: 'bearer',
      user: second ? user(otherAccount, otherEmail) : user(),
    })
  }
  if (uri.pathname === '/synthetic-private-photo') {
    if (interruptNextPhotoTransfer) {
      interruptNextPhotoTransfer = false
      return send(503, { message: 'Synthetic interrupted photo transfer' })
    }
    return response.writeHead(200, { 'content-type': 'image/webp' }).end(photo)
  }
  if (
    uri.pathname === '/functions/v1/media-gateway' &&
    identity?.id === account &&
    [photoId, cleanupPhotoId, interruptedPhotoId, coverFixtureAssetId].includes(
      json?.id,
    )
  ) {
    return send(200, { url: `${origin}/synthetic-private-photo` })
  }
  if (!identity)
    return send(401, { message: 'Synthetic fixture authorization required' })
  if (uri.pathname === '/auth/v1/user') return send(200, { user: identity })
  if (uri.pathname !== '/rest/v1/journal_entries') return send(200, [])
  if (request.method === 'GET' && interruptNextJournalDownload) {
    interruptNextJournalDownload = false
    return send(502, { message: 'Synthetic interrupted journal transfer' })
  }
  const value = (key) => uri.searchParams.get(key)?.slice(3)
  const id = value('id')
  const version = value('version')
  const owner = value('user_id')
  const matches = [...rows.values()].filter(
    (row) =>
      row.user_id === identity.id &&
      (!owner || owner === identity.id) &&
      (!id ||
        (uri.searchParams.get('id').startsWith('gt.')
          ? row.id > id
          : id === row.id)) &&
      (!version || Number(version) === row.version),
  )

  if (request.method === 'GET') {
    if (!request.headers.accept?.includes('object+json'))
      return send(200, matches)
    return matches.length
      ? send(200, matches[0])
      : send(406, { code: 'PGRST116' })
  }
  if (request.method === 'POST') {
    if (rejectJournalWrites)
      return send(503, { message: 'Synthetic synchronization interruption' })
    if (json.user_id !== identity.id) return send(403, {})
    if (rows.has(json.id)) return send(409, { code: '23505' })
  } else if (request.method === 'PATCH' && !matches.length)
    return send(406, { code: 'PGRST116' })
  const updated =
    request.method === 'POST'
      ? {
          ...json,
          version: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }
      : {
          ...matches[0],
          ...json,
          version: matches[0].version + 1,
          updated_at: new Date().toISOString(),
        }
  rows.set(updated.id, updated)
  authenticatedWrites.push([identity.id, updated.id, updated.version])
  if (dropNextResponse) {
    dropNextResponse = false
    return response.destroy()
  }
  return send(200, updated)
})

async function eventually(condition, message, limit = 25000) {
  for (const deadline = Date.now() + limit; Date.now() < deadline;) {
    if (await condition()) return
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(message)
}

async function placeCaretAtTextOffset(page, editor, text, offset) {
  assert.ok(offset >= 0 && offset <= text.length, 'caret offset is in the text')

  // A real click restores focus after autosave changes the route; DOM-only
  // focus() is unreliable in Firefox. Place the click on the measured edge of
  // the target character instead of clicking the editor center and issuing a
  // variable number of arrow presses, which produced inconsistent offsets in
  // CI. Toolbar clicks and typing/history remain real input events.
  let point = null
  let lastError = null
  for (let attempt = 0; attempt < 5 && !point; attempt += 1) {
    try {
      await editor.waitFor({ state: 'visible' })
      assert.equal(await editor.innerText(), text, 'the plain-text paragraph is available')
      await editor.scrollIntoViewIfNeeded()
      point = await editor.evaluate((root, { text: expectedText, caretOffset }) => {
        const doc = root.ownerDocument
        const walker = doc.createTreeWalker(root, 4)
        let textNode = walker.nextNode()
        while (textNode && textNode.textContent !== expectedText)
          textNode = walker.nextNode()
        if (!textNode || expectedText.length === 0) return null
        const charOffset = Math.min(caretOffset, expectedText.length - 1)
        const range = doc.createRange()
        range.setStart(textNode, charOffset)
        range.setEnd(textNode, charOffset + 1)
        const charRect = range.getBoundingClientRect()
        const inset = Math.min(0.5, charRect.width / 4)
        const x = caretOffset === expectedText.length
          ? charRect.right - inset
          : charRect.left + inset
        const y = charRect.top + charRect.height / 2
        return { x, y, hitInsideEditor: root.contains(doc.elementFromPoint(x, y)) }
      }, { text, caretOffset: offset })
    } catch (error) {
      lastError = error
      if (!String(error).includes('not attached to the DOM') || attempt === 4) throw error
      await page.waitForTimeout(0)
    }
  }
  if (!point && lastError) throw lastError
  assert.ok(point, 'the target text position can be measured')
  assert.equal(point.hitInsideEditor, true, 'the measured click hits the editor text')
  await page.mouse.click(point.x, point.y)
  const caret = await editor.evaluate((root) => {
    const doc = root.ownerDocument
    const selection = doc.getSelection()
    if (!selection?.anchorNode || !root.contains(selection.anchorNode))
      return { focused: false, collapsed: false, text: null, offset: -1 }
    return {
      focused: doc.activeElement === root,
      collapsed: selection.isCollapsed,
      text: selection.anchorNode?.textContent ?? null,
      offset: selection.anchorOffset,
    }
  })
  assert.equal(caret.focused, true, 'the filled editor has focus')
  assert.equal(caret.text, text, 'the caret is in the plain-text paragraph')
  assert.equal(caret.collapsed, true, 'the editor has a caret, not a text selection')
  assert.equal(caret.offset, offset, 'the caret is at the requested text offset')
}

async function testJournalTitleResize() {
  const titleBrowser = await browserType.launch(browserLaunchOptions())
  const widths = [320, 768, 1366]
  try {
    for (let open = 1; open <= 21; open += 1) {
      const context = await titleBrowser.newContext({
        viewport: { width: widths[0], height: 900 },
        reducedMotion: 'reduce',
      })
      await enforceCsp(context)
      const page = await context.newPage()
      const failures = []
      page.on('pageerror', (error) => failures.push(`pageerror: ${error.message}`))
      page.on('console', (message) => {
        if (
          message.type() === 'error' ||
          /ResizeObserver loop/i.test(message.text())
        )
          failures.push(`console: ${message.text()}`)
      })
      page.on('requestfailed', (request) => {
        if (new URL(request.url()).origin === origin)
          failures.push(`requestfailed: ${new URL(request.url()).pathname}`)
      })
      await page.route('**/*', (route) => {
        const requestOrigin = new URL(route.request().url()).origin
        if (requestOrigin !== origin && requestOrigin !== backendOrigin)
          return route.abort('blockedbyclient')
        return route.fallback()
      })
      try {
        const documentResponse = await page.goto(
          `${origin}/app/write?title-resize=${engine}-${open}`,
          { waitUntil: 'domcontentloaded' },
        )
        assertDocumentPolicy(documentResponse)
        const title = page.getByLabel('Entry title', { exact: true })
        const body = page.getByRole('textbox', {
          name: 'Journal body',
          exact: true,
        })
        await title.waitFor({ state: 'visible' })
        await body.waitFor({ state: 'visible' })
        for (const width of widths) {
          await page.setViewportSize({ width, height: 900 })
          await title.fill(
            `A synthetic title that wraps at narrow widths ${'and stays readable '.repeat(5)}${open}`,
          )
          await page.waitForURL(/\/app\/write\/[0-9a-f-]{36}(?:\?.*)?$/)
          await title.waitFor({ state: 'visible' })
          let stable
          try {
            stable = await page.evaluate(async () => {
              await document.fonts.ready
              await Promise.all(
                Array.from(document.images, (image) =>
                  image.decode().catch(() => undefined),
                ),
              )
              let previous = ''
              let stableFrames = 0
              for (let frame = 0; frame < 60; frame += 1) {
                await new Promise((resolve) => requestAnimationFrame(resolve))
                const field = document.querySelector('#entry-title')
                if (!field) return false
                const rect = field.getBoundingClientRect()
                const current = [
                  rect.x,
                  rect.y,
                  rect.width,
                  rect.height,
                  field.scrollHeight,
                ]
                  .map((value) => Math.round(value * 10) / 10)
                  .join(':')
                if (current === previous) stableFrames += 1
                else stableFrames = 0
                if (stableFrames >= 2) return true
                previous = current
              }
              return false
            })
          } catch (error) {
            throw new Error(
              `${engine} writer open ${open}, width ${width}, page closed ${page.isClosed()}`,
              { cause: error },
            )
          }
          assert.equal(stable, true, `${engine} title layout did not stabilize`)
          const measure = await title.evaluate((field) => ({
            width: field.clientWidth,
            clientHeight: field.clientHeight,
            scrollHeight: field.scrollHeight,
            scrollWidth: field.scrollWidth,
          }))
          assert.ok(
            measure.scrollHeight <= measure.clientHeight + 1,
            `${engine} clipped a wrapped title: ${JSON.stringify(measure)}`,
          )
          assert.ok(
            measure.scrollWidth <= measure.width + 1,
            `${engine} title overflowed horizontally: ${JSON.stringify(measure)}`,
          )
          assert.deepEqual(
            failures,
            [],
            `${engine} writer open ${open}, width ${width} reported browser errors`,
          )
        }
      } finally {
        await context.close()
      }
    }
  } finally {
    await titleBrowser.close()
  }
  console.log(`PASS ${engine} title resize: 21 fresh opens, 63 wrapped widths`)
}

async function signIn(page, address) {
  const response = await page.goto(origin + '/auth/sign-in?next=/app/settings')
  assertDocumentPolicy(response)
  await page.getByLabel('Email address').fill(address)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL('**/app/settings')
  await page.waitForFunction((address) => {
    const key = Object.keys(localStorage).find((item) =>
      item.endsWith('-auth-token'),
    )
    try {
      return (
        !!key &&
        JSON.parse(localStorage.getItem(key) ?? '{}').user?.email === address
      )
    } catch {
      return false
    }
  }, address)
  try {
    await page
      .getByRole('heading', { name: 'Make yourself at home.' })
      .waitFor()
  } catch (error) {
    console.error(
      'Post-sign-in account gate diagnostic:',
      await page.locator('body').innerText().then((text) => text.slice(-1200)),
      'synthetic auth requests:',
      backendRequests.filter((request) => request.includes('/auth/v1/')),
    )
    throw error
  }
}

async function openSettings(page) {
  await page.locator('summary[aria-label="Open account menu"]').click()
  await page.getByRole('link', { name: 'Settings & appearance' }).click()
}

async function waitForOfflineWorker(page) {
  await page.waitForFunction(async () => {
    const registration = await navigator.serviceWorker.getRegistration()
    return registration?.active?.state === 'activated'
  })
}

async function startOfflineSetup(page) {
  await page.bringToFront()
  const input = page.getByLabel('Offline passphrase')
  await input.fill('')
  await input.pressSequentially(passphrase)
  const validity = await input.evaluate((field) => ({
    valid: field.validity.valid,
    valueLength: field.value.length,
    minLength: field.minLength,
    valueMissing: field.validity.valueMissing,
    tooShort: field.validity.tooShort,
    typeMismatch: field.validity.typeMismatch,
    patternMismatch: field.validity.patternMismatch,
    validationMessage: field.validationMessage,
  }))
  assert.ok(
    validity.valid,
    `Offline passphrase should satisfy native form validation: ${JSON.stringify(validity)}`,
  )
  await input.press('Enter')
  await page.waitForFunction(
    () => {
      const field = window.document.querySelector('#offline-passphrase')
      // A valid submission resets the passphrase immediately, before download.
      return !field || field.value === ''
    },
    undefined,
    { timeout: 5000 },
  )
}

async function readStoredEntry(page, id) {
  return page.evaluate(
    ({ account, id }) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('deardaily-offline-journal')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const read = db
            .transaction('entries', 'readonly')
            .objectStore('entries')
            .get([account, id])
          read.onsuccess = () => {
            db.close()
            resolve(read.result)
          }
          read.onerror = () => reject(read.error)
        }
      }),
    { account, id },
  )
}

async function verifyRefresh(page, button, condition, message) {
  await waitForOfflineWorker(page)
  await eventually(() => button.isEnabled(), 'Journal refresh is unavailable')
  const requestOffset = backendRequests.length
  await button.press('Enter')
  try {
    // Shell preparation has its own 60-second deadline and precedes the API.
    await eventually(condition, message, 75_000)
    await eventually(() => button.isEnabled(), 'Journal refresh did not settle')
  } catch (error) {
    const diagnostic = {
      requests: backendRequests.slice(requestOffset),
      alerts: await page.getByRole('alert').allTextContents(),
      status: await page.getByRole('status').allTextContents(),
      serviceWorker: await page.evaluate(async () => {
        if (!('serviceWorker' in navigator)) return { supported: false }
        const current = await navigator.serviceWorker.getRegistration(
          window.location.href,
        )
        const registrations = await navigator.serviceWorker.getRegistrations()
        return {
          supported: true,
          controller: navigator.serviceWorker.controller?.state ?? null,
          current: current
            ? {
                scope: current.scope,
                active: current.active?.state ?? null,
                installing: current.installing?.state ?? null,
                waiting: current.waiting?.state ?? null,
              }
            : null,
          registrations: registrations.map((registration) => ({
            scope: registration.scope,
            active: registration.active?.state ?? null,
            installing: registration.installing?.state ?? null,
            waiting: registration.waiting?.state ?? null,
          })),
        }
      }),
    }
    console.error(
      'Journal refresh diagnostic:',
      JSON.stringify(diagnostic, null, 2),
    )
    throw error
  }
}

async function testOfflineUpdate() {
  // This scenario serves a different worker at the same URL. Use a fresh
  // browser, after the other scenarios finish with the original worker.
  const updateBrowser = await browserType.launch(browserLaunchOptions())
  try {
    const context = await updateBrowser.newContext()
    await enforceCsp(context)
    const page = await context.newPage()
    const browserDiagnostics = []
    page.on('pageerror', (error) => browserDiagnostics.push(error.message))
    page.on('requestfailed', (request) =>
      browserDiagnostics.push(
        `${request.method()} ${request.url()}: ${request.failure()?.errorText}`,
      ),
    )
    await signIn(page, email)
    await page.evaluate(() => navigator.serviceWorker.ready)
    try {
      await startOfflineSetup(page)
      await page
        .getByText('Journal text downloaded.', { exact: false })
        .waitFor({ timeout: 45000 })
    } catch (error) {
      console.error(
        'Offline update setup diagnostic:',
        await page
          .locator('section[aria-labelledby="offline-access"]')
          .innerText(),
        await page.locator('[role="alert"]').allTextContents(),
        'navigator.onLine:',
        await page.evaluate(() => navigator.onLine),
        'setup button disabled:',
        await page
          .getByRole('button', { name: 'Make my journal available offline' })
          .isDisabled(),
        'browser diagnostics:',
        browserDiagnostics,
      )
      throw error
    }
    await page.getByRole('link', { name: 'Open offline journal' }).click()
    await page.getByRole('link', { name: 'Write a page' }).click()
    await page.getByLabel('Entry title').waitFor()
    await setOffline(context, true)
    await page.getByLabel('Entry title').fill('App update recovery fixture')
    await page
      .getByRole('textbox', { name: 'Journal body' })
      .fill('Unsynchronized writing survives the update')
    await page
      .locator('[data-unsaved-writing="false"]')
      .waitFor({ state: 'visible' })
    const id = page.url().split('/').at(-1)
    assert.equal(rows.has(id), false)

    rejectJournalWrites = true
    await setOffline(context, false)
    await page
      .getByRole('alert')
      .getByText(/Cloud synchronization is paused/)
      .waitFor()
    const release = originalWorker.match(
      /const shellRelease = \{"version":"([^"]+)"/,
    )
    assert.ok(release, 'The offline fixture must include its versioned shell')
    const updatedVersion = release[1] + '-fixture-update'
    const updatedWorker = originalWorker
      .replace(release[1], updatedVersion)
      .concat(
        `\nself.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()))\n` +
          `self.addEventListener('message', (event) => {\n` +
          `  if (event.data === 'fixture-release-version' && event.ports[0]) event.ports[0].postMessage(shellRelease.version)\n` +
          `})\n`,
      )
    await writeFile('dist/sw.js', updatedWorker)
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration()
      if (!registration) throw new Error('Offline service worker is missing')
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(
          () => reject(new Error('The updated offline shell did not activate')),
          60_000,
        )
        registration.addEventListener(
          'updatefound',
          () => {
            const worker = registration.installing
            worker.addEventListener('statechange', () => {
              if (worker.state === 'activated') {
                clearTimeout(timeout)
                resolve()
              } else if (worker.state === 'redundant') {
                clearTimeout(timeout)
                reject(new Error('The updated offline shell was rejected'))
              }
            })
          },
          { once: true },
        )
        void registration.update().catch((error) => {
          clearTimeout(timeout)
          reject(error)
        })
      })
    })
    const activeRelease = await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const channel = new MessageChannel()
          const timeout = setTimeout(
            () => reject(new Error('Updated service worker did not respond')),
            5_000,
          )
          channel.port1.onmessage = ({ data }) => {
            clearTimeout(timeout)
            resolve(data)
          }
          void navigator.serviceWorker
            .getRegistration()
            .then((registration) =>
              registration.active.postMessage('fixture-release-version', [
                channel.port2,
              ]),
            )
        }),
    )
    assert.equal(activeRelease, updatedVersion)
    await setOffline(context, true)
    rejectJournalWrites = false
    await page.goto(origin + '/')
    await page.getByLabel('Offline passphrase').fill(passphrase)
    await page.getByRole('button', { name: 'Unlock offline journal' }).click()
    await page
      .getByRole('link', { name: 'My Journal', exact: true })
      .last()
      .click()
    await page
      .getByRole('link', { name: /App update recovery fixture/ })
      .click()
    const recoveredBody = page.getByRole('textbox', { name: 'Journal body' })
    await recoveredBody.waitFor()
    await page
      .getByText('Unsynchronized writing survives the update', { exact: true })
      .waitFor()
    assert.equal(
      await recoveredBody.innerText(),
      'Unsynchronized writing survives the update',
    )
  } finally {
    rejectJournalWrites = false
    await updateBrowser.close()
    if (originalWorker) await writeFile('dist/sw.js', originalWorker)
  }
}

async function testCoverUpload(mobile) {
  const coverBrowser = await browserType.launch(browserLaunchOptions())
  rows.set(
    coverFixtureEntryId,
    fixtureRow(coverFixtureEntryId, 'Cover fixture', 'Keep synthetic writing'),
  )
  const initialWrites = authenticatedWrites.length
  coverUploads.length = 0
  try {
    const context = await coverBrowser.newContext({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1200, height: 800 },
      hasTouch: mobile,
      ...(engine === 'firefox' ? {} : { isMobile: mobile }),
    })
    await enforceCsp(context)
    const page = await context.newPage()
    const failedRequests = []
    page.on('requestfailed', (request) => {
      failedRequests.push({
        method: request.method(),
        path: new URL(request.url()).pathname,
        error: request.failure()?.errorText ?? '',
      })
    })
    try {
      await signIn(page, email)
    } catch (error) {
      const diagnostic = await page.evaluate(() => ({
        csp: window.__dearDailyCspEvents ?? [],
        authTokenPresent: Object.keys(localStorage).some((key) =>
          key.endsWith('-auth-token'),
        ),
        path: window.location.pathname,
      }))
      throw new Error(
        `Synthetic cover sign-in failed: ${JSON.stringify({
          diagnostic,
          failedRequests,
          backendRequests: backendRequests.map((request) => {
            const [method, path] = request.split(' ')
            return { method, path: new URL(path, backendOrigin).pathname }
          }),
        })}`,
        { cause: error },
      )
    }
    await page.goto(origin + '/app/write/' + coverFixtureEntryId)
    const writing = page.getByRole('textbox', { name: 'Journal body' })
    await writing.waitFor()
    await eventually(
      async () => (await writing.innerText()) === 'Keep synthetic writing',
      'The cover fixture text did not load',
    )
    assert.equal(await writing.innerText(), 'Keep synthetic writing')
    await page.getByRole('button', { name: /Cover & page icon/ }).click()
    const input = page.getByLabel('Upload cover', { exact: true })
    await input.waitFor()
    assert.equal(await input.isEnabled(), true)
    assert.equal(await input.getAttribute('accept'), 'image/*')
    // The last cover should sit just above the bottom padding at full scroll.
    const layout = await page
      .locator('.page-style-body')
      .evaluate(async (body) => {
        const dialog = body.closest('dialog')
        // Measure after the opening transform and web fonts have settled.
        await Promise.all(
          dialog.getAnimations().map((animation) => animation.finished),
        )
        await body.ownerDocument.fonts.ready
        const header = dialog.querySelector('.modal-header')
        const gallery = body.querySelector('.cover-gallery')
        const last = [...body.querySelectorAll('.cover-gallery button')].at(-1)
        const top = header.getBoundingClientRect().top
        body.scrollTop = body.scrollHeight
        const result = {
          gap:
            body.getBoundingClientRect().bottom -
            last.getBoundingClientRect().bottom,
          heightFraction: dialog.getBoundingClientRect().height / window.innerHeight,
          headerMoved: header.getBoundingClientRect().top !== top,
          overflow: body.scrollWidth - body.clientWidth,
          columns: window
            .getComputedStyle(gallery)
            .gridTemplateColumns.split(' ').length,
        }
        body.scrollTop = 0
        return result
      })
    assert.ok(
      layout.gap >= 0 && layout.gap <= 32,
      'Gallery end clipped or padded excessively',
    )
    assert.equal(layout.headerMoved, false)
    assert.equal(layout.overflow, 0)
    if (mobile) {
      assert.equal(layout.columns, 3)
      assert.ok(layout.heightFraction <= 0.6, 'Cover picker is too tall on mobile')
    }
    // The browser must emit a filechooser from a direct click/tap. Selecting
    // files below is automation, not a physical-device picker test.
    async function choose(files) {
      await eventually(() => input.isEnabled(), 'Cover chooser stayed disabled')
      // Firefox headless does not surface its native picker as a Playwright
      // filechooser event for this visible file input. Keep Firefox coverage
      // on the actual input/change/upload path; other engines also verify the
      // user-activated picker event above the automation boundary.
      if (engine === 'firefox') {
        await input.setInputFiles(files)
        return
      }
      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        mobile && engine !== 'firefox'
          ? input.tap({ position: { x: 30, y: 20 } })
          : input.click({
              position:
                engine === 'firefox' ? { x: 12, y: 12 } : { x: 30, y: 20 },
            }),
      ])
      await chooser.setFiles(files)
    }
    const small = { name: 'cover.webp', mimeType: 'image/webp', buffer: photo }
    if (mobile) {
      await choose([])
      assert.equal(
        await input.isVisible(),
        true,
        'Picker cancellation closed the dialog',
      )
      assert.equal(coverUploads.length, 0)
      await choose({
        name: 'photo.heic',
        mimeType: 'image/heic',
        buffer: Buffer.from('0000ftypheic'),
      })
      await page.getByText(/For HEIC\/HEIF/).waitFor()
      assert.equal(coverUploads.length, 0)
      rejectNextCoverUpload = true
      await choose(small)
      await page.getByText(/Photo upload not confirmed/).waitFor()
      assert.equal(
        rows.get(coverFixtureEntryId).writing_document.page.assetId,
        photoId,
      )
      // Retry the exact same filename and bytes.
      await choose(small)
      await page
        .getByText('Cover uploaded. Changes save with your page.')
        .waitFor()
      assert.equal(coverUploads.length, 2)
      const encoded = await page.evaluate(() => {
        const canvas = window.document.createElement('canvas')
        canvas.width = 1800
        canvas.height = 1400
        const ctx = canvas.getContext('2d')
        const data = ctx.createImageData(canvas.width, canvas.height)
        let seed = 123456789
        for (let i = 0; i < data.data.length; i += 4) {
          for (let c = 0; c < 3; c++) {
            seed ^= seed << 13
            seed ^= seed >>> 17
            seed ^= seed << 5
            data.data[i + c] = seed & 255
          }
          data.data[i + 3] = 255
        }
        ctx.putImageData(data, 0, 0)
        return canvas.toDataURL('image/png').split(',')[1]
      })
      const original = Buffer.from(encoded, 'base64')
      assert.ok(original.length > 5 * 1024 * 1024)
      await choose({
        name: 'large-phone.png',
        mimeType: 'application/octet-stream',
        buffer: original,
      })
      await page
        .getByText('Cover uploaded. Changes save with your page.')
        .waitFor()
      assert.equal(coverUploads.length, 3)
      assert.ok(coverUploads.at(-1).size <= 5 * 1024 * 1024)
    } else {
      await choose(small)
      await page
        .getByText('Cover uploaded. Changes save with your page.')
        .waitFor()
      assert.equal(coverUploads.length, 1)
    }
    const position = page.getByRole('slider', { name: 'Cover position' })
    await position.press('End')
    await page.getByRole('button', { name: 'Close dialog' }).click()
    await eventually(
      () =>
        rows.get(coverFixtureEntryId).writing_document.page.assetId ===
          coverFixtureAssetId &&
        rows.get(coverFixtureEntryId).writing_document.page.position === 100,
      'Uploaded cover and its position were not persisted',
    )
    assert.equal(rows.get(coverFixtureEntryId).body, 'Keep synthetic writing')
    await page.reload()
    await writing.waitFor()
    await eventually(
      async () => (await writing.innerText()) === 'Keep synthetic writing',
      'The cover fixture text did not load after reload',
    )
    await page.getByText('Keep synthetic writing', { exact: true }).waitFor()
    assert.equal(await writing.innerText(), 'Keep synthetic writing')
    await page.locator('.editor-cover-action .writer-cover img').waitFor()
    await page.getByRole('button', { name: /Cover & page icon/ }).click()
    assert.equal(
      await page.getByRole('slider', { name: 'Cover position' }).inputValue(),
      '100',
    )
    assert.deepEqual(
      await page.evaluate(() => window.__dearDailyCspEvents),
      [],
      'Cover upload and editing run without enforced CSP violations',
    )
    console.log(
      'PASS cover upload ' +
        engine +
        (mobile ? ' mobile viewport' : ' desktop'),
    )
  } finally {
    await coverBrowser.close()
    rows.delete(coverFixtureEntryId)
    authenticatedWrites.splice(initialWrites)
    rejectNextCoverUpload = false
  }
}

async function testGuestDraftRecovery() {
  const guestProfile = await mkdtemp(join(tmpdir(), 'deardaily-guest-fixture-'))
  let guestBrowser
  try {
    guestBrowser = await browserType.launchPersistentContext(guestProfile, {
      ...browserLaunchOptions(),
      acceptDownloads: true,
    })
    await enforceCsp(guestBrowser)
    const first = guestBrowser.pages()[0] ?? (await guestBrowser.newPage())
    await first.goto(origin + '/app/write')
    const firstBody = first.getByLabel('Journal body')
    const initialText = 'Initial synthetic guest draft'
    await firstBody.fill(initialText)
    await first.waitForURL(/\/app\/write\/[0-9a-f-]{36}$/)
    const entryUrl = first.url()
    const entryId = entryUrl.split('/').at(-1)
    await first
      .getByText('Saved in this browser only.', { exact: true })
      .waitFor()
    await placeCaretAtTextOffset(first, firstBody, initialText, initialText.length)
    await first.getByRole('button', { name: 'Insert block' }).click()
    await first.getByRole('option', { name: /Bullet list/ }).click()
    await firstBody.pressSequentially(' after the menu')
    assert.equal(
      await firstBody.locator('ul > li > p').innerText(),
      'Initial synthetic guest draft after the menu',
      'the + menu preserves the active paragraph, text and caret in the list item',
    )
    assert.equal(
      await firstBody.locator(':scope > p').count(),
      0,
      'converting a paragraph does not leave a stray root paragraph',
    )
    await firstBody.press('Control+z')
    assert.equal(
      await firstBody.innerText(),
      'Initial synthetic guest draft',
      'undo restores the original writing without losing its text',
    )
    await firstBody.press('Control+Shift+z')
    assert.equal(
      await firstBody.locator('ul > li > p').innerText(),
      'Initial synthetic guest draft after the menu',
      'redo restores the list text without changing the block schema',
    )
    await first
      .getByText('Saved in this browser only.', { exact: true })
      .waitFor()

    const second = await guestBrowser.newPage()
    await second.goto(entryUrl)
    const secondBody = second.getByLabel('Journal body')
    await secondBody.locator('ul > li > p').waitFor()
    assert.equal(
      await secondBody.locator('ul > li > p').innerText(),
      'Initial synthetic guest draft after the menu',
      'the saved list survives a separate-tab reload',
    )
    await secondBody.fill('Committed tab B version')
    await second
      .getByText('Saved in this browser only.', { exact: true })
      .waitFor()
    await first.bringToFront()
    await firstBody.fill('Unsaved tab A recovery version')
    await first.getByRole('alert').waitFor()
    assert.equal(await firstBody.innerText(), 'Unsaved tab A recovery version')
    const saved = await first.evaluate(() =>
      JSON.parse(localStorage.getItem('deardaily.device-drafts.v1') ?? '[]'),
    )
    assert.equal(
      saved.find((draft) => draft.id === entryId)?.body,
      'Committed tab B version',
    )

    const downloadReady = first.waitForEvent('download')
    await first.getByRole('button', { name: 'Export current writing' }).click()
    const download = await downloadReady
    const recoveryPath = await download.path()
    assert.ok(recoveryPath, 'Recovery export has a local fixture path')
    const recovery = JSON.parse(await readFile(recoveryPath, 'utf8'))
    assert.equal(recovery.draft.body, 'Unsaved tab A recovery version')

    await second.goto(origin + '/app/write')
    await second.getByLabel('Journal body').fill('Independent entry from tab B')
    await second.waitForURL(/\/app\/write\/[0-9a-f-]{36}$/)
    const secondEntryUrl = second.url()
    const secondEntryId = secondEntryUrl.split('/').at(-1)
    await second
      .getByText('Saved in this browser only.', { exact: true })
      .waitFor()
    await first.reload()
    assert.equal(
      await first.getByLabel('Journal body').innerText(),
      'Committed tab B version',
    )
    await second.reload()
    assert.equal(
      await second.getByLabel('Journal body').innerText(),
      'Independent entry from tab B',
    )
    const allDrafts = await first.evaluate(() =>
      JSON.parse(localStorage.getItem('deardaily.device-drafts.v1') ?? '[]'),
    )
    assert.equal(
      allDrafts.find((draft) => draft.id === entryId)?.body,
      'Committed tab B version',
    )
    assert.equal(
      allDrafts.find((draft) => draft.id === secondEntryId)?.body,
      'Independent entry from tab B',
    )
    console.log(
      'PASS ' +
        engine +
        ' guest draft reload, two-tab conflict recovery, export and independent-entry merge',
    )
  } finally {
    await guestBrowser?.close()
    await rm(guestProfile, { recursive: true, force: true })
  }
}

async function testGuestListConversions(context) {
  const cases = [
    {
      name: 'Bullet list',
      item: 'ul:not([data-type="taskList"]) > li > p',
      list: 'ul:not([data-type="taskList"])',
      itemCount: 'ul:not([data-type="taskList"]) > li',
    },
    {
      name: 'Numbered list',
      item: 'ol > li > p',
      list: 'ol',
      itemCount: 'ol > li',
    },
    {
      name: 'Checklist',
      item: 'ul[data-type="taskList"] li > div > p',
      list: 'ul[data-type="taskList"]',
      itemCount: 'ul[data-type="taskList"] li',
    },
  ]
  for (const [index, item] of cases.entries()) {
    const page = await context.newPage()
    try {
      await page.goto(`${origin}/app/write?list-fixture=${index}`)
      const body = page.getByRole('textbox', {
        name: 'Journal body',
        exact: true,
      })
      await body.waitFor()
      const source = 'Keep the middle and preserve the ending.'
      const insertion = source.indexOf('middle')
      await body.fill(source)
      await page.waitForURL(/\/app\/write\/[0-9a-f-]{36}(?:\?.*)?$/)
      await placeCaretAtTextOffset(page, body, source, insertion)
      const beforeMenu = await body.evaluate((element) => {
        const selection = window.getSelection()
        return {
          focused: document.activeElement === element,
          text: selection?.anchorNode?.textContent,
          offset: selection?.anchorOffset,
        }
      })
      assert.equal(beforeMenu.focused, true, `${engine} caret lost focus`)
      assert.equal(beforeMenu.text, source, `${engine} caret left the source text`)
      assert.equal(beforeMenu.offset, insertion, `${engine} caret missed the middle`)

      await page.getByRole('button', { name: 'Insert block' }).click()
      await page.getByRole('option', { name: new RegExp(item.name) }).click()
      await body.pressSequentially(' inserted now')
      const firstItem = body.locator(item.item)
      const expected = `${source.slice(0, insertion)} inserted now${source.slice(insertion)}`
      assert.equal(await body.locator(item.itemCount).count(), 1, `${item.name} should be one list item`)
      assert.equal(await firstItem.innerText(), expected)
      assert.equal(await body.locator(item.list).count(), 1)
      assert.equal(await body.locator(':scope > p').count(), 0)

      await body.pressSequentially(' after focus')
      const afterFocus = `${source.slice(0, insertion)} inserted now after focus${source.slice(insertion)}`
      assert.equal(await firstItem.innerText(), afterFocus)
      await page.getByText('Saved in this browser only.', { exact: true }).waitFor()

      await body.press('Control+z')
      assert.equal(await body.innerText(), source, `${item.name} undo did not restore the paragraph`)
      await body.press('Control+Shift+z')
      assert.equal(await firstItem.innerText(), afterFocus, `${item.name} redo did not restore writing`)

      await body.press('Enter')
      await body.pressSequentially('next item')
      assert.equal(await body.locator(item.itemCount).count(), 2)
      const afterEnter = await body.locator(item.item).allTextContents()
      assert.deepEqual(afterEnter, [
        `${source.slice(0, insertion)} inserted now after focus`,
        `next item${source.slice(insertion)}`,
      ])
      await page.getByText('Saved in this browser only.', { exact: true }).waitFor()

      await page.reload()
      const reloaded = page.getByRole('textbox', {
        name: 'Journal body',
        exact: true,
      })
      await reloaded.locator(item.item).nth(1).waitFor()
      assert.deepEqual(await reloaded.locator(item.item).allTextContents(), afterEnter)
      console.log(`PASS ${engine} guest ${item.name}: caret, text, history, Enter, autosave and reload`)
    } finally {
      await page.close()
    }
  }
}

const build = spawnSync('npm', ['run', 'build'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_ENABLE_OFFLINE_JOURNAL: 'true',
    VITE_ENABLE_JOURNALS: 'true',
    VITE_ENABLE_RICH_EDITOR: 'true',
    VITE_ENABLE_MEDIA: 'true',
    VITE_ALLOW_SIGNUP: 'false',
    VITE_SUPABASE_URL: origin,
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_syntheticfixturekey',
    VITE_TURNSTILE_SITE_KEY: '',
  },
})
assert.equal(build.status, 0, 'Offline browser fixture build failed')

const profile = await mkdtemp(join(tmpdir(), 'deardaily-offline-fixture-'))
let browser
let preview
let originalWorker
try {
  const html = await readFile('dist/index.html', 'utf8')
  assert.ok(html.includes('/assets/'), 'Build the production fixture first')
  originalWorker = await readFile('dist/sw.js', 'utf8')
  await new Promise((resolve, reject) => {
    backend.once('error', reject)
    backend.listen(54321, '127.0.0.1', resolve)
  })
  preview = await securityPreview(previewPort, browserPolicy, {
    '/auth/v1': { target: backendOrigin },
    '/rest/v1': { target: backendOrigin },
    '/functions/v1': { target: backendOrigin },
    '/synthetic-private-photo': { target: backendOrigin },
  })

  await testJournalTitleResize()
  await testCoverUpload(true)
  await testCoverUpload(false)
  await testGuestDraftRecovery()
  const listProfile = await mkdtemp(join(tmpdir(), 'deardaily-list-fixture-'))
  browser = await browserType.launchPersistentContext(
    listProfile,
    browserLaunchOptions(),
  )
  await enforceCsp(browser)
  try {
    await testGuestListConversions(browser)
  } finally {
    await browser.close()
    browser = undefined
    await rm(listProfile, { recursive: true, force: true })
  }

  browser = await browserType.launchPersistentContext(
    profile,
    browserLaunchOptions(),
  )
  await enforceCsp(browser)
  const first = browser.pages()[0] ?? (await browser.newPage())
  await first.addInitScript(() => {
    if (!navigator.storage)
      Object.defineProperty(navigator, 'storage', {
        configurable: true,
        value: {},
      })
    Object.defineProperty(navigator.storage, 'persist', {
      configurable: true,
      value: async () => false,
    })
    Object.defineProperty(navigator.storage, 'persisted', {
      configurable: true,
      value: async () => false,
    })
  })
  await signIn(first, email)
  await first.evaluate(() => navigator.serviceWorker.ready)
  await first.waitForFunction(() => navigator.serviceWorker.controller !== null)
  try {
    await startOfflineSetup(first)
    await first
      .getByText('Journal text downloaded.', { exact: false })
      .waitFor({ timeout: 45000 })
  } catch (error) {
    console.error(
      'Initial offline setup diagnostic:',
      (await first.locator('body').innerText()).slice(-1200),
      await first.locator('[role="alert"]').allTextContents(),
      'navigator.onLine:',
      await first.evaluate(() => navigator.onLine),
    )
    throw error
  }
  await first.getByText(/Persistent storage was not granted/).waitFor()
  await first
    .getByRole('button', { name: 'Download photos and recordings' })
    .click()
  await first
    .getByText('Downloaded photos and recordings are available offline.')
    .waitFor()
  await first.getByRole('link', { name: 'Open offline journal' }).click()
  await first.getByRole('link', { name: /Downloaded fixture/ }).waitFor()
  await first.evaluate(async () => {
    const previous = await caches.open('deardaily-shell-previous-fixture')
    await previous.put(
      '/assets/previous-release-editor.js',
      new Response('previous editor release', {
        headers: { 'content-type': 'text/javascript' },
      }),
    )
  })
  await setOffline(browser, true)
  await first.goto(origin + '/')
  assert.equal(
    await first.evaluate(() =>
      fetch('/assets/previous-release-editor.js').then((response) =>
        response.text(),
      ),
    ),
    'previous editor release',
  )
  await first.getByLabel('Offline passphrase').fill(passphrase)
  await first.getByRole('button', { name: 'Unlock offline journal' }).click()
  await first.getByRole('link', { name: /Downloaded fixture/ }).waitFor()
  await first.getByRole('link', { name: /Downloaded fixture/ }).click()
  await first.locator('.writer-cover img[src^="blob:"]').waitFor()
  const body = first.getByRole('textbox', { name: 'Journal body' })
  await body.fill('Downloaded fixture edited offline')
  await first
    .locator('[data-unsaved-writing="false"]')
    .waitFor({ state: 'visible' })
  await first
    .getByRole('link', { name: 'My Journal', exact: true })
    .last()
    .click()
  await first.getByRole('link', { name: 'Write a page' }).click()
  await first.getByLabel('Entry title').fill('Offline fixture created')
  await body.fill('Private encrypted body 🪶')
  await first.getByRole('button', { name: /Cover & page icon/ }).click()
  await first.getByRole('button', { name: 'Emoji', exact: true }).click()
  await first.getByRole('button', { name: 'Use 🐱', exact: true }).click()
  await first.getByRole('button', { name: 'Close dialog' }).click()
  await first.waitForURL(/\/app\/write\/[0-9a-f-]{36}$/)
  await first
    .locator('[data-unsaved-writing="false"]')
    .waitFor({ state: 'visible' })
  const createdUrl = first.url()
  const offlineId = createdUrl.split('/').at(-1)
  assert.equal(rows.has(offlineId), false)

  const privatePlaintext = await first.evaluate(async () => {
    const records = await new Promise((resolve, reject) => {
      const open = indexedDB.open('deardaily-offline-journal')
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const db = open.result
        const read = db
          .transaction(['entries', 'vaults'])
          .objectStore('entries')
          .getAll()
        read.onsuccess = () => {
          db.close()
          resolve(read.result)
        }
        read.onerror = () => reject(read.error)
      }
    })
    const cacheUrls = (
      await Promise.all(
        (await caches.keys()).map(async (key) =>
          (await (await caches.open(key)).keys()).map((request) => request.url),
        ),
      )
    ).flat()
    return {
      records: records.length,
      plaintext:
        records.some(
          ({ encrypted }) =>
            new TextDecoder()
              .decode(encrypted.ciphertext)
              .includes('Private encrypted body') ||
            JSON.stringify(encrypted).includes('Private encrypted body'),
        ) ||
        JSON.stringify(records).includes('Private encrypted body') ||
        JSON.stringify(localStorage).includes('Private encrypted body'),
      privateCache: cacheUrls.some((url) =>
        /127\.0\.0\.1:54321|\/auth\/|\/rest\/|\/app\/write/.test(url),
      ),
    }
  })
  assert.equal(privatePlaintext.records, 2)
  assert.equal(privatePlaintext.plaintext, false)
  assert.equal(privatePlaintext.privateCache, false)
  await first
    .getByRole('link', { name: 'My Journal', exact: true })
    .last()
    .click()
  await openSettings(first)
  const download = first.waitForEvent('download')
  await first
    .getByRole('button', { name: 'Export downloaded writing (JSON)' })
    .click()
  const saved = await download
  const exported = JSON.parse(await readFile(await saved.path(), 'utf8'))
  assert.equal(exported.includes_media, false)
  assert.ok(
    exported.entries.some(
      ({ draft }) => draft.body === 'Private encrypted body 🪶',
    ),
  )
  const authKeys = await first.evaluate(() =>
    Object.keys(localStorage).filter((key) => key.endsWith('-auth-token')),
  )
  assert.ok(authKeys.length, 'Synthetic authenticated session was persisted')
  // Simulate an expired/revoked live session without touching the offline vault.
  await first.evaluate(
    (keys) => keys.forEach((key) => localStorage.removeItem(key)),
    authKeys,
  )
  await browser.close()

  browser = await browserType.launchPersistentContext(
    profile,
    browserLaunchOptions(),
  )
  await enforceCsp(browser)
  await setOffline(browser, true)
  const second = browser.pages()[0] ?? (await browser.newPage())
  await second.goto(createdUrl)
  await second
    .getByLabel('Offline passphrase')
    .fill('synthetic incorrect passphrase')
  await second.getByRole('button', { name: 'Unlock offline journal' }).click()
  await second
    .getByText('Could not open or update the offline journal.', {
      exact: false,
    })
    .waitFor()
  await second.getByLabel('Offline passphrase').fill(passphrase)
  await second.getByRole('button', { name: 'Unlock offline journal' }).click()
  const reopened = second.getByRole('textbox', { name: 'Journal body' })
  await reopened.waitFor()
  assert.equal(await reopened.innerText(), 'Private encrypted body 🪶')
  await second.getByRole('button', { name: '🐱 Cover & page icon' }).waitFor()

  rows.set(entryId, {
    ...rows.get(entryId),
    body: 'Concurrent cloud revision',
    writing_document: {
      ...rows.get(entryId).writing_document,
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Concurrent cloud revision' }],
          },
        ],
      },
    },
    version: 2,
  })
  dropNextResponse = true
  await setOffline(browser, false)
  await second.bringToFront()
  await second.evaluate(() => window.dispatchEvent(new Event('focus')))
  const signInLink = second.getByRole('link', {
    name: 'Sign in to sync this page',
  })
  await signInLink.waitFor()
  await signInLink.click()
  await second.getByLabel('Email address').fill(email)
  await second.getByLabel('Password', { exact: true }).fill(password)
  await second.getByRole('button', { name: 'Sign in', exact: true }).click()
  await second.waitForURL('**/app/settings')
  await second.getByRole('link', { name: 'Open offline journal' }).click()
  await second.getByRole('link', { name: /Offline fixture created/ }).click()
  await second.getByRole('textbox', { name: 'Journal body' }).waitFor()
  try {
    await eventually(
      () => rows.has(offlineId),
      'Offline entry did not upload',
      25_000,
    )
  } catch (error) {
    console.error(
      'Sync diagnostic:',
      (await second.locator('body').innerText()).slice(-1800),
      'navigator.onLine:',
      await second.evaluate(() => navigator.onLine),
      'sync status:',
      await second.locator('[role="status"]').allTextContents(),
      'writes:',
      authenticatedWrites.length,
    )
    throw error
  }
  await second
    .getByRole('link', { name: 'My Journal', exact: true })
    .last()
    .click()
  const downloaded = second.getByRole('link', { name: /Downloaded fixture/ })
  await downloaded
    .getByText('Review conflicting versions')
    .waitFor({ timeout: 30000 })
  await downloaded.click()
  await second
    .getByText('The cloud entry changed while you were editing.', {
      exact: false,
    })
    .waitFor()
  assert.equal(await reopened.innerText(), 'Downloaded fixture edited offline')
  assert.equal(rows.get(entryId).body, 'Concurrent cloud revision')
  await second.getByText('Read the cloud version', { exact: true }).click()
  await second.getByText('Concurrent cloud revision', { exact: true }).waitFor()
  second.once('dialog', (dialog) => dialog.accept())
  await second
    .getByRole('button', { name: 'Use cloud version on this device' })
    .click()
  await eventually(
    async () => (await reopened.innerText()) === 'Concurrent cloud revision',
    'The chosen cloud version did not replace the local entry',
  )

  await second
    .getByRole('link', { name: 'My Journal', exact: true })
    .last()
    .click()
  assert.equal(
    authenticatedWrites.filter(([, id]) => id === offlineId).length,
    1,
  )
  assert.equal(rows.size, 2)

  await setOffline(browser, true)
  const otherTab = await browser.newPage()
  // Exercise the IndexedDB fallback even when cross-tab notifications are unavailable.
  await otherTab.addInitScript(() => {
    Object.defineProperty(window, 'BroadcastChannel', { value: undefined })
  })
  await otherTab.goto(createdUrl)
  await otherTab.getByLabel('Offline passphrase').fill(passphrase)
  await otherTab.getByRole('button', { name: 'Unlock offline journal' }).click()
  const otherBody = otherTab.getByRole('textbox', { name: 'Journal body' })
  await otherBody.waitFor()
  await second.getByRole('link', { name: /Offline fixture created/ }).click()
  await reopened.fill('First tab durable edit')
  await second
    .locator('[data-unsaved-writing="false"]')
    .waitFor({ state: 'visible' })
  await otherBody.fill('Second tab durable recovery')
  await otherTab
    .getByText('Another tab changed this page.', { exact: false })
    .waitFor()
  await otherTab.reload()
  await otherTab.getByLabel('Offline passphrase').fill(passphrase)
  await otherTab.getByRole('button', { name: 'Unlock offline journal' }).click()
  await otherBody.waitFor()
  assert.equal(await otherBody.innerText(), 'Second tab durable recovery')
  assert.equal(await reopened.innerText(), 'First tab durable edit')
  await otherTab.close()
  await setOffline(browser, false)
  await signIn(second, otherEmail)
  assert.equal(
    await second
      .getByRole('button', { name: 'Unlock offline journal' })
      .count(),
    0,
  )
  await signIn(second, email)
  try {
    await second
      .getByText('Journal text downloaded.', { exact: false })
      .waitFor()
  } catch (error) {
    const state = await second.evaluate(async () => {
      const sessionKey = Object.keys(localStorage).find((key) =>
        key.endsWith('-auth-token'),
      )
      let sessionUserId
      try {
        sessionUserId = sessionKey
          ? JSON.parse(localStorage.getItem(sessionKey) ?? '{}').user?.id
          : undefined
      } catch {
        sessionUserId = undefined
      }
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('deardaily-offline-journal', 2)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      try {
        const vaults = await new Promise((resolve, reject) => {
          const request = database
            .transaction('vaults', 'readonly')
            .objectStore('vaults')
            .getAll()
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
        return { sessionUserId, vaults }
      } finally {
        database.close()
      }
    })
    console.error(
      'Account-switch offline restore diagnostic:',
      (await second.locator('body').innerText()).slice(-2400),
      state,
    )
    throw error
  }
  await second.getByLabel('Offline passphrase').fill(passphrase)
  await second.getByRole('button', { name: 'Unlock offline journal' }).click()
  const openJournal = second.getByRole('link', {
    name: 'Open offline journal',
  })
  try {
    await openJournal.waitFor({ state: 'visible', timeout: 25000 })
  } catch (error) {
    console.error(
      'Account-switch offline restore diagnostic:',
      (await second.locator('body').innerText()).slice(-2400),
    )
    throw error
  }
  await openJournal.click()
  await openSettings(second)
  const refresh = second.getByRole('button', {
    name: 'Refresh journal download',
  })

  rows.set(
    quotaEntryId,
    fixtureRow(quotaEntryId, 'Quota fixture', 'Original quota fixture'),
  )
  await verifyRefresh(
    second,
    refresh,
    async () => (await readStoredEntry(second, quotaEntryId)) !== undefined,
    'Initial quota fixture was not persisted in IndexedDB',
  )
  if (engine === 'chromium') {
    const cdp = await browser.newCDPSession(second)
    const storage = await cdp.send('Storage.getUsageAndQuota', { origin })
    const originalQuota = storage.quota
    await cdp.send('Storage.overrideQuotaForOrigin', {
      origin,
      quotaSize: Math.ceil(storage.usage) + 32 * 1024,
    })
    const largeBody = 'quota exhaustion fixture '.repeat(100_000)
    rows.set(
      quotaEntryId,
      fixtureRow(quotaEntryId, 'Quota fixture', largeBody, photoId, 2),
    )
    try {
      await refresh.click()
      const quotaAlert = second
        .getByRole('alert')
        .getByText(
          /Offline pages could not be prepared\. Check your connection and storage/,
        )
      await quotaAlert.waitFor()
      if (!(await quotaAlert.count())) {
        console.error(
          'Quota override diagnostic:',
          await cdp.send('Storage.getUsageAndQuota', { origin }),
          await second.locator('[role="alert"]').allTextContents(),
        )
      }
      assert.ok(
        await quotaAlert.count(),
        'Browser quota exhaustion during shell preparation was not surfaced',
      )
    } finally {
      await cdp.send('Storage.overrideQuotaForOrigin', {
        origin,
        quotaSize: originalQuota,
      })
      await cdp.detach()
    }
    await second.getByRole('link', { name: 'Open offline journal' }).click()
    await second.getByRole('link', { name: /Quota fixture/ }).click()
    assert.equal(
      await second.getByRole('textbox', { name: 'Journal body' }).innerText(),
      'Original quota fixture',
      'Actual Chromium quota exhaustion must preserve prior writing',
    )
    await openSettings(second)
    await eventually(() => refresh.isEnabled(), 'Quota failure did not settle')
  }
  rows.set(
    quotaEntryId,
    fixtureRow(
      quotaEntryId,
      'Quota fixture',
      'Updated quota fixture after retry',
      photoId,
      2,
    ),
  )
  await second.evaluate((id) => {
    const original = IDBObjectStore.prototype.put
    window.__quotaFailure = { id, armed: true }
    IDBObjectStore.prototype.put = function (value, ...args) {
      if (
        this.name === 'entries' &&
        value?.id === window.__quotaFailure.id &&
        window.__quotaFailure.armed
      ) {
        window.__quotaFailure.armed = false
        throw new DOMException(
          'Synthetic storage quota exhausted',
          'QuotaExceededError',
        )
      }
      return original.call(this, value, ...args)
    }
  }, quotaEntryId)
  await refresh.click()
  await second
    .getByRole('alert')
    .getByText(/Check your passphrase and device storage/)
    .waitFor()
  assert.equal(
    await second.evaluate(() => window.__quotaFailure.armed),
    false,
    'The quota fault must interrupt an IndexedDB entry write',
  )
  await second.getByRole('link', { name: 'Open offline journal' }).click()
  await second.getByRole('link', { name: /Quota fixture/ }).click()
  assert.equal(
    await second.getByRole('textbox', { name: 'Journal body' }).innerText(),
    'Original quota fixture',
    'Quota exhaustion must preserve the previous local writing',
  )
  await openSettings(second)
  await second.evaluate(() => {
    window.__quotaFailure.armed = false
  })
  const quotaStampBeforeRetry = (await readStoredEntry(second, quotaEntryId))
    .stamp
  await verifyRefresh(
    second,
    refresh,
    async () => {
      const entry = await readStoredEntry(second, quotaEntryId)
      return !!entry && entry.stamp !== quotaStampBeforeRetry
    },
    'Quota retry did not commit the refreshed encrypted entry to IndexedDB',
  )
  await second.reload()
  await waitForOfflineWorker(second)
  await second.getByLabel('Offline passphrase').fill(passphrase)
  await second.getByRole('button', { name: 'Unlock offline journal' }).click()
  await second.getByRole('link', { name: 'Open offline journal' }).click()
  await second.getByRole('link', { name: /Quota fixture/ }).click()
  assert.equal(
    await second.getByRole('textbox', { name: 'Journal body' }).innerText(),
    'Updated quota fixture after retry',
    'The retried journal content must persist in IndexedDB across reload',
  )
  await openSettings(second)

  rows.set(
    interruptedEntryId,
    fixtureRow(
      interruptedEntryId,
      'Interrupted download fixture',
      'Transfer retry',
    ),
  )
  interruptNextJournalDownload = true
  backendRequests.length = 0
  await refresh.click()
  try {
    await second
      .getByRole('alert')
      .getByText(/Could not download the journal\. Retry/)
      .waitFor({ timeout: 10000 })
  } catch (error) {
    console.error(
      'Interrupted journal diagnostic:',
      await second.locator('[role="alert"]').allTextContents(),
      'backend requests:',
      backendRequests,
      'interruption still armed:',
      interruptNextJournalDownload,
    )
    throw error
  }
  const interruptedEntry = await second.evaluate(
    ({ id, account }) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('deardaily-offline-journal')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const read = db
            .transaction('entries')
            .objectStore('entries')
            .get([account, id])
          read.onsuccess = () => {
            db.close()
            resolve(read.result)
          }
          read.onerror = () => reject(read.error)
        }
      }),
    { id: interruptedEntryId, account },
  )
  assert.equal(interruptedEntry, undefined)
  await verifyRefresh(
    second,
    refresh,
    async () =>
      (await readStoredEntry(second, interruptedEntryId)) !== undefined,
    'Interrupted journal retry did not persist its entry',
  )
  const retriedEntry = await second.evaluate(
    ({ id, account }) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('deardaily-offline-journal')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const read = db
            .transaction('entries')
            .objectStore('entries')
            .get([account, id])
          read.onsuccess = () => {
            db.close()
            resolve(read.result)
          }
          read.onerror = () => reject(read.error)
        }
      }),
    { id: interruptedEntryId, account },
  )
  if (!retriedEntry)
    console.error(
      'Interrupted journal retry result:',
      backendRequests,
      'interruption still armed:',
      interruptNextJournalDownload,
      'refresh enabled:',
      await refresh.isEnabled(),
      'alerts:',
      await second.locator('[role="alert"]').allTextContents(),
    )
  assert.ok(retriedEntry, 'Interrupted journal retry must store the new row')
  await second.getByRole('link', { name: 'Open offline journal' }).click()
  await second
    .getByRole('link', { name: /Interrupted download fixture/ })
    .waitFor()
  await openSettings(second)

  rows.set(
    interruptedPhotoEntryId,
    fixtureRow(
      interruptedPhotoEntryId,
      'Interrupted photo fixture',
      'Photo transfer retry',
      interruptedPhotoId,
    ),
  )
  await verifyRefresh(
    second,
    refresh,
    async () =>
      (await readStoredEntry(second, interruptedPhotoEntryId)) !== undefined,
    'Interrupted photo fixture entry was not persisted',
  )
  interruptNextPhotoTransfer = true
  await second
    .getByRole('button', { name: 'Download photos and recordings' })
    .click()
  await second.getByRole('alert').waitFor()
  const interruptedMedia = await second.evaluate(
    ({ id, account }) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('deardaily-offline-journal')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const read = db
            .transaction('media')
            .objectStore('media')
            .get([account, id])
          read.onsuccess = () => {
            db.close()
            resolve(read.result)
          }
          read.onerror = () => reject(read.error)
        }
      }),
    { id: interruptedPhotoId, account },
  )
  assert.equal(interruptedMedia, undefined)
  await second
    .getByRole('button', { name: 'Download photos and recordings' })
    .click()
  await second
    .getByText('Downloaded photos and recordings are available offline.')
    .waitFor()

  rows.set(cleanupEntryId, {
    id: cleanupEntryId,
    user_id: account,
    title: 'Media cleanup fixture',
    body: 'A separate attachment tests deletion cleanup.',
    mood: 'Calm',
    tags: [],
    category: 'Personal',
    entry_date: '2026-01-02',
    status: 'saved',
    version: 1,
    created_at: '2026-01-02T00:00:00Z',
    updated_at: '2026-01-02T00:00:00Z',
    writing_document: {
      version: 1,
      page: { cover: 'upload', assetId: cleanupPhotoId, position: 50 },
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'A separate attachment tests deletion cleanup.',
              },
            ],
          },
        ],
      },
    },
    cover_preset: null,
    page_icon: null,
  })
  await verifyRefresh(
    second,
    refresh,
    async () => (await readStoredEntry(second, cleanupEntryId)) !== undefined,
    'Media cleanup fixture entry was not persisted',
  )
  await second
    .getByRole('button', { name: 'Download photos and recordings' })
    .click()
  await second
    .getByText('Downloaded photos and recordings are available offline.')
    .waitFor()
  const mediaRecords = () =>
    second.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open('deardaily-offline-journal')
          request.onerror = () => reject(request.error)
          request.onsuccess = () => {
            const db = request.result
            const read = db.transaction('media').objectStore('media').getAll()
            read.onsuccess = () => {
              db.close()
              resolve(read.result.map(({ id }) => id).sort())
            }
            read.onerror = () => reject(read.error)
          }
        }),
    )
  assert.deepEqual(
    await mediaRecords(),
    [photoId, cleanupPhotoId, interruptedPhotoId].sort(),
  )
  rows.delete(cleanupEntryId)
  await verifyRefresh(
    second,
    refresh,
    async () =>
      !(await readStoredEntry(second, cleanupEntryId)) &&
      !(await mediaRecords()).includes(cleanupPhotoId),
    'Deleted media cleanup fixture or its orphaned media remained in IndexedDB',
  )
  await second.getByRole('link', { name: 'Open offline journal' }).click()
  assert.equal(
    await second.getByRole('link', { name: /Media cleanup fixture/ }).count(),
    0,
  )
  assert.deepEqual(
    await mediaRecords(),
    [photoId, interruptedPhotoId].sort(),
    'Remote deletion must remove orphaned encrypted device media',
  )
  await openSettings(second)
  await second.getByRole('button', { name: 'Lock journal' }).click()
  await second
    .getByLabel('Offline passphrase')
    .fill('incorrect test passphrase')
  await second.getByRole('button', { name: 'Unlock offline journal' }).click()
  await second.getByRole('alert').waitFor()
  assert.equal(
    await second.getByRole('link', { name: 'Open offline journal' }).count(),
    0,
    'An incorrect offline passphrase must not unlock journal content',
  )
  await second.getByLabel('Offline passphrase').fill(passphrase)
  await second.getByRole('button', { name: 'Unlock offline journal' }).click()
  await second.getByRole('link', { name: 'Open offline journal' }).waitFor()

  const signOutContext = await browser.browser().newContext()
  await enforceCsp(signOutContext)
  try {
    const signOutPage = await signOutContext.newPage()
    await signIn(signOutPage, email)
    await signOutPage.evaluate(() => navigator.serviceWorker.ready)
    await startOfflineSetup(signOutPage)
    await signOutPage
      .getByText('Journal text downloaded.', { exact: false })
      .waitFor({ timeout: 45000 })
    await signOutPage
      .getByRole('link', { name: 'Open offline journal' })
      .click()
    await signOutPage.locator('summary[aria-label="Open account menu"]').click()
    await signOutPage.getByRole('button', { name: 'Sign out' }).click()
    await signOutPage
      .getByRole('alert')
      .getByText(/Pending writing must sync or be resolved/)
      .waitFor()
    const retainedSession = await signOutPage.evaluate(() => {
      const key = Object.keys(localStorage).find((item) =>
        item.endsWith('-auth-token'),
      )
      try {
        return JSON.parse(localStorage.getItem(key ?? '') ?? '{}').user?.email
      } catch {
        return undefined
      }
    })
    assert.equal(
      retainedSession,
      email,
      'Sign-out must leave the authenticated session intact while the vault exists',
    )
    const retained = await signOutPage.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open('deardaily-offline-journal')
          request.onerror = () => reject(request.error)
          request.onsuccess = () => {
            const db = request.result
            const tx = db.transaction(['vaults', 'entries'])
            const vaults = tx.objectStore('vaults').getAll()
            const entries = tx.objectStore('entries').getAll()
            tx.oncomplete = () => {
              db.close()
              resolve({
                vaults: vaults.result.length,
                entries: entries.result.length,
              })
            }
            tx.onabort = () => reject(tx.error)
          }
        }),
    )
    assert.ok(retained.vaults > 0 && retained.entries > 0)
    await signOutPage
      .getByRole('alert')
      .getByRole('link', { name: 'Offline settings' })
      .click()
    try {
      await signOutPage
        .getByRole('button', { name: 'Remove offline data' })
        .waitFor({ timeout: 5000 })
    } catch (error) {
      console.error(
        'Offline settings after denied sign-out diagnostic:',
        signOutPage.url(),
        await signOutPage.locator('body').innerText().then((text) => text.slice(-1500)),
      )
      throw error
    }
    signOutPage.once('dialog', (dialog) => dialog.accept())
    await signOutPage
      .getByRole('button', { name: 'Remove offline data' })
      .click()
    await signOutPage
      .getByText(/Use a separate passphrase of at least 16 characters/)
      .waitFor()
    assert.ok(
      rows.size > 0,
      'Removing device data must not delete cloud entries',
    )
    const finishSignOut = signOutPage.getByRole('button', { name: 'Sign out' })
    if (!(await finishSignOut.isVisible()))
      await signOutPage
        .locator('summary[aria-label="Open account menu"]')
        .click()
    await finishSignOut.click()
    await signOutPage.locator('summary[aria-label="Open account menu"]').click()
    await signOutPage.getByRole('link', { name: 'Sign in' }).waitFor()
  } finally {
    await signOutContext.close()
  }

  const migrationContext = await browser.browser().newContext()
  await enforceCsp(migrationContext)
  try {
    const migrationPage = await migrationContext.newPage()
    await migrationPage.route('**/assets/**', (route) => route.abort())
    await migrationPage.goto(origin)
    const legacyAccount = 'ff000000-0000-4000-8000-000000000001'
    await migrationPage.evaluate(
      ({ account }) =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open('deardaily-offline-journal', 1)
          request.onupgradeneeded = () => {
            const db = request.result
            db.createObjectStore('vaults', { keyPath: 'account' })
            db.createObjectStore('entries', {
              keyPath: ['account', 'id'],
            }).createIndex('account', 'account')
          }
          request.onerror = () => reject(request.error)
          request.onsuccess = () => {
            const db = request.result
            const tx = db.transaction(['vaults', 'entries'], 'readwrite')
            tx.objectStore('vaults').put({ account, complete: true })
            tx.objectStore('entries').put({
              account,
              id: 'legacy-entry',
              stamp: 'legacy-stamp',
              encrypted: {},
            })
            tx.oncomplete = () => {
              db.close()
              resolve()
            }
            tx.onabort = () => reject(tx.error)
          }
        }),
      { account: legacyAccount },
    )
    await migrationPage.unrouteAll()
    await migrationPage.goto(origin + '/?legacy-migration-fixture=1')
    const readMigrated = () =>
      migrationPage.evaluate(
        (account) =>
          new Promise((resolve, reject) => {
            const request = indexedDB.open('deardaily-offline-journal')
            request.onerror = () => reject(request.error)
            request.onsuccess = () => {
              const db = request.result
              const tx = db.transaction(['vaults', 'entries'], 'readonly')
              const vaultRequest = tx.objectStore('vaults').get(account)
              const entryRequest = tx
                .objectStore('entries')
                .get([account, 'legacy-entry'])
              tx.oncomplete = () => {
                resolve({
                  version: db.version,
                  vault: vaultRequest.result,
                  entry: entryRequest.result,
                })
                db.close()
              }
              tx.onabort = () => reject(tx.error)
            }
          }),
        legacyAccount,
      )
    await eventually(
      async () => (await readMigrated()).version === 2,
      'The app did not upgrade the legacy offline database',
    )
    const migrated = await readMigrated()
    assert.equal(migrated.version, 2)
    assert.ok(migrated.vault.id, 'Migration assigns the legacy vault an id')
    assert.equal(migrated.entry.stamp, 'legacy-stamp')
  } finally {
    await migrationContext.close()
  }
  await browser.close()
  browser = undefined
  await testOfflineUpdate()
  console.log(
    'PASS ' +
      engine +
      ' offline navigation, edits, restart/unlock, encrypted storage, quota rejection, interrupted transfers, dirty-writing app update, persistence status, wrong-passphrase lockout, schema migration, sync retry, cloud conflict, two-tab recovery, sign-out, account switching and deletion cleanup',
  )
} finally {
  await browser?.close()
  if (originalWorker) await writeFile('dist/sw.js', originalWorker)
  await preview?.close()
  backend.close()
  await rm(profile, { recursive: true, force: true })
}
