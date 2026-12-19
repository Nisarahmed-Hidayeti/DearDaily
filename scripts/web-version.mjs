import { execFileSync } from 'node:child_process'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

// PR #253. The original v1.0.0 tag belongs to #211 and must never move.
export const firstSource = '6af983afd8414cd7fc72da2e3964b5cd9ea228cb'
const firstTag = 'web-v1.0.0'

export function nextVersion(version) {
  const match = /^([1-9]\d*)\.(0|[1-9]\d?)\.(\d)$/.exec(version)
  if (!match) throw new Error('Invalid web version')
  const [, major, minor, patch] = match
  if (patch !== '9') return `${major}.${minor}.${Number(patch) + 1}`
  if (minor !== '99') return `${major}.${Number(minor) + 1}.0`
  return `${BigInt(major) + 1n}.0.0`
}

// History is oldest first, beginning at the actual main commit that landed #253.
// The first tag pins the reviewed source even if GitHub squash-merged it.
export function planTags(history, tags) {
  if (!history.length) throw new Error('Missing #253 on main')
  const positions = new Map(history.map((sha, i) => [sha, i]))
  const pending = []
  let version = '1.0.0'
  let last = 0
  if (!tags.size) {
    pending.push([firstTag, firstSource])
  } else {
    if (tags.get(firstTag) !== firstSource)
      throw new Error('Wrong web baseline')
    for (let i = 1; i < tags.size; i++) {
      version = nextVersion(version)
      const index = positions.get(tags.get('web-v' + version))
      if (index === undefined || index <= last) {
        throw new Error('Missing, conflicting or out-of-order web tag')
      }
      last = index
    }
  }
  if (last < history.length - 1) {
    pending.push(['web-v' + nextVersion(version), history.at(-1)])
  }
  return pending
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim()
}

export function publish(merge, verified) {
  if (![merge, verified].every((sha) => /^[0-9a-f]{40}$/.test(sha))) {
    throw new Error('Expected two full commit IDs')
  }
  if (git('rev-parse', 'HEAD') !== verified)
    throw new Error('Unexpected checkout')
  // A rerun may have cached tags or no local tags at all. Read the remote.
  const refs = git(
    'ls-remote',
    '--refs',
    'origin',
    'refs/heads/main',
    'refs/tags/web-v*',
  )
  const tags = new Map()
  let tip
  for (const line of refs.split('\n')) {
    const [sha, ref] = line.split('\t')
    if (ref === 'refs/heads/main') tip = sha
    else if (ref?.startsWith('refs/tags/web-v'))
      tags.set(ref.slice('refs/tags/'.length), sha)
  }
  if (!tip) throw new Error('Missing main branch')
  if (tip !== verified) {
    process.stdout.write('Superseded build. No tag created.\n')
    return
  }
  const main = git('rev-list', '--first-parent', '--reverse', verified).split(
    '\n',
  )
  const start = main.indexOf(merge)
  if (start < 0) throw new Error('PR #253 has not landed on this main history')
  const plan = planTags(main.slice(start), tags)
  if (!plan.length) {
    process.stdout.write('This source already has a web version.\n')
    return
  }
  if (plan.some(([, sha]) => sha === firstSource)) {
    // A squash merge may leave the original commit outside main.
    git('fetch', '--no-tags', 'origin', 'refs/heads/releases/web-v1.0.0')
    if (git('rev-parse', 'FETCH_HEAD') !== firstSource) {
      throw new Error('The saved PR #253 source changed')
    }
  }
  const refsToCreate = plan.map(([name, sha]) => `${sha}:refs/tags/${name}`)
  git('push', '--atomic', 'origin', ...refsToCreate)
  process.stdout.write(`Created ${plan.map(([name]) => name).join(', ')}\n`)
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  publish(process.argv[2], process.argv[3])
}
