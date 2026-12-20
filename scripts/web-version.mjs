/* global fetch, URL */
import { execFileSync } from 'node:child_process'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

export const baselineSource = '6af983afd8414cd7fc72da2e3964b5cd9ea228cb'
export const baselineTag = 'web-v1.0.0'
export const boundaryTag = 'web-v1.1.0'
export const boundaryPath = 'release-boundaries/web-v1.1.0.json'
const requiredChecks = ['verify', 'Analyze javascript-typescript', 'Analyze actions']
const siteId = '81d93937-3fae-4e58-948c-eaaea1993a3a'

export function nextVersion(version) {
  const match = /^([1-9]\d*)\.(0|[1-9]\d?)\.(\d)$/.exec(version)
  if (!match) throw new Error('Invalid web version')
  const [, major, minor, patch] = match
  if (patch !== '9') return `${major}.${minor}.${Number(patch) + 1}`
  if (minor !== '99') return `${major}.${Number(minor) + 1}.0`
  return `${BigInt(major) + 1n}.0.0`
}

export function includeSavedBaselineInMainline(history, isAncestor) {
  if (!Array.isArray(history) || !history.length)
    throw new Error('Missing main history')
  if (history.includes(baselineSource)) return history
  const mergePosition = history.findIndex((commit) => isAncestor(baselineSource, commit))
  if (mergePosition < 0)
    throw new Error('The saved v1.0.0 source is not reachable from main')
  return [
    ...history.slice(0, mergePosition),
    baselineSource,
    ...history.slice(mergePosition),
  ]
}

function versionNumber(tag) {
  const match = /^web-v([1-9]\d*)\.(0|[1-9]\d?)\.(\d)$/.exec(tag)
  if (!match) throw new Error(`Invalid web tag: ${tag}`)
  return match.slice(1).map(Number)
}

function compareVersions(a, b) {
  const left = versionNumber(a)
  const right = versionNumber(b)
  for (let index = 0; index < left.length; index++) {
    if (left[index] !== right[index]) return left[index] - right[index]
  }
  return 0
}

export function planVerifiedTags({ history, tags, boundarySha, releaseSha }) {
  if (!Array.isArray(history) || !history.length) throw new Error('Missing main history')
  if (![boundarySha, releaseSha].every((sha) => /^[0-9a-f]{40}$/.test(sha)))
    throw new Error('Expected full commit IDs')
  const positions = new Map(history.map((sha, index) => [sha, index]))
  const boundaryPosition = positions.get(boundarySha)
  const releasePosition = positions.get(releaseSha)
  if (boundaryPosition === undefined || releasePosition === undefined || releasePosition < boundaryPosition)
    throw new Error('Release commit is outside the approved first-parent boundary')
  const baselinePosition = positions.get(baselineSource)
  if (baselinePosition === undefined || baselinePosition > boundaryPosition)
    throw new Error('The saved v1.0.0 source is outside the approved first-parent boundary')

  const tagEntries = [...tags.entries()].sort(([a], [b]) => compareVersions(a, b))
  const refs = new Map(tagEntries)
  const baseline = refs.get(baselineTag)
  if (baseline && baseline !== baselineSource) throw new Error('The saved web baseline tag conflicts')
  if (!baseline && tagEntries.some(([name]) => name !== baselineTag))
    throw new Error('Web tags exist without the required saved baseline')

  // Preserve already-issued 1.0.x versions before the feature marker. The
  // marker reserves the intentional next step as 1.1.0, with no fake tags.
  let previousVersion = '1.0.0'
  let previousPosition = baselinePosition
  const earlierTags = tagEntries.filter(([name]) => name !== baselineTag && compareVersions(name, boundaryTag) < 0)
  for (const [name, sha] of earlierTags) {
    const expected = `web-v${nextVersion(previousVersion)}`
    const position = positions.get(sha)
    if (name !== expected || expected === boundaryTag || position === undefined ||
      position <= previousPosition || position >= boundaryPosition)
      throw new Error('Existing 1.0.x tags are conflicting or out of first-parent order')
    previousVersion = name.slice('web-v'.length)
    previousPosition = position
  }

  const boundary = refs.get(boundaryTag)
  if (!boundary) {
    if (tagEntries.some(([name]) => compareVersions(name, boundaryTag) > 0))
      throw new Error('The reserved v1.1.0 boundary was skipped or already conflicted')
    return [
      ...(baseline ? [] : [[baselineTag, baselineSource]]),
      [boundaryTag, releaseSha],
    ]
  }
  const boundaryPositionInHistory = positions.get(boundary)
  if (boundaryPositionInHistory === undefined || boundaryPositionInHistory < boundaryPosition)
    throw new Error('The existing v1.1.0 tag conflicts with the approved boundary')

  previousVersion = '1.1.0'
  previousPosition = boundaryPositionInHistory
  for (const [name, sha] of tagEntries.filter(([tag]) => compareVersions(tag, boundaryTag) > 0)) {
    const expected = `web-v${nextVersion(previousVersion)}`
    if (name !== expected) throw new Error('Web release tags contain a gap or reordering')
    const position = positions.get(sha)
    if (position === undefined || position <= previousPosition)
      throw new Error('A web tag is conflicting or out of first-parent order')
    previousVersion = name.slice('web-v'.length)
    previousPosition = position
  }

  if (refs.get(`web-v${previousVersion}`) === releaseSha) return []
  if (releasePosition <= previousPosition)
    throw new Error('Release commit is not newer than the last web tag')
  return [[`web-v${nextVersion(previousVersion)}`, releaseSha]]
}

