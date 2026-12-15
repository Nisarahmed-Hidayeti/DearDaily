import { describe, expect, it } from 'vitest'
import { accountAssuranceAllowsPrivateAction } from './mfaGate.ts'

describe('account MFA assurance gate', () => {
  it('allows AAL1 only when there is no enrolled factor', () => {
    expect(
      accountAssuranceAllowsPrivateAction(
        { currentLevel: 'aal1', nextLevel: 'aal1' },
        null,
      ),
    ).toBe(true)
  })

  it('requires step-up for an enrolled factor at AAL1', () => {
    expect(
      accountAssuranceAllowsPrivateAction(
        { currentLevel: 'aal1', nextLevel: 'aal2' },
        null,
      ),
    ).toBe(false)
  })

  it('allows the verified AAL2 session', () => {
    expect(
      accountAssuranceAllowsPrivateAction(
        { currentLevel: 'aal2', nextLevel: 'aal2' },
        null,
      ),
    ).toBe(true)
  })

  it('fails closed for missing assurance data and provider errors', () => {
    expect(accountAssuranceAllowsPrivateAction(null, null)).toBe(false)
    expect(
      accountAssuranceAllowsPrivateAction(
        { currentLevel: 'aal1', nextLevel: 'aal1' },
        new Error('synthetic'),
      ),
    ).toBe(false)
    expect(
      accountAssuranceAllowsPrivateAction(
        { currentLevel: null, nextLevel: null },
        null,
      ),
    ).toBe(false)
  })
})
