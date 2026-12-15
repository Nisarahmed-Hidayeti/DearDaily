import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { accountMfaGateSatisfied } from './mfaGate.ts'

describe('account MFA assurance gate', () => {
  it('uses the caller-scoped database gate for accounts without a factor', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null })
    const client = { rpc } as unknown as SupabaseClient

    await expect(accountMfaGateSatisfied(client)).resolves.toBe(true)
    expect(rpc).toHaveBeenCalledWith('deardaily_mfa_gate_satisfied')
  })

  it('fails closed when the caller-scoped gate requires step-up', async () => {
    const client = {
      rpc: vi.fn().mockResolvedValue({ data: false, error: null }),
    } as unknown as SupabaseClient

    await expect(accountMfaGateSatisfied(client)).resolves.toBe(false)
  })

  it('fails closed when the caller-scoped gate is unavailable', async () => {
    const client = {
      rpc: vi.fn().mockResolvedValue({ data: null, error: new Error('synthetic') }),
    } as unknown as SupabaseClient

    await expect(accountMfaGateSatisfied(client)).resolves.toBe(false)
  })

  it('fails closed if the caller-scoped gate throws', async () => {
    const client = {
      rpc: vi.fn().mockRejectedValue(new Error('synthetic')),
    } as unknown as SupabaseClient

    await expect(accountMfaGateSatisfied(client)).resolves.toBe(false)
  })
})