export function assertChecksGreen(required, checkRuns) {
  for (const name of required) {
    if (!checkRuns.some((run) => run.name === name && run.status === 'completed' && run.conclusion === 'success'))
      throw new Error(`Required check is not green: ${name}`)
  }
}

function run(command, args) {
  try {
    return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  } catch {
    throw new Error(`Release verification command failed: ${command}`)
  }
}

function git(...args) {
  return run('git', args)
}

function jsonCommand(command, args) {
  const output = run(command, args)
  try {
    return JSON.parse(output)
  } catch {
    throw new Error(`Release verification returned invalid JSON: ${command}`)
  }
}

function remoteRefs() {
  const refs = git('ls-remote', '--refs', 'origin', 'refs/heads/main', 'refs/heads/releases/web-v1.0.0', 'refs/tags/web-v*')
  const result = { main: null, baselineBranch: null, tags: new Map() }
  for (const line of refs.split('\n').filter(Boolean)) {
    const [sha, ref] = line.split('\t')
    if (ref === 'refs/heads/main') result.main = sha
    else if (ref === 'refs/heads/releases/web-v1.0.0') result.baselineBranch = sha
    else if (ref?.startsWith('refs/tags/web-v')) result.tags.set(ref.slice('refs/tags/'.length), sha)
  }
  return result
}

function readBoundary(history) {
  const firstAddition = git('log', '--first-parent', '--diff-filter=A', '--reverse', '--format=%H', 'origin/main', '--', boundaryPath).split('\n')[0]
  if (!firstAddition || !history.includes(firstAddition)) throw new Error('The v1.1.0 marker is not on main')
  let marker
  try {
    marker = JSON.parse(git('show', `${firstAddition}:${boundaryPath}`))
  } catch {
    throw new Error('The v1.1.0 marker is invalid')
  }
  if (marker.series !== 'web' || marker.version !== '1.1.0' || marker.feature !== 'comments' || marker.baseline_source !== baselineSource)
    throw new Error('The v1.1.0 marker does not match the approved release boundary')
  return firstAddition
}

function netlifyApi(method, data) {
  return jsonCommand('npx', ['--no-install', 'netlify', 'api', method, '--data', JSON.stringify(data)])
}

function verifyProduction(deployId, sha) {
  const site = netlifyApi('getSite', { site_id: siteId })
  if (site.id !== siteId || site.url !== 'https://deardaily.blog' || site.custom_domain !== 'deardaily.blog' || site.published_deploy?.id !== deployId)
    throw new Error('The production site or current published deployment does not match')
  const deploy = netlifyApi('getDeploy', { deploy_id: deployId })
  if (deploy.site_id !== siteId || deploy.id !== deployId || deploy.state !== 'ready' || deploy.context !== 'production' || deploy.branch !== 'main' || deploy.commit_ref !== sha)
    throw new Error('The published deploy is not the verified main commit')
}

