import assert from 'node:assert/strict'
import console from 'node:console'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { URL } from 'node:url'

const origin = 'https://journal.example'
const handlers = new Map()
const offline = { title: 'Offline fixture' }
const live = { title: 'Live fixture' }
let fail = false
let cacheReads = 0
vm.runInNewContext(
  await readFile(new URL('../public/sw.js', import.meta.url), 'utf8'),
  {
    URL,
    self: {
      location: { origin },
      addEventListener: (event, handler) => handlers.set(event, handler),
    },
    fetch: async () => {
      if (fail) throw new Error('Synthetic navigation failure')
      return live
    },
    caches: {
      open: async () => ({
        match: async (path) => {
          assert.equal(path, '/offline.html')
          cacheReads++
          return offline
        },
      }),
    },
  },
)

function request(url, mode = 'navigate') {
  let response
  handlers.get('fetch')({
    request: { url, mode, method: 'GET', headers: new Map() },
    respondWith(value) {
      response = value
    },
  })
  return response
}

assert.equal(await request(origin + '/app/write'), live)
assert.equal(cacheReads, 0, 'successful private navigation bypasses the cache')
fail = true
assert.equal(await request(origin + '/app/write'), offline)
fail = false
assert.equal(await request(origin + '/app/write'), live)
assert.equal(cacheReads, 1, 'a successful reconnect uses the network again')
assert.equal(request('https://api.example/private', 'cors'), undefined)
assert.equal(request(origin + '/app/write', 'cors'), undefined)
console.log(
  'PASS service worker navigation fallback, reconnect, and cache isolation',
)
