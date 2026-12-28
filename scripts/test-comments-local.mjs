/* global console */
/* global URL */
/* global process, fetch, setTimeout */
import { Buffer } from 'node:buffer'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer as createNetServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const rawEnv = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
const env = Object.fromEntries(rawEnv.trim().split('\n').map((line) => {
  const divider = line.indexOf('=')
  return [line.slice(0, divider), line.slice(divider + 1).replace(/^"|"$/g, '')]
}))
assert.ok(['127.0.0.1', 'localhost', '::1'].includes(new URL(env.API_URL).hostname), 'Refusing a non-local Supabase API')
assert.ok(env.SERVICE_ROLE_KEY && env.ANON_KEY, 'Local Supabase test credentials are incomplete')

const clientOptions = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, clientOptions)
const anonymous = createClient(env.API_URL, env.ANON_KEY, clientOptions)
const runId = randomUUID()
const password = randomBytes(32).toString('base64url')
const accounts = []
const clients = {}
let storyId = null
let temporarySqlDir = null
let globalEnabled = false
let checks = 0
const check = (value, label) => {
  assert.ok(value, label)
  checks++
  console.log('PASS', label)
}
const rpc = async (client, name, args = {}) => {
  const result = await client.rpc(name, args)
  assert.ifError(result.error)
  return result.data
}

function decodeBase32(value) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const bytes = []
  let buffer = 0
  let bits = 0
  for (const character of value.replace(/=+$/, '').toUpperCase()) {
    const digit = alphabet.indexOf(character)
    assert.notEqual(digit, -1, 'Supabase returned a valid synthetic TOTP secret')
    buffer = (buffer << 5) | digit
    bits += 5
    if (bits >= 8) {
      bits -= 8
      bytes.push((buffer >> bits) & 0xff)
    }
  }
  return Buffer.from(bytes)
}

function currentTotpCode(secret) {
  const counter = BigInt(Math.floor(Date.now() / 30000))
  const message = Buffer.alloc(8)
  message.writeBigUInt64BE(counter)
  const digest = createHmac('sha1', decodeBase32(secret)).update(message).digest()
  const offset = digest[digest.length - 1] & 0x0f
  const value = (
    ((digest[offset] & 0x7f) << 24) |
    (digest[offset + 1] << 16) |
    (digest[offset + 2] << 8) |
    digest[offset + 3]
  ) >>> 0
  return String(value % 1000000).padStart(6, '0')
}

async function enrollAndVerifyTotp(account, label) {
  const enrolled = await account.client.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: `Synthetic CI ${label}`,
  })
  assert.ifError(enrolled.error)
  assert.ok(enrolled.data?.id && enrolled.data?.totp?.secret, 'Synthetic TOTP enrollment returned a factor and secret')
  const verified = await account.client.auth.mfa.challengeAndVerify({
    factorId: enrolled.data.id,
    code: currentTotpCode(enrolled.data.totp.secret),
  })
  assert.ifError(verified.error)
  const assurance = await account.client.auth.mfa.getAuthenticatorAssuranceLevel()
  assert.ifError(assurance.error)
  check(assurance.data.currentLevel === 'aal2' && assurance.data.nextLevel === 'aal2', `${label} completes a real local TOTP step-up to AAL2`)
  account.totpSecret = enrolled.data.totp.secret
  return enrolled.data.id
}

function runLocalSql(name, sql) {
  temporarySqlDir ??= mkdtempSync(join(tmpdir(), 'deardaily-comments-local-'))
  const sqlPath = join(temporarySqlDir, name)
  writeFileSync(sqlPath, sql, { mode: 0o600 })
  execFileSync('npx', ['supabase', 'db', 'query', '--local', '--file', sqlPath], { stdio: ['ignore', 'ignore', 'pipe'] })
}

function seedLocalOwner(userId) {
  runLocalSql('seed-owner.sql',
    `insert into deardaily_private.owners(user_id) values ('${userId}') on conflict (user_id) do nothing;\n`,
  )
}

