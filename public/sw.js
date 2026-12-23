/* global self, caches, fetch, URL, Request */
const cacheName = 'deardaily-static-v3-hollow-logo'
const shellRelease = null
const shellPrefix = 'deardaily-shell-'
const shellCache = shellRelease && shellPrefix + shellRelease.version
const shellPage = '/offline-app.html'
const offlineAssets = ['/offline.html', '/icons/icon-192.png']

function prepareShell() {
  return caches.open(shellCache).then((cache) => {
    // Cache.addAll publishes the complete batch together.
    return cache.addAll(
      shellRelease.assets.map(
        (path) =>
          new Request(path, {
            cache: 'reload',
            credentials: 'omit',
            redirect: 'error',
            integrity: shellRelease.integrity[path],
          }),
      ),
    )
  })
}

self.addEventListener('message', (event) => {
  if (
    !shellRelease ||
    event.data !== 'prepare-offline-shell' ||
    !event.ports[0]
  )
    return
  event.waitUntil(
    prepareShell().then(
      () => event.ports[0].postMessage({ ready: true }),
      () => event.ports[0].postMessage({ ready: false }),
    ),
  )
})

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(offlineAssets))
      .then(async () => {
        if (!shellRelease) return
        const names = await caches.keys()
        for (const name of names.filter(
          (name) => name.startsWith(shellPrefix) && name !== shellCache,
        )) {
          const cache = await caches.open(name)
          if (await cache.match(shellPage)) {
            await prepareShell()
            break
          }
        }
      }),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      await Promise.all(
        names
          .filter(
            (name) =>
              name.startsWith('deardaily-static-') && name !== cacheName,
          )
          .map((name) => caches.delete(name)),
      )
      // A still-open old app may lazy-load a hashed editor chunk after this
      // worker activates. Keep prior release caches while any tab is open.
      // They are reclaimed on a later activation with no window clients.
      if (shellRelease && 'clients' in self) {
        const windows = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        })
        if (!windows.length)
          await Promise.all(
            names
              .filter(
                (name) => name.startsWith(shellPrefix) && name !== shellCache,
              )
              .map((name) => caches.delete(name)),
          )
      }
      // Registration and activation can finish after a page is already open.
      // Claim it now so its first offline navigation is handled consistently.
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  // Private comment RPCs contain user-specific data. Even if a same-origin
  // API proxy is configured later, the worker must never answer from cache.
  if (/\/rest\/v1\/rpc\/dd_[a-z0-9_]+$/i.test(url.pathname)) return
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (url.pathname === shellPage) return
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const privateRoute =
          !url.search &&
          /^\/(?:app(?:\/(?:journal|settings|write(?:\/[a-f0-9-]{36})?))?)?\/?$/.test(
            url.pathname,
          )
        if (shellRelease && privateRoute) {
          const shell = await caches.match(shellPage, { cacheName: shellCache })
          if (shell) return shell
        }
        return caches
          .open(cacheName)
          .then((cache) => cache.match('/offline.html'))
      }),
    )
    return
  }
  if (url.search || request.headers.has('authorization')) return
  const shellAsset =
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/fonts/') ||
    (url.pathname.startsWith('/covers/') && /-thumb\.jpg$/.test(url.pathname))
  if (shellRelease && shellAsset) {
    event.respondWith(
      caches.match(url.pathname).then((asset) => asset ?? fetch(request)),
    )
    return
  }
  if (!offlineAssets.includes(url.pathname)) return
  event.respondWith(
    caches
      .open(cacheName)
      .then((cache) =>
        cache
          .match(url.pathname)
          .then((response) => response ?? fetch(request)),
      ),
  )
})
