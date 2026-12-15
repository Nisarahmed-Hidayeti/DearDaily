import type { SupabaseClient } from '@supabase/supabase-js'

export async function accountMfaGateSatisfied(
  client: SupabaseClient,
): Promise<boolean> {
  try {
    // Edge clients are stateless and carry the caller token as a global header,
    // so auth.mfa.getAuthenticatorAssuranceLevel() has no persisted session.
    // Ask the SECURITY DEFINER RPC to evaluate the verified caller's JWT and
    // enrolled factors under the same policy used by table/RPC access.
    const result = await client.rpc('deardaily_mfa_gate_satisfied')
    return !result.error && result.data === true
  } catch {
    return false
  }
}
