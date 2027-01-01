export const approvedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'https://deardailyy.netlify.app',
  'https://deardaily.blog',
] as const

export interface AuthConfig {
  url: string
  key: string
  googleEnabled: boolean
  allowSignup: boolean
  captchaSiteKey: string | null
}
export function readAuthConfig(
  env: Record<string, unknown>,
): AuthConfig | null {
  // Netlify deploy previews inherit site-level Supabase values unless a safe
  // preview backend is configured. Until then, fail closed before creating a
  // client so preview JavaScript cannot read or write production account data.
  if (
    env.VITE_NETLIFY_CONTEXT === 'deploy-preview' ||
    env.VITE_NETLIFY_CONTEXT === 'branch-deploy'
  )
    return null
  const url = env.VITE_SUPABASE_URL
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (typeof url !== 'string' || typeof key !== 'string') return null
  try {
    const parsed = new URL(url)
    const hosted =
      parsed.protocol === 'https:' &&
      /^[a-z0-9-]+\.supabase\.co$/.test(parsed.hostname)
    const localPort = /^\d{1,5}$/.test(parsed.port) ? Number(parsed.port) : 0
    const local =
      parsed.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(parsed.hostname) &&
      localPort > 0 &&
      localPort <= 65535
    if (
      (!hosted && !local) ||
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash ||
      parsed.pathname !== '/'
    )
      return null
    if (!/^sb_publishable_[A-Za-z0-9_-]{16,}$/.test(key)) return null
    return {
      url: parsed.origin,
      key,
      allowSignup: env.VITE_ALLOW_SIGNUP === 'true',
      googleEnabled: env.VITE_ENABLE_GOOGLE_AUTH === 'true',
      captchaSiteKey:
        typeof env.VITE_TURNSTILE_SITE_KEY === 'string' &&
        /^[A-Za-z0-9_-]{10,100}$/.test(env.VITE_TURNSTILE_SITE_KEY)
          ? env.VITE_TURNSTILE_SITE_KEY
          : null,
    }
  } catch {
    return null
  }
}
export function authRedirect(
  path: '/auth/callback' | '/auth/reset-password',
  origin = window.location.origin,
): string {
  if (!approvedOrigins.some((allowed) => allowed === origin))
    throw new Error('Unapproved authentication origin')
  return origin + path
}
// Only known internal destinations can be used after login; never echo a URL.
export function safeNext(value: string | null): string {
  if (
    value === '/app/settings' ||
    value === '/app/journal' ||
    value === '/account' ||
    (value !== null && /^\/u\/[a-z][a-z0-9_]{2,23}$/.test(value)) ||
    (value !== null &&
      /^\/explore\/published\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        value,
      ))
  )
    return value
  return '/account'
}
