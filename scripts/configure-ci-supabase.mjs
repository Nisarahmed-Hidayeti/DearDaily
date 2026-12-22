/* global process, console */
import { readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
// Never alter a developer's retained local database configuration accidentally.
if (
  process.env.CI !== 'true' ||
  !/^\d+$/.test(process.env.GITHUB_RUN_ID ?? '') ||
  !/^\d+$/.test(process.env.GITHUB_RUN_ATTEMPT ?? '')
) {
  throw Error(
    'GitHub CI identity required; local configuration was not changed',
  )
}
const path = 'supabase/config.toml'
let config = await readFile(path, 'utf8')
const matches = [...config.matchAll(/^(?:port|shadow_port) = (\d+)$/gm)]
const previous = [...new Set(matches.map((m) => m[1]))]
if (previous.length !== matches.length || previous.length < 6)
  throw Error('Unexpected Supabase port configuration')
const reservations = []
try {
  const replacements = new Map()
  for (const port of previous) {
    const server = createServer()
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '0.0.0.0', resolve)
    })
    reservations.push(server)
    replacements.set(port, server.address().port)
  }
  const apiPort = config.match(
    /^\[api\]\n(?:(?!\[)[^\n]*\n)*?port = (\d+)$/m,
  )?.[1]
  if (!apiPort || !config.includes('# [edge_runtime.secrets]'))
    throw Error('Missing local gateway configuration')
  config = config.replace(
    '# [edge_runtime.secrets]',
    `[edge_runtime.secrets]\nMEDIA_PUBLIC_BASE_URL = "http://127.0.0.1:${replacements.get(apiPort)}"`,
  )
  config = config.replace(
    /^project_id = ".*"$/m,
    `project_id = "deardaily-ci-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}"`,
  )
  config = config.replace(
    /^(port|shadow_port) = (\d+)$/gm,
    (_, field, port) => `${field} = ${replacements.get(port)}`,
  )
  if (process.argv[2] === '--registration') {
    if (process.env.GITHUB_ACTIONS !== 'true')
      throw Error('Registration fixtures require an isolated Actions runner')
    const before = config
    // Only the disposable registration job needs two signups and one reset.
    config = config.replace(
      /^(\[auth\]\n(?:(?!\[)[^\n]*\n)*?)enable_signup = false$/m,
      '$1enable_signup = true',
    )
    if (
      config === before ||
      !/^\[local_smtp\]\nenabled = true$/m.test(config) ||
      /^\[auth\.email\.smtp\]/m.test(config) ||
      !/^project_id = "deardaily-ci-\d+-\d+"$/m.test(config)
    )
      throw Error('Expected isolated local Auth and mail capture')
    config = config.replace(
      /^(\[auth\.rate_limit\]\n(?:(?!\[)[^\n]*\n)*?)email_sent = 2$/m,
      '$1email_sent = 3',
    )
  }
  await writeFile(path, config)
  console.log(
    'Configured an isolated CI project with reserved free ports; no hosted settings changed.',
  )
} finally {
  await Promise.all(
    reservations.map(
      (server) => new Promise((resolve) => server.close(resolve)),
    ),
  )
}
