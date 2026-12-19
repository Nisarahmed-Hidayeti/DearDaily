import { describe, expect, it } from 'vitest'
import { firstSource, nextVersion, planTags } from './web-version.mjs'

describe('DearDaily web numbering', () => {
  const baseline = ['web-v1.0.0', firstSource]
  it('counts through all 1,000 releases per major without skipping or carrying early', () => {
    let version = '1.0.0'
    for (let minor = 0; minor <= 99; minor++) {
      for (let patch = 0; patch <= 9; patch++) {
        expect(version).toBe(`1.${minor}.${patch}`)
        version = nextVersion(version)
      }
    }
    expect(version).toBe('2.0.0')
    expect(nextVersion('10.99.9')).toBe('11.0.0')
  })

  it('rejects noncanonical versions', () => {
    for (const v of [
      '0.0.0',
      '1.01.0',
      '1.100.0',
      '1.0.10',
      '1.0.0-rc.1',
      'v1.0.0',
    ]) {
      expect(() => nextVersion(v)).toThrow()
    }
  })

  it('pins the reviewed PR source and never renumbers the merge', () => {
    expect(planTags(['merge'], new Map())).toEqual([baseline])
    expect(planTags(['merge'], new Map([baseline]))).toEqual([])
  })

  it('bootstraps after #253 and consumes one number per successful revision', () => {
    const main = ['merge', 'failed', 'verified']
    const next = ['web-v1.0.1', 'verified']
    expect(planTags(main, new Map())).toEqual([baseline, next])
    expect(planTags(main, new Map([baseline]))).toEqual([next])
    expect(planTags(main, new Map([baseline, next]))).toEqual([])
    expect(planTags([...main, 'new'], new Map([next, baseline]))).toEqual([
      ['web-v1.0.2', 'new'],
    ])
  })

  it('stops on a missing baseline, gaps, reused commits or divergent history', () => {
    expect(() => planTags([], new Map())).toThrow()
    for (const tags of [
      [['web-v1.0.0', 'moved']],
      [baseline, ['web-v1.0.2', 'new']],
      [baseline, ['web-v1.0.1', 'other']],
      [baseline, ['web-v1.0.1', 'new'], ['web-v1.0.2', 'new']],
    ]) {
      expect(() => planTags(['merge', 'new'], new Map(tags))).toThrow()
    }
  })
})
