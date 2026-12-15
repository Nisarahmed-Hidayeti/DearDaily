/* global AbortSignal, URL, console, fetch */

import process from 'node:process'

const baseUrl = new URL(
  process.env.DEARDAILY_HEALTH_URL ?? 'https://deardaily.blog',
)
const requiredCsp = [
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
]
const paths = ['/', '/auth/sign-up', '/app/write', '/robots.txt', '/sitemap.xml']
const failures = []

await Promise.all(
  paths.map(async (path) => {
    try {
      const response = await fetch(new URL(path, baseUrl), {
        headers: {
          accept: path.endsWith('.xml') ? 'application/xml' : '*/*',
          'user-agent': 'DearDaily-availability-check/1.0',
        },
        signal: AbortSignal.timeout(15_000),
      })
      const body = await response.text()
      if (!response.ok) {
        failures.push(`${path}: HTTP ${response.status}`)
        return
      }

      if (path === '/') {
        if (!/<meta\s+name="deardaily-revision"\s+content="[a-f0-9]{40}"/i.test(body)) {
          failures.push('/ : deployment revision marker missing')
        }
        const csp = response.headers.get('content-security-policy') ?? ''
        for (const directive of requiredCsp) {
          if (!csp.includes(directive)) failures.push(`/ : CSP directive missing: ${directive}`)
        }
      } else if (path === '/auth/sign-up' || path === '/app/write') {
        const robots = response.headers.get('x-robots-tag') ?? ''
        if (!/noindex/i.test(robots)) failures.push(`${path}: expected noindex header`)
        if (!body.includes('deardaily-revision')) {
          failures.push(`${path}: application shell marker missing`)
        }
      } else if (path === '/robots.txt') {
        if (!/User-agent:\s*OAI-SearchBot[\s\S]*?Allow:\s*\//i.test(body)) {
          failures.push('/robots.txt: OAI-SearchBot public access rule missing')
        }
      } else if (path === '/sitemap.xml') {
        if (!/xml/i.test(response.headers.get('content-type') ?? '')) {
          failures.push('/sitemap.xml: expected XML content type')
        }
        if (!body.includes('<urlset')) failures.push('/sitemap.xml: URL set missing')
      }
    } catch (error) {
      failures.push(`${path}: request failed (${error?.name ?? 'unknown error'})`)
    }
  }),
)

if (failures.length) {
  console.error('Production availability/security-header check failed:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exitCode = 1
} else {
  console.log(`PASS public availability, privacy headers, crawler rules, and CSP baseline (${paths.length} routes)`)
}
