/* global AbortSignal, URL, console, fetch */

import process from 'node:process'
import { browserPolicy } from './browser-policy.mjs'

const baseUrl = new URL(
  process.env.DEARDAILY_HEALTH_URL ?? 'https://deardaily.blog',
)
const expectedRevision = process.env.DEARDAILY_EXPECTED_REVISION
if (expectedRevision && !/^[a-f0-9]{40}$/.test(expectedRevision))
  throw Error('Expected a full deployment revision')
const revisions = new Set()
const normalizedPolicy = (policy) =>
  policy
    .split(';')
    .map((part) => part.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .join(';')
const paths = [
  '/',
  '/auth/sign-up',
  '/app/write',
  '/robots.txt',
  '/sitemap.xml',
]
const failures = []

await Promise.all(
  paths.map(async (path) => {
    try {
      const response = await fetch(new URL(path, baseUrl), {
        redirect: 'error',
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

      if (path === '/' || path === '/auth/sign-up' || path === '/app/write') {
        const revision = body.match(
          /<meta\s+name="deardaily-revision"\s+content="([a-f0-9]{40})"/i,
        )?.[1]
        if (!revision)
          failures.push(`${path}: deployment revision marker missing`)
        else {
          revisions.add(revision)
          if (expectedRevision && revision !== expectedRevision)
            failures.push(`${path}: unexpected deployment revision`)
        }
        const csp = response.headers.get('content-security-policy') ?? ''
        if (normalizedPolicy(csp) !== normalizedPolicy(browserPolicy))
          failures.push(`${path}: enforced policy differs from netlify.toml`)
        if (
          path !== '/' &&
          !/noindex/i.test(response.headers.get('x-robots-tag') ?? '')
        )
          failures.push(`${path}: expected noindex header`)
      } else if (path === '/robots.txt') {
        if (!/User-agent:\s*OAI-SearchBot[\s\S]*?Allow:\s*\//i.test(body)) {
          failures.push('/robots.txt: OAI-SearchBot public access rule missing')
        }
      } else if (path === '/sitemap.xml') {
        if (!/xml/i.test(response.headers.get('content-type') ?? '')) {
          failures.push('/sitemap.xml: expected XML content type')
        }
        if (!body.includes('<urlset'))
          failures.push('/sitemap.xml: URL set missing')
      }
    } catch (error) {
      failures.push(
        `${path}: request failed (${error?.name ?? 'unknown error'})`,
      )
    }
  }),
)

if (revisions.size > 1)
  failures.push('Public and private shells have different revisions')
if (failures.length) {
  console.error('Production availability/security-header check failed:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exitCode = 1
} else {
  console.log(
    `PASS public availability, privacy headers, crawler rules, and enforced CSP (${paths.length} routes)`,
  )
}
