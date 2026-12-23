import { describe, expect, it } from 'vitest'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertChecksGreen, baselineSource, boundaryTag, includeSavedBaselineInMainline, nextVersion, planVerifiedTags } from './web-version.mjs'

const sha = (number) => number.toString(16).padStart(40, '0')
const boundary = sha(2)

describe('DearDaily web release boundary', () => {
  it('keeps the saved v1.0.0 source and jumps directly to comments v1.1.0', () => {
    expect(planVerifiedTags({
      history: [baselineSource, boundary],
      tags: new Map(),
      boundarySha: boundary,
      releaseSha: boundary,
    })).toEqual([
      ['web-v1.0.0', baselineSource],
      [boundaryTag, boundary],
    ])
    expect(planVerifiedTags({
      history: [baselineSource, boundary],
      tags: new Map([['web-v1.0.0', baselineSource]]),
      boundarySha: boundary,
      releaseSha: boundary,
    })).toEqual([[boundaryTag, boundary]])
  })

  it('places a saved baseline merged as a second parent before the first mainline merge containing it', () => {
    const beforeMerge = sha(31)
    const baselineMerge = sha(32)
    const history = [beforeMerge, baselineMerge, boundary]
    const ordered = includeSavedBaselineInMainline(
      history,
      (ancestor, descendant) => ancestor === baselineSource && descendant === baselineMerge,
    )
    expect(ordered).toEqual([beforeMerge, baselineSource, baselineMerge, boundary])
    expect(planVerifiedTags({
      history: ordered,
      tags: new Map(),
      boundarySha: boundary,
      releaseSha: boundary,
    })).toEqual([
      ['web-v1.0.0', baselineSource],
      [boundaryTag, boundary],
    ])
    expect(() => includeSavedBaselineInMainline(history, () => false))
      .toThrow(/not reachable from main/)
    const afterBoundary = includeSavedBaselineInMainline(
      [beforeMerge, boundary, baselineMerge],
      (ancestor, descendant) => ancestor === baselineSource && descendant === baselineMerge,
    )
    expect(() => planVerifiedTags({
      history: afterBoundary,
      tags: new Map(),
      boundarySha: boundary,
      releaseSha: baselineMerge,
    })).toThrow(/outside the approved first-parent boundary/)
  })

  it('keeps existing ordered 1.0.x releases and jumps directly to 1.1.0', () => {
    const oldCommits = Array.from({ length: 9 }, (_, index) => sha(index + 3))
    const history = [baselineSource, ...oldCommits, boundary]
    const tags = new Map([
      ['web-v1.0.0', baselineSource],
      ...oldCommits.map((commit, index) => [`web-v1.0.${index + 1}`, commit]),
    ])
    expect(planVerifiedTags({ history, tags, boundarySha: boundary, releaseSha: boundary }))
      .toEqual([[boundaryTag, boundary]])
    expect(() => planVerifiedTags({
      history,
      tags: new Map([
        ['web-v1.0.0', baselineSource],
        ['web-v1.0.2', oldCommits[1]],
      ]),
      boundarySha: boundary,
      releaseSha: boundary,
    })).toThrow(/1.0.x/)
  })

  it('increments patch, minor and major boundaries correctly', () => {
    expect(nextVersion('1.0.9')).toBe('1.1.0')
    expect(nextVersion('1.1.0')).toBe('1.1.1')
    expect(nextVersion('1.1.9')).toBe('1.2.0')
    expect(nextVersion('1.99.9')).toBe('2.0.0')
    expect(nextVersion('10.99.9')).toBe('11.0.0')
  })

  it('preserves the existing 1,000-release progression within a major', () => {
    let version = '1.0.0'
    for (let minor = 0; minor <= 99; minor++) {
      for (let patch = 0; patch <= 9; patch++) {
        expect(version).toBe(`1.${minor}.${patch}`)
        version = nextVersion(version)
      }
    }
    expect(version).toBe('2.0.0')
  })

  it('tags a later release only from an ordered verified main history', () => {
    const history = [baselineSource, boundary, sha(3), sha(4)]
    const tags = new Map([
      ['web-v1.0.0', baselineSource],
      [boundaryTag, boundary],
      ['web-v1.1.1', sha(3)],
    ])
    expect(planVerifiedTags({ history, tags, boundarySha: boundary, releaseSha: sha(4) }))
      .toEqual([['web-v1.1.2', sha(4)]])
    expect(planVerifiedTags({ history, tags: new Map([
      ...tags,
      ['web-v1.1.2', sha(4)],
    ]), boundarySha: boundary, releaseSha: sha(4) })).toEqual([])
  })

  it('refuses superseded, failed, skipped, out-of-order or conflicting releases', () => {
    expect(() => planVerifiedTags({ history: [baselineSource, boundary], tags: new Map(), boundarySha: boundary, releaseSha: sha(3) })).toThrow()
    expect(() => planVerifiedTags({ history: [baselineSource, boundary, sha(3)], tags: new Map([['web-v1.0.0', sha(9)]]), boundarySha: boundary, releaseSha: sha(3) })).toThrow()
    expect(() => planVerifiedTags({ history: [baselineSource, boundary, sha(3), sha(4)], tags: new Map([
      ['web-v1.0.0', baselineSource], [boundaryTag, boundary], ['web-v1.1.2', sha(3)],
    ]), boundarySha: boundary, releaseSha: sha(4) })).toThrow()
    expect(() => planVerifiedTags({ history: [baselineSource, boundary, sha(3), sha(4)], tags: new Map([
      ['web-v1.0.0', baselineSource], [boundaryTag, boundary], ['web-v1.1.1', sha(4)], ['web-v1.1.2', sha(3)],
    ]), boundarySha: boundary, releaseSha: sha(4) })).toThrow()
    expect(() => planVerifiedTags({ history: [baselineSource, boundary, sha(3)], tags: new Map([
      ['web-v1.0.0', baselineSource], [boundaryTag, sha(9)],
    ]), boundarySha: boundary, releaseSha: sha(3) })).toThrow()
    expect(() => assertChecksGreen(['verify', 'CodeQL'], [
      { name: 'verify', status: 'completed', conclusion: 'success' },
      { name: 'CodeQL', status: 'completed', conclusion: 'failure' },
    ])).toThrow(/CodeQL/)
    expect(() => assertChecksGreen(['verify'], [])).toThrow(/verify/)
  })

  it('does not number a rollback or re-tag an already released commit', () => {
    const tags = new Map([
      ['web-v1.0.0', baselineSource],
      [boundaryTag, boundary],
      ['web-v1.1.1', sha(3)],
    ])
    expect(planVerifiedTags({ history: [baselineSource, boundary, sha(3)], tags, boundarySha: boundary, releaseSha: sha(3) })).toEqual([])
    expect(() => planVerifiedTags({ history: [baselineSource, boundary, sha(3)], tags, boundarySha: boundary, releaseSha: boundary })).toThrow(/newer/)
  })

  it('rejects noncanonical web versions', () => {
    for (const value of ['0.0.0', '1.01.0', '1.100.0', '1.0.10', '1.0.0-rc.1', 'v1.0.0']) {
      expect(() => nextVersion(value)).toThrow()
    }
  })

  it('keeps parallel tag publishers from moving or partially publishing a tag', async () => {
    const root = mkdtempSync(join(tmpdir(), 'deardaily-web-version-'))
    const remote = join(root, 'remote.git')
    const seed = join(root, 'seed')
    const first = join(root, 'first')
    const second = join(root, 'second')
    const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'ignore' })
    // The fixture has no stdin. Only request a pipe for Git's output.
    const gitOutput = (cwd, ...args) =>
      execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()
    const setIdentity = (cwd) => {
      git(cwd, 'config', 'user.name', 'Release test')
      git(cwd, 'config', 'user.email', 'release-test@example.test')
      git(cwd, 'config', 'commit.gpgsign', 'false')
    }
    const push = (cwd) => new Promise((resolve) => {
      const child = spawn('git', ['push', '--atomic', 'origin', 'refs/tags/web-v1.1.0'], { cwd, stdio: 'ignore' })
      child.once('close', (code) => resolve(code))
    })
    try {
      execFileSync('git', ['init', '--bare', '--initial-branch=main', remote], { stdio: 'ignore' })
      execFileSync('git', ['init', '--initial-branch=main', seed], { stdio: 'ignore' })
      setIdentity(seed)
      writeFileSync(join(seed, 'base.txt'), 'base')
      git(seed, 'add', 'base.txt')
      git(seed, 'commit', '-m', 'base')
      git(seed, 'remote', 'add', 'origin', remote)
      git(seed, 'push', 'origin', 'main')
      execFileSync('git', ['clone', remote, first], { stdio: 'ignore' })
      execFileSync('git', ['clone', remote, second], { stdio: 'ignore' })
      for (const [cwd, body] of [[first, 'first'], [second, 'second']]) {
        setIdentity(cwd)
        writeFileSync(join(cwd, `${body}.txt`), body)
        git(cwd, 'add', `${body}.txt`)
        git(cwd, 'commit', '-m', body)
        git(cwd, 'tag', 'web-v1.1.0', 'HEAD')
      }
      const targets = [first, second].map((cwd) => gitOutput(cwd, 'rev-parse', 'refs/tags/web-v1.1.0'))
      expect(targets[0]).not.toBe(targets[1])
      const results = await Promise.all([push(first), push(second)])
      expect(results.filter((code) => code === 0)).toHaveLength(1)
      const remoteTag = gitOutput(remote, 'rev-parse', 'refs/tags/web-v1.1.0')
      expect(targets).toContain(remoteTag)
      expect(gitOutput(remote, 'show-ref', '--tags', '--heads').split('\n'))
        .toHaveLength(2)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