async function verifyLivePages() {
  for (const path of ['/', '/.well-known/security.txt']) {
    const response = await fetch(`https://deardaily.blog${path}`, { redirect: 'follow' })
    if (!response.ok || new URL(response.url).hostname !== 'deardaily.blog')
      throw new Error(`Production health check failed: ${path}`)
    if (path === '/.well-known/security.txt') {
      const contents = await response.text()
      const expiry = contents.match(/^Expires: (.+)$/m)?.[1]
      if (!contents.includes('Canonical: https://deardaily.blog/.well-known/security.txt') ||
        !contents.includes('Contact: https://github.com/Nisarahmed-Hidayeti/DearDaily/security/advisories/new') ||
        !expiry || !Number.isFinite(Date.parse(expiry)) || Date.parse(expiry) <= Date.now())
        throw new Error('Production security.txt contents are not current')
    }
  }
}

async function verifyCommentsAreActive() {
  const env = jsonCommand('npx', ['--no-install', 'netlify', 'env:list', '--context', 'production', '--json', '--site', siteId])
  if (env.VITE_ENABLE_COMMUNITY !== 'true' || env.VITE_ENABLE_COMMENTS !== 'true')
    throw new Error('Production comments build flags are not both enabled')
  if (typeof env.VITE_SUPABASE_URL !== 'string' || typeof env.VITE_SUPABASE_PUBLISHABLE_KEY !== 'string')
    throw new Error('Production public Supabase configuration is unavailable')
  let response
  try {
    response = await fetch(`${env.VITE_SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/dd_comments_rollout_enabled`, {
      method: 'POST',
      headers: {
        apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
        authorization: `Bearer ${env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
        'content-type': 'application/json',
      },
      body: '{}',
    })
  } catch {
    throw new Error('Production comments rollout could not be checked')
  }
  if (!response.ok || (await response.json()) !== true)
    throw new Error('Production comments rollout is not enabled')
}

export async function publishVerifiedRelease(sha, deployId) {
  if (!/^[0-9a-f]{40}$/.test(sha) || !/^[0-9a-f]{24}$/.test(deployId))
    throw new Error('Provide a full main SHA and Netlify deploy ID')
  if (git('rev-parse', 'HEAD') !== sha) throw new Error('Checkout does not match the candidate SHA')
  git('fetch', '--no-tags', 'origin', 'refs/heads/main:refs/remotes/origin/main')
  git('fetch', '--no-tags', 'origin', 'refs/heads/releases/web-v1.0.0:refs/remotes/origin/releases/web-v1.0.0')
  const refs = remoteRefs()
  if (refs.main !== sha) throw new Error('Candidate is superseded or is not the current main commit')
  if (refs.baselineBranch !== baselineSource) throw new Error('The saved v1.0.0 source branch changed')

  const protection = jsonCommand('gh', ['api', 'repos/Nisarahmed-Hidayeti/DearDaily/branches/main/protection/required_status_checks'])
  const required = [...new Set([...(protection.contexts ?? []), ...(protection.checks ?? []).map((item) => item.context)])]
  for (const name of requiredChecks) if (!required.includes(name)) throw new Error(`Required branch check is not configured: ${name}`)
  const runs = jsonCommand('gh', ['api', `repos/Nisarahmed-Hidayeti/DearDaily/commits/${sha}/check-runs`]).check_runs ?? []
  assertChecksGreen(required, runs)

  const firstParentHistory = git('rev-list', '--first-parent', '--reverse', sha).split('\n').filter(Boolean)
  const history = includeSavedBaselineInMainline(firstParentHistory, (ancestor, descendant) => {
    try {
      git('merge-base', '--is-ancestor', ancestor, descendant)
      return true
    } catch {
      return false
    }
  })
  const boundarySha = readBoundary(firstParentHistory)
  verifyProduction(deployId, sha)
  await verifyLivePages()
  await verifyCommentsAreActive()
  const plan = planVerifiedTags({ history, tags: refs.tags, boundarySha, releaseSha: sha })
  if (!plan.length) {
    process.stdout.write('This verified production commit already has its web version.\n')
    return
  }
  for (const [name, target] of plan) {
    const local = git('tag', '--list', name)
    if (local && git('rev-parse', `refs/tags/${name}^{}`) !== target)
      throw new Error(`Local tag conflicts with planned release: ${name}`)
    if (!local) git('tag', name, target)
  }
  git('push', '--atomic', 'origin', ...plan.map(([name]) => `refs/tags/${name}`))
  process.stdout.write(`Published verified web tag(s): ${plan.map(([name]) => name).join(', ')}\n`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await publishVerifiedRelease(process.argv[2], process.argv[3])
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : 'Release verification failed'}\n`)
    process.exitCode = 1
  }
}
