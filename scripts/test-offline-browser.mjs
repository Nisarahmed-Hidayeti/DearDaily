/* global process, console, window, Buffer, URL, setTimeout, fetch, navigator, indexedDB, caches, localStorage, TextDecoder, Response, Event */
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'

const engine = process.env.DEARDAILY_TEST_BROWSER ?? 'chromium'
const browserType = { chromium, firefox, webkit }[engine]
assert.ok(browserType, 'Choose chromium, firefox or webkit')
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
const account = 'aa000000-0000-4000-8000-000000000001'
const entryId = 'bb000000-0000-4000-8000-000000000001'
const photoId = 'cc000000-0000-4000-8000-000000000001'
const cleanupEntryId = 'dd000000-0000-4000-8000-000000000001'
const cleanupPhotoId = 'ee000000-0000-4000-8000-000000000001'
const photo = Buffer.from(
  'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==',
  'base64',
)
const email = 'offline-fixture@example.test'
const password = 'synthetic-password-only'
const passphrase = 'synthetic trail aubergine window'
const token = 'synthetic-fixture-access-token'
const otherEmail = 'other-fixture@example.test'
const otherToken = 'other-fixture-access-token'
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
const authenticatedWrites = []
let dropNextResponse = false

const backend = createServer(async (request, response) => {
  response.setHeader('access-control-allow-origin', origin)
  response.setHeader(
    'access-control-allow-headers',
    'authorization, apikey, content-type, x-client-info, x-supabase-api-version, accept-profile, content-profile, prefer, range',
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
  const body = await Array.fromAsync(request)
  const json = body.length ? JSON.parse(Buffer.concat(body)) : null
  const bearer = request.headers.authorization
  const identity =
    bearer === 'Bearer ' + token
      ? user()
      : bearer === 'Bearer ' + otherToken
        ? user(otherAccount, otherEmail)
        : undefined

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
    return response.writeHead(200, { 'content-type': 'image/webp' }).end(photo)
  }
  if (
    uri.pathname === '/functions/v1/media-gateway' &&
    identity?.id === account &&
    [photoId, cleanupPhotoId].includes(json?.id)
  ) {
    return send(200, { url: `${backendOrigin}/synthetic-private-photo` })
  }
  if (!identity)
    return send(401, { message: 'Synthetic fixture authorization required' })
  if (uri.pathname === '/auth/v1/user') return send(200, { user: identity })
  if (uri.pathname !== '/rest/v1/journal_entries') return send(200, [])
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

async function signIn(page, address) {
  await page.goto(origin + '/auth/sign-in?next=/app/settings')
  await page.getByLabel('Email address').fill(address)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL('**/app/settings')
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
    VITE_SUPABASE_URL: backendOrigin,
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_syntheticfixturekey',
    VITE_TURNSTILE_SITE_KEY: '',
  },
})
assert.equal(build.status, 0, 'Offline browser fixture build failed')

const profile = await mkdtemp(join(tmpdir(), 'deardaily-offline-fixture-'))
let browser
let preview
try {
  const html = await readFile('dist/index.html', 'utf8')
  assert.ok(html.includes('/assets/'), 'Build the production fixture first')
  await new Promise((resolve, reject) => {
    backend.once('error', reject)
    backend.listen(54321, '127.0.0.1', resolve)
  })
  preview = spawn(
    'node',
    [
      'node_modules/vite/bin/vite.js',
      'preview',
      '--host',
      '127.0.0.1',
      '--port',
      String(previewPort),
      '--strictPort',
    ],
    { stdio: 'inherit' },
  )
  await eventually(
    async () =>
      fetch(origin)
        .then((res) => res.ok)
        .catch(() => false),
    'Fixture preview never started',
  )

  browser = await browserType.launchPersistentContext(profile, {
    headless: true,
  })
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
  await first.getByLabel('Offline passphrase').fill(passphrase)
  await first
    .getByRole('button', { name: 'Make my journal available offline' })
    .click()
  await first
    .getByText('Journal text downloaded.', { exact: false })
    .waitFor({ timeout: 45000 })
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
  await browser.setOffline(true)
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
  await first.getByRole('link', { name: 'Offline settings' }).click()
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

  browser = await browserType.launchPersistentContext(profile, {
    headless: true,
  })
  await browser.setOffline(true)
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
  await browser.setOffline(false)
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

  await browser.setOffline(true)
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
  await browser.setOffline(false)
  await signIn(second, otherEmail)
  assert.equal(
    await second
      .getByRole('button', { name: 'Unlock offline journal' })
      .count(),
    0,
  )
  await signIn(second, email)
  await second.getByText('Journal text downloaded.', { exact: false }).waitFor()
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
  await second.getByRole('link', { name: 'Offline settings' }).click()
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
  const refresh = second.getByRole('button', {
    name: 'Refresh journal download',
  })
  await refresh.click()
  await eventually(() => refresh.isEnabled(), 'Journal refresh did not finish')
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
  assert.deepEqual(await mediaRecords(), [photoId, cleanupPhotoId].sort())
  rows.delete(cleanupEntryId)
  await refresh.click()
  await eventually(() => refresh.isEnabled(), 'Deletion refresh did not finish')
  await second.getByRole('link', { name: 'Open offline journal' }).click()
  assert.equal(
    await second.getByRole('link', { name: /Media cleanup fixture/ }).count(),
    0,
  )
  assert.deepEqual(
    await mediaRecords(),
    [photoId],
    'Remote deletion must remove orphaned encrypted device media',
  )
  await second.getByRole('link', { name: 'Offline settings' }).click()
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

  const migrationContext = await browser.browser().newContext()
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
  console.log(
    'PASS ' +
      engine +
      ' offline navigation, edits, restart/unlock, encrypted storage, persistence status, wrong-passphrase lockout, schema migration, sync retry, cloud conflict, two-tab recovery, account switching and deletion cleanup',
  )
} finally {
  await browser?.close()
  preview?.kill()
  backend.close()
  await rm(profile, { recursive: true, force: true })
}
