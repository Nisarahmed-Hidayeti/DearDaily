/* global console */
/* global URL */
import { Buffer } from 'node:buffer'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'

const rawEnv = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
const env = Object.fromEntries(rawEnv.trim().split('\n').map((line) => {
  const divider = line.indexOf('=')
  return [line.slice(0, divider), line.slice(divider + 1).replace(/^"|"$/g, '')]
}))
assert.ok(['127.0.0.1', 'localhost', '::1'].includes(new URL(env.API_URL).hostname), 'Refusing a non-local Supabase API')
assert.ok(env.JWT_SECRET && env.SERVICE_ROLE_KEY && env.ANON_KEY, 'Local Supabase test credentials are incomplete')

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

function localAal2Token(userId) {
  // Test-only token: its signing secret comes from the local Supabase stack,
  // and the target host was checked above. This simulates the server claim
  // after a successful MFA step without changing MFA configuration.
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const payload = Buffer.from(JSON.stringify({
    sub: userId,
    role: 'authenticated',
    aal: 'aal2',
    iss: 'supabase',
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 300,
  })).toString('base64url')
  const unsigned = `${header}.${payload}`
  return `${unsigned}.${createHmac('sha256', env.JWT_SECRET).update(unsigned).digest('base64url')}`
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
  clients[label] = { id, client, token: signedIn.data.session.access_token }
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

try {
  const [owner, reader, replier, moderator] = await Promise.all([
    createAccount('owner'),
    createAccount('reader'),
    createAccount('replier'),
    createAccount('moderator'),
  ])
  check(new Set(accounts).size === 4, 'four independent synthetic authenticated accounts created')

  seedLocalOwner(owner.id)
  const aal2Owner = createClient(env.API_URL, env.ANON_KEY, {
    ...clientOptions,
    global: { headers: { Authorization: `Bearer ${localAal2Token(owner.id)}` } },
  })
  const aal2Moderator = createClient(env.API_URL, env.ANON_KEY, {
    ...clientOptions,
    global: { headers: { Authorization: `Bearer ${localAal2Token(moderator.id)}` } },
  })
  const status = await rpc(anonymous, 'dd_comments_rollout_enabled')
  check(status === false, 'database rollout starts closed')
  const denied = await reader.client.rpc('dd_set_comments_rollout', { p_enabled: true })
  check(Boolean(denied.error), 'ordinary account cannot control global rollout')
  await rpc(aal2Owner, 'dd_set_comments_rollout', { p_enabled: true })
  globalEnabled = true
  check(await rpc(anonymous, 'dd_comments_rollout_enabled') === true, 'owner AAL2 API action opens local rollout')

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
  const queue = await rpc(aal2Moderator, 'dd_comment_moderation_queue')
  const targetReport = queue.items.find((item) => item.comment_id === reply.comment.id)
  check(Boolean(targetReport), 'verified moderator can read the separate report queue')
  await rpc(aal2Moderator, 'dd_moderate_comment', {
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
      const ownerToken = localAal2Token(clients.owner.id)
      const ownerAal2 = createClient(env.API_URL, env.ANON_KEY, {
        ...clientOptions,
        global: { headers: { Authorization: `Bearer ${ownerToken}` } },
      })
      await ownerAal2.rpc('dd_set_comments_rollout', { p_enabled: false })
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
