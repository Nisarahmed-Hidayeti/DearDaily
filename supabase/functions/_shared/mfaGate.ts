import type { SupabaseClient } from '@supabase/supabase-js'

type AssuranceLevel = string | null
type AssuranceResponse = {
  currentLevel: AssuranceLevel
  nextLevel: AssuranceLevel
}

export function accountAssuranceAllowsPrivateAction(
  data: AssuranceResponse | null | undefined,
  error: unknown,
): boolean {
  if (error || !data) return false
  if (data.currentLevel === 'aal2' || data.currentLevel === 'aal3') return true
  return data.currentLevel === 'aal1' && data.nextLevel === 'aal1'
}

export async function accountMfaGateSatisfied(
  client: SupabaseClient,
): Promise<boolean> {
  try {
    const result = await client.auth.mfa.getAuthenticatorAssuranceLevel()
    return accountAssuranceAllowsPrivateAction(result.data, result.error)
  } catch {
    return false
  }
}
