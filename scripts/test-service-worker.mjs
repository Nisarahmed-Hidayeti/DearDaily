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
let clientClaims = 0
const deletedCaches = []
vm.runInNewContext(
  await readFile(new URL('../public/sw.js', import.meta.url), 'utf8'),
  {
    URL,
    self: {
      location: { origin },
      clients: { claim: async () => { clientClaims++ } },
      addEventListener: (event, handler) => handlers.set(event, handler),
    },
    fetch: async () => {
      if (fail) throw new Error('Synthetic navigation failure')
      return live
    },
    caches: {
      keys: async () => ['deardaily-static-v1', 'deardaily-static-v2', 'deardaily-static-v3-hollow-logo', 'another-app'],
      delete: async (name) => deletedCaches.push(name),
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

function request(url, mode = 'navigate', headers = new Map()) {
  let response
  handlers.get('fetch')({
    request: { url, mode, method: 'GET', headers },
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
assert.equal(
  request(origin + '/rest/v1/rpc/dd_get_comment_roots', 'cors'),
  undefined,
  'comment RPC requests bypass the service worker cache',
)
assert.equal(request(origin + '/icons/icon-192.png?token=private', 'cors'), undefined)
assert.equal(request(origin + '/icons/icon-192.png', 'cors', new Map([['authorization', 'Bearer synthetic']])), undefined)
let activation
handlers.get('activate')({ waitUntil: (work) => { activation = work } })
await activation
assert.deepEqual(deletedCaches, ['deardaily-static-v1', 'deardaily-static-v2'])
assert.equal(clientClaims, 1, 'activation claims already-open pages in scope')
console.log(
  'PASS service worker navigation fallback, reconnect, cache isolation, and page claiming',
)