async function createAccount(label) {
  const email = `comments-${label}-${runId}@example.test`
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  assert.ifError(created.error)
  const id = created.data.user.id
  accounts.push(id)
  const client = createClient(env.API_URL, env.ANON_KEY, clientOptions)
  const signedIn = await client.auth.signInWithPassword({ email, password })
  assert.ifError(signedIn.error)
  assert.ok(signedIn.data.session?.access_token, 'Synthetic account session was not created')
  clients[label] = { id, client, token: signedIn.data.session.access_token, email, password }
  return clients[label]
}

async function post(account, parentId, body, mode = 'anonymous', epoch = null) {
  return rpc(account.client, 'dd_post_comment', {
    p_story_id: storyId,
    p_thread_id: clients.owner.threadId,
    p_parent_id: parentId,
    p_body: body,
    p_mode: mode,
    p_request_id: randomUUID(),
    p_identity_epoch: epoch,
  })
}

async function availablePort() {
  const server = createNetServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const port = server.address().port
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  return port
}

async function testCommentsBrowserJourney(story, owner, reader, replier, moderator) {
  assert.match(
    env.PUBLISHABLE_KEY ?? '',
    /^sb_publishable_[A-Za-z0-9_-]{16,}$/,
    'Local browser uses the synthetic Supabase publishable key, never a service or legacy key',
  )
  const result = spawnSync('npm', ['run', 'build'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_ENABLE_COMMUNITY: 'true',
      VITE_ENABLE_COMMENTS: 'true',
      VITE_ENABLE_JOURNALS: 'true',
      VITE_ENABLE_RICH_EDITOR: 'true',
      VITE_ALLOW_SIGNUP: 'false',
      VITE_SUPABASE_URL: env.API_URL,
      VITE_SUPABASE_PUBLISHABLE_KEY: env.PUBLISHABLE_KEY,
      VITE_TURNSTILE_SITE_KEY: '',
    },
  })
  assert.equal(result.status, 0, 'Account-backed comments UI build succeeded against local Supabase')
  const port = await availablePort()
  const origin = `http://127.0.0.1:${port}`
  const server = spawn('node', [
    'node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort',
  ], { stdio: 'ignore' })
  let browser
  const storyPath = `/explore/published/${story.id}`
  try {
    let ready = false
    for (let attempt = 0; attempt < 200; attempt += 1) {
      if (server.exitCode !== null) throw Error(`Local comments preview exited with ${server.exitCode}`)
      try {
        if ((await fetch(origin)).ok) { ready = true; break }
      } catch {
        // Wait for the local preview server to bind.
      }
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    assert.ok(ready, 'Account-backed comments preview started locally')
    browser = await chromium.launch({ headless: true })

    async function signIn(account, label) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
      })
      const page = await context.newPage()
      const pageErrors = []
      page.on('pageerror', (error) => pageErrors.push(error.message))
      await page.goto(`${origin}/auth/sign-in?next=${encodeURIComponent(storyPath)}`)
      await page.getByLabel('Email address', { exact: true }).fill(account.email)
      await page.getByLabel('Password', { exact: true }).fill(account.password)
      await page.getByRole('button', { name: 'Sign in', exact: true }).click()
      await page.waitForURL((url) => url.pathname === storyPath)
      await page.getByRole('heading', { name: story.title, exact: true }).waitFor()
      if (account.totpSecret) {
        await page.getByRole('heading', { name: 'Verify your sign-in', exact: true }).waitFor()
        check(
          await page.getByText('Comments on this story', { exact: true }).count() === 0,
          `${label} cannot open private comment controls at AAL1`,
        )
        await page.getByLabel('Authenticator code', { exact: true }).fill(currentTotpCode(account.totpSecret))
        await page.getByRole('button', { name: 'Verify and continue', exact: true }).click()
        await page.getByText('Comments on this story', { exact: true }).waitFor()
        check(true, `${label} completes the browser MFA step-up before opening comments`)
      }
      check(pageErrors.length === 0, `${label} signed in through the UI without browser errors`)
      return { context, page, pageErrors }
    }

    async function saveWriterMode(session, value) {
      const page = session.page
      const settings = page.locator('.comments-owner-settings details')
      if (!(await settings.evaluate((details) => details.open))) {
        await settings.locator('summary').click()
      }
      const select = page.getByLabel('Who can comment')
      await select.waitFor()
      await select.selectOption(value)
      await page.getByRole('button', { name: 'Save choices' }).click()
      if (value !== 'off' && session.savedMode === 'off') {
        const dialog = page.getByRole('dialog', { name: 'Reopen this conversation?' })
        await dialog.waitFor()
        await dialog.getByRole('button', { name: 'Reopen conversation' }).click()
      }
      session.savedMode = value
      await page.reload()
      await page.getByText('Comments on this story', { exact: true }).click()
      await page.getByLabel('Who can comment').waitFor()
      check(await page.getByLabel('Who can comment').inputValue() === value, `writer's ${value} setting persists through reload`)
      check(await page.getByLabel('Send me in-app notifications about new comments').count() === 0, 'comment notifications have no per-story opt-out control')
    }

    const writer = await signIn(owner, 'Synthetic writer')
    writer.savedMode = 'off'
    await pageWait(writer.page, 'Comments on this story')
    await saveWriterMode(writer, 'both')
    check(await writer.page.getByLabel('Write a comment').isVisible(), 'writer can reopen comments for named and anonymous replies')
    await saveWriterMode(writer, 'paused')
    check(await writer.page.getByText('This conversation is read only.', { exact: true }).isVisible(), 'paused story is visibly read only')
    check(await writer.page.getByLabel('Write a comment').count() === 0, 'paused story hides the composer')
    await saveWriterMode(writer, 'named')

    const commenter = await signIn(reader, 'Synthetic reader')
    const profileRequirement = commenter.page.getByText(/^This story accepts comments from a visible public profile\./)
    await profileRequirement.waitFor()
    check(await profileRequirement.isVisible(), 'named-only story explains the public-profile requirement')
    const namedOnlyComposer = commenter.page.getByLabel('Write a comment')
    await namedOnlyComposer.fill('Synthetic named-only draft without a profile')
    check(await commenter.page.getByRole('button', { name: 'Post', exact: true }).isDisabled(), 'account without a public profile cannot post to a named-only story')
    check(await commenter.page.getByRole('link', { name: 'Set up a public profile', exact: true }).isVisible(), 'named-only story offers a voluntary public-profile setup link')
    await saveWriterMode(writer, 'both')
    await commenter.page.reload()
    const composer = commenter.page.getByLabel('Write a comment')
    await composer.waitFor()
    check(await commenter.page.getByRole('radio', { name: 'Anonymous' }).isChecked(), 'anonymous identity is the default posting choice')
    await composer.fill('Synthetic UI anonymous root')
    await commenter.page.getByRole('button', { name: 'Post', exact: true }).click()
    const anonymousRoot = await waitForUiResult(
      commenter.page,
      commenter.page.locator('.comments-root').filter({ hasText: 'Synthetic UI anonymous root' }),
      'anonymous comment',
    )
    check(await anonymousRoot.locator('.comment-author').innerText() === 'Anonymous', 'signed-in writer can post anonymously through the browser')

    const namedCommenter = await signIn(replier, 'Synthetic named commenter')
    const identityChoice = namedCommenter.page.getByRole('radio', { name: 'Synthetic UI Replier' })
    await identityChoice.waitFor()
    await identityChoice.click()
    await namedCommenter.page.getByLabel('Write a comment').fill('Synthetic UI named root')
    await namedCommenter.page.getByRole('button', { name: 'Post', exact: true }).click()
    await waitForUiResult(
      namedCommenter.page,
      namedCommenter.page.locator('.comments-root').filter({ hasText: 'Synthetic UI named root' }),
      'named comment',
    )
    check(await namedCommenter.page.getByText('Synthetic UI Replier', { exact: true }).count() > 0, 'named identity is shown only after explicit browser choice')

    await commenter.page.reload()
    const namedRoot = commenter.page.locator('.comments-root').filter({ hasText: 'Synthetic UI named root' })
    await namedRoot.waitFor()
    await namedRoot.getByRole('button', { name: 'Reply' }).click()
    const replyComposer = commenter.page.getByLabel('Write a comment')
    await replyComposer.fill('Synthetic UI cross-account reply')
    await commenter.page.getByRole('button', { name: 'Post', exact: true }).click()
    const crossAccountReply = await waitForUiResult(
      commenter.page,
      commenter.page.getByText('Synthetic UI cross-account reply', { exact: true }),
      'cross-account reply',
    )
    check(await crossAccountReply.isVisible(), 'second synthetic account posts and sees a cross-account reply')

    const reporter = await signIn(moderator, 'Synthetic reporter')
    const reportTarget = reporter.page.locator('.comments-root').filter({ hasText: 'Synthetic UI anonymous root' })
    await reportTarget.locator('summary[aria-label="Options for comment by Anonymous"]').click()
    await reportTarget.getByRole('button', { name: 'Report', exact: true }).click()
    const reportDialog = reporter.page.getByRole('dialog', { name: 'Report this comment' })
    await reportDialog.getByLabel('Reason').selectOption('spam')
    await reportDialog.getByLabel('Additional context (optional)').fill('Synthetic browser report.')
    await reportDialog.getByRole('button', { name: 'Submit report' }).click()
    await reporter.page.getByText('Report received privately. The writer will not see who sent it.', { exact: true }).waitFor()
    check(true, 'account-backed browser report is submitted with private confirmation')

    await writer.page.goto(`${origin}/account/privacy`)
    await writer.page.getByRole('heading', { name: 'Comments and public identity' }).waitFor()
    await writer.page.locator('summary[aria-label="Open account menu"]').click()
    check(
      await writer.page.getByRole('button', { name: /^Comments/ }).count() === 0,
      'account controls no longer duplicate the Home Activity entry point',
    )

    const activityApi = await rpc(owner.client, 'dd_my_comment_notification_page')
    const activityUnread = await rpc(owner.client, 'dd_comment_notifications_unread_count')
    const activityItems = Array.isArray(activityApi.items) ? activityApi.items : []
    console.log(
      `Synthetic Activity API: items=${activityItems.length}, unread_count=${activityUnread}, unread_items=${activityItems.filter((item) => !item.read_at).length}`,
    )
    check(
      activityUnread > 0 && activityItems.some((item) => !item.read_at),
      'synthetic comments create unread Activity items for the story owner',
    )

    await writer.page.goto(origin)
    const activity = writer.page.getByRole('link', { name: /^Activity/ })
    await activity.waitFor()
    await activity.click()
    await writer.page.getByRole('heading', { name: 'Activity', exact: true }).waitFor()
    const activityUi = await writer.page.locator('.activity-page').evaluate((root) => ({
      cards: root.querySelectorAll('.activity-card').length,
      unreadDots: root.querySelectorAll('.activity-unread-dot').length,
      empty: root.querySelector('.activity-empty') !== null,
      status: root.querySelector('[role="status"]')?.textContent?.trim() ?? null,
      alert: root.querySelector('[role="alert"]')?.textContent?.trim() ?? null,
    }))
    console.log(`Synthetic Activity UI: ${JSON.stringify(activityUi)}`)
    const markRead = writer.page
      .locator('.activity-card')
      .first()
      .getByRole('button', { name: 'Mark read' })
    await markRead.waitFor()
    await markRead.click()
    await markRead.waitFor({ state: 'detached' })
    const destination = writer.page.getByRole('button', { name: 'Open conversation' }).first()
    await destination.waitFor()
    await destination.click()
    await writer.page.waitForURL((url) => url.pathname === storyPath && url.searchParams.has('comment'))
    check(true, 'writer opens Activity from Home, marks a private notification read, and reopens its story')

    await namedCommenter.page.reload()
    const namedCard = namedCommenter.page.locator('.comments-root').filter({ hasText: 'Synthetic UI named root' })
    await namedCard.locator('summary[aria-label="Options for comment by Synthetic UI Replier"]').click()
    await namedCard.getByRole('button', { name: 'Delete your comment' }).click()
    const deleteDialog = namedCommenter.page.getByRole('dialog', { name: 'Delete your comment?' })
    await deleteDialog.getByRole('button', { name: 'Delete comment' }).click()
    await waitForUiResult(
      namedCommenter.page,
      namedCommenter.page.getByText('Comment removed', { exact: true }),
      'deleted comment placeholder',
    )
    await namedCommenter.page.getByRole('button', { name: /Read 1 reply/ }).click()
    const preservedReply = await waitForUiResult(
      namedCommenter.page,
      namedCommenter.page.getByText('Synthetic UI cross-account reply', { exact: true }),
      'preserved cross-account reply',
    )
    check(await preservedReply.isVisible(), 'deleting a parent preserves the unrelated reply as a neutral placeholder')

    await commenter.page.goto(`${origin}/account/privacy`)
    await commenter.page.getByRole('heading', { name: 'Comments and public identity' }).waitFor()
    await commenter.page.getByRole('button', { name: 'Erase all my comments' }).click()
    const eraseDialog = commenter.page.getByRole('dialog', { name: 'Erase all your comments?' })
    await eraseDialog.getByRole('button', { name: 'Erase comments' }).click()
    await commenter.page.getByText('Your comments were erased. Replies and neutral placeholders may remain in conversations.', { exact: true }).waitFor()
    const erased = await rpc(reader.client, 'dd_my_comments')
    const privateExport = await rpc(reader.client, 'dd_export_my_comments')
    check(
      erased.items.length === 2 && erased.items.every((item) =>
        item.body === null && item.state === 'deleted' && item.attribution_mode === 'anonymous',
      ) && privateExport.items.length === 0,
      'account-wide UI erasure scrubs text and attribution while retaining private tombstones outside the content export',
    )

    await writer.page.goto(`${origin}/account/privacy`)
    await writer.page.getByRole('heading', { name: 'Comments and public identity' }).waitFor()
    check(
      await writer.page.getByRole('button', { name: 'Mute notifications' }).count() === 0,
      'account privacy no longer offers a comment notification opt-out',
    )

    for (const session of [writer, commenter, namedCommenter, reporter]) {
      check(session.pageErrors.length === 0, 'account-backed comments UI emitted no browser exceptions')
    }
  } finally {
    if (browser) await browser.close()
    server.kill()
  }
}

async function pageWait(page, exactText) {
  await page.getByText(exactText, { exact: true }).waitFor()
}

async function waitForUiResult(page, locator, label) {
  try {
    await locator.waitFor()
  } catch (error) {
    const statuses = await page.getByRole('status').allTextContents().catch(() => [])
    console.error(`${label} UI status: ${JSON.stringify(statuses)}`)
    throw error
  }
  return locator
}

try {
  const [owner, reader, replier, moderator] = await Promise.all([
    createAccount('owner'),
    createAccount('reader'),
    createAccount('replier'),
    createAccount('moderator'),
  ])
  check(new Set(accounts).size === 4, 'four independent synthetic authenticated accounts created')

  seedLocalOwner(owner.id)
  const status = await rpc(anonymous, 'dd_comments_rollout_enabled')
  check(status === false, 'database rollout starts closed')
  const denied = await reader.client.rpc('dd_set_comments_rollout', { p_enabled: true })
  check(Boolean(denied.error), 'ordinary account cannot control global rollout')
  const ownerAal1Denied = await owner.client.rpc('dd_set_comments_rollout', { p_enabled: true })
  check(Boolean(ownerAal1Denied.error), 'synthetic owner at AAL1 cannot open the global rollout')
  await enrollAndVerifyTotp(owner, 'owner')
  await rpc(owner.client, 'dd_set_comments_rollout', { p_enabled: true })
  globalEnabled = true
  check(await rpc(anonymous, 'dd_comments_rollout_enabled') === true, 'owner AAL2 API action opens local rollout')

  const [uiReader, uiReplier] = await Promise.all([
    createAccount('ui-reader'),
    createAccount('ui-replier'),
  ])
  const uiHandle = `ui${runId.replaceAll('-', '').slice(0, 14)}`
  assert.ifError((await uiReplier.client.from('public_profiles').insert({
    username: uiHandle,
    display_name: 'Synthetic UI Replier',
    visible: true,
    avatar: 'moon',
  })).error)
  const uiStory = {
    id: randomUUID(),
    title: 'Synthetic UI comments story',
  }
  assert.ifError((await owner.client.from('journal_entries').insert({
    id: uiStory.id,
    title: uiStory.title,
    body: 'Local-only browser story fixture for comments controls.',
  })).error)
  assert.ifError((await owner.client.from('public_stories').insert({
    id: uiStory.id,
    user_id: owner.id,
    title: uiStory.title,
    body: 'Local-only browser story fixture for comments controls.',
  })).error)
  await testCommentsBrowserJourney(uiStory, owner, uiReader, uiReplier, moderator)
  assert.ifError((await owner.client.from('public_stories').delete().eq('id', uiStory.id)).error)
  check((await rpc(anonymous, 'dd_get_comment_roots', { p_story_id: uiStory.id })).available === false, 'browser UI fixture is unpublished and its conversation is private again')

  const entry = randomUUID()
  storyId = entry
  assert.ifError((await owner.client.from('journal_entries').insert({
    id: entry, title: 'Synthetic comments journey', body: 'Local-only story fixture.',
  })).error)
  assert.ifError((await owner.client.from('public_stories').insert({
    id: entry, user_id: owner.id, title: 'Synthetic comments journey', body: 'Local-only public story.',
  })).error)
  const initiallyClosed = await rpc(anonymous, 'dd_get_comment_roots', { p_story_id: storyId })
  check(initiallyClosed.available === false, 'new published story starts closed')

  const preferences = await rpc(owner.client, 'dd_owner_comment_settings', { p_story_id: storyId })
  check(preferences.is_owner === true && preferences.mode === 'off', 'only the writer sees closed story settings')
  check((await rpc(replier.client, 'dd_owner_comment_settings', { p_story_id: storyId })).is_owner === false, 'a different account cannot see writer settings')
  clients.owner.threadId = preferences.discussion_id
  const saved = await rpc(owner.client, 'dd_set_story_comment_settings', {
    p_story_id: storyId, p_mode: 'both', p_notifications: true, p_confirm_reopen: false,
  })
  check(saved.mode === 'both' && saved.notifications_enabled === true, 'writer explicitly opens comments and notifications')

  const anonDenied = await anonymous.rpc('dd_post_comment', {
    p_story_id: storyId, p_thread_id: preferences.discussion_id, p_parent_id: null,
    p_body: 'Anonymous auth must not be allowed to write.', p_mode: 'anonymous',
    p_request_id: randomUUID(), p_identity_epoch: null,
  })
  check(Boolean(anonDenied.error), 'signed-out reader cannot post')

  const anonPost = await post(reader, null, 'Synthetic anonymous comment.')
  check(anonPost.confirmed === true && anonPost.comment.author.kind === 'anonymous', 'authenticated account posts anonymously through the API')
  const publicAnon = await rpc(anonymous, 'dd_get_comment_roots', { p_story_id: storyId })
  check(publicAnon.roots[0].author.label === 'Anonymous' && !JSON.stringify(publicAnon.roots[0]).includes(reader.id), 'public anonymous comment exposes no account link')

  const reply = await post(replier, anonPost.comment.id, 'Synthetic anonymous reply.')
  check(reply.confirmed === true && reply.comment.parent_id === anonPost.comment.id, 'second account replies through the API')
  const replyPage = await rpc(anonymous, 'dd_get_comment_replies', {
    p_story_id: storyId, p_thread_id: preferences.discussion_id, p_parent_id: anonPost.comment.id,
  })
  check(replyPage.replies.length === 1 && replyPage.replies[0].author.label === 'Anonymous', 'public reply contains no author identity')

  const handle = `c${runId.replaceAll('-', '').slice(0, 15)}`
  assert.ifError((await reader.client.from('public_profiles').insert({
    username: handle, display_name: 'Synthetic Reader', visible: true,
  })).error)
  const identity = await rpc(reader.client, 'dd_current_public_identity')
  const namedPost = await post(reader, null, 'Synthetic named comment.', 'named', identity.identity_epoch)
  check(namedPost.confirmed === true && namedPost.comment.author.username === handle, 'named post uses current public identity consent')

  const viewer = await rpc(reader.client, 'dd_comment_viewer_state', {
    p_story_id: storyId, p_thread_id: preferences.discussion_id,
    p_comment_ids: [anonPost.comment.id, reply.comment.id, namedPost.comment.id],
  })
  check(viewer.items.find((item) => item.id === namedPost.comment.id)?.mine === true, 'private viewer state marks only own comments')
  const exportData = await rpc(reader.client, 'dd_export_my_comments')
  check(exportData.warning.includes('connects your account') && exportData.items.length === 2, 'private export warns that it links anonymous writing')
  const readerComments = await rpc(reader.client, 'dd_my_comments')
  check(readerComments.items.every((item) => item.body !== 'Synthetic anonymous reply.'), 'personal comments list excludes another account')

  const notifications = await rpc(owner.client, 'dd_my_comment_notifications')
  check(notifications.length >= 3 && notifications.every((item) => Object.keys(item).sort().join(',') === 'created_at,id,read_at,story_id,story_title'), 'writer notifications contain only generic destination metadata')
  check(!JSON.stringify(notifications).includes('Synthetic anonymous comment.') &&
    !JSON.stringify(notifications).includes('Synthetic anonymous reply.') &&
    !JSON.stringify(notifications).includes('Synthetic Reader'), 'notifications contain no comment body or author identity')
  await rpc(owner.client, 'dd_mark_comment_notification_read', { p_notification_id: notifications[0].id })
  check(Boolean((await rpc(owner.client, 'dd_my_comment_notifications')).find((item) => item.id === notifications[0].id)?.read_at), 'writer can mark a notification read')

  const blockerComment = await post(reader, null, 'Synthetic block owner comment.')
  const receipt = await rpc(reader.client, 'dd_block_comment_author', { p_comment_id: reply.comment.id })
  check(typeof receipt === 'string', 'reader can block a commenter with a private receipt')
  const blockedReply = await replier.client.rpc('dd_post_comment', {
    p_story_id: storyId, p_thread_id: preferences.discussion_id,
    p_parent_id: blockerComment.comment.id, p_body: 'This reply is blocked.',
    p_mode: 'anonymous', p_request_id: randomUUID(), p_identity_epoch: null,
  })
  check(Boolean(blockedReply.error), 'blocked account cannot reply to the block owner')
  const blockerStoryId = randomUUID()
  assert.ifError((await reader.client.from('journal_entries').insert({
    id: blockerStoryId, user_id: reader.id, title: 'Synthetic blocker-owned story source', body: 'Local-only source fixture.',
  })).error)
  assert.ifError((await reader.client.from('public_stories').insert({
    id: blockerStoryId, user_id: reader.id, title: 'Synthetic blocker-owned story', body: 'Local-only block fixture.',
  })).error)
  const blockerStory = await rpc(reader.client, 'dd_owner_comment_settings', { p_story_id: blockerStoryId })
  await rpc(reader.client, 'dd_set_story_comment_settings', {
    p_story_id: blockerStoryId, p_mode: 'both', p_notifications: false, p_confirm_reopen: false,
  })
  const blockedWrite = await replier.client.rpc('dd_post_comment', {
    p_story_id: blockerStoryId, p_thread_id: blockerStory.discussion_id, p_parent_id: null,
    p_body: 'This contact is blocked.', p_mode: 'anonymous', p_request_id: randomUUID(), p_identity_epoch: null,
  })
  check(Boolean(blockedWrite.error), 'blocked account cannot comment on the block owner’s story')
  assert.ifError((await reader.client.from('public_stories').delete().eq('id', blockerStoryId)).error)
  await rpc(reader.client, 'dd_unblock_comment_author', { p_receipt: receipt })
  check((await rpc(reader.client, 'dd_my_comment_blocks')).length === 0, 'block owner can undo a block with its receipt')

  const report = await rpc(reader.client, 'dd_submit_comment_report', {
    p_comment_id: reply.comment.id, p_reason: 'spam', p_explanation: 'Synthetic integration report.',
  })
  check(report === null, 'reader can submit a private report')
  await rpc(owner.client, 'dd_hide_comment', { p_comment_id: anonPost.comment.id })
  const hiddenRoot = await rpc(anonymous, 'dd_get_comment_roots', { p_story_id: storyId })
  check(hiddenRoot.roots.find((item) => item.id === anonPost.comment.id)?.body === 'Comment removed', 'writer hide uses a neutral root placeholder')
  const preservedReply = await rpc(anonymous, 'dd_get_comment_replies', {
    p_story_id: storyId, p_thread_id: preferences.discussion_id, p_parent_id: anonPost.comment.id,
  })
  check(preservedReply.replies.some((item) => item.id === reply.comment.id), 'writer hide preserves the unrelated visible reply')
  const unverifiedModerator = await moderator.client.rpc('dd_comment_moderation_queue')
  check(Boolean(unverifiedModerator.error), 'ordinary AAL1 moderator session cannot review reports')
  const modSeedDir = mkdtempSync(join(tmpdir(), 'deardaily-comments-moderator-'))
  try {
    const modSeed = join(modSeedDir, 'seed-moderator.sql')
    writeFileSync(modSeed, `insert into deardaily_private.moderators(user_id) values ('${moderator.id}') on conflict (user_id) do nothing;\n`, { mode: 0o600 })
    execFileSync('npx', ['supabase', 'db', 'query', '--local', '--file', modSeed], { stdio: ['ignore', 'ignore', 'pipe'] })
  } finally {
    rmSync(modSeedDir, { recursive: true, force: true })
  }
  await enrollAndVerifyTotp(moderator, 'moderator')
  const queue = await rpc(moderator.client, 'dd_comment_moderation_queue')
  const targetReport = queue.items.find((item) => item.comment_id === reply.comment.id)
  check(Boolean(targetReport), 'verified moderator can read the separate report queue')
  await rpc(moderator.client, 'dd_moderate_comment', {
    p_report_id: targetReport.report_id, p_decision: 'remove', p_reason: 'Synthetic integration removal.',
  })
  const afterRemoval = await rpc(anonymous, 'dd_get_comment_replies', {
    p_story_id: storyId, p_thread_id: preferences.discussion_id, p_parent_id: anonPost.comment.id,
  })
  check(!afterRemoval.replies.some((item) => item.id === reply.comment.id || item.body === 'Synthetic anonymous reply.'), 'moderation removes the reported reply from public responses')

  const deletedUser = await admin.auth.admin.deleteUser(replier.id)
  assert.ifError(deletedUser.error)
  accounts.splice(accounts.indexOf(replier.id), 1)
  runLocalSql('verify-account-erasure.sql', `do $$ begin\n  if not exists (select 1 from deardaily_private.story_comments where id='${reply.comment.id}' and body is null and author_id is null and state='deleted' and attribution_mode='anonymous' and identity_epoch is null) then\n    raise exception 'account deletion did not scrub its synthetic comment';\n  end if;\nend $$;\n`)
  check(true, 'real local Auth deletion scrubs comment text and direct identity')

  await rpc(reader.client, 'dd_delete_own_comment', { p_comment_id: namedPost.comment.id })
  const afterDelete = await rpc(reader.client, 'dd_export_my_comments')
  check(!afterDelete.items.some((item) => item.id === namedPost.comment.id), 'author delete erases own comment from export')

  const oldThread = preferences.discussion_id
  assert.ifError((await owner.client.from('public_stories').delete().eq('id', storyId)).error)
  const detached = await rpc(anonymous, 'dd_get_comment_roots', { p_story_id: storyId })
  check(detached.available === false, 'unpublishing immediately hides the discussion')
  assert.ifError((await owner.client.from('public_stories').insert({
    id: storyId, user_id: owner.id, title: 'Synthetic republished story', body: 'The old thread stays closed.',
  })).error)
  const republished = await rpc(owner.client, 'dd_owner_comment_settings', { p_story_id: storyId })
  check(republished.mode === 'off' && republished.discussion_id !== oldThread, 'republishing creates a fresh closed discussion')
  const closedNewThread = await rpc(anonymous, 'dd_get_comment_roots', { p_story_id: storyId })
  check(closedNewThread.available === false, 'old thread does not return automatically on republication')
  const restored = await rpc(owner.client, 'dd_restore_previous_comment_discussion', {
    p_story_id: storyId, p_previous_discussion_id: oldThread, p_mode: 'both',
    p_notifications: false, p_confirm_reopen: true,
  })
  check(restored.mode === 'both', 'writer explicitly restores the eligible previous discussion')

  console.log('All synthetic comment API checks passed:', checks)
} finally {
  if (globalEnabled && clients.owner?.client) {
    try {
      await clients.owner.client.rpc('dd_set_comments_rollout', { p_enabled: false })
    } catch {
      // The local stack is disposable; the suite reports other cleanup below.
    }
  }
  let cleanupOk = true
  for (const userId of accounts) {
    const result = await admin.auth.admin.deleteUser(userId)
    cleanupOk = cleanupOk && !result.error
  }
  if (temporarySqlDir) rmSync(temporarySqlDir, { recursive: true, force: true })
  assert.ok(cleanupOk, 'Synthetic local auth accounts were removed')
}
