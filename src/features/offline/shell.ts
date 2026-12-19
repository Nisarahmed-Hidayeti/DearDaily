export const offlineJournalEnabled =
  import.meta.env.VITE_ENABLE_OFFLINE_JOURNAL === 'true'

async function registeredForCurrentPage() {
  const current = await navigator.serviceWorker.getRegistration(
    window.location.href,
  )
  if (current?.active) return current

  // Firefox can briefly return no matching registration while the active
  // worker is already present in the origin's registration list. Resolve the
  // page's most-specific scope before waiting on `ready`, which can otherwise
  // remain pending for the full timeout.
  const registrations = await navigator.serviceWorker
    .getRegistrations()
    .catch(() => [])
  const pageUrl = new URL(window.location.href)
  const matching = registrations
    .filter((registration) => {
      const scopeUrl = new URL(registration.scope)
      return (
        scopeUrl.origin === pageUrl.origin &&
        pageUrl.href.startsWith(scopeUrl.href)
      )
    })
    .sort((left, right) => right.scope.length - left.scope.length)[0]
  return matching?.active ? matching : undefined
}

async function activeServiceWorkerRegistration() {
  const current = await registeredForCurrentPage()
  if (current) return current

  // Quota eviction and browser cleanup can leave a root registration with no
  // active worker. Re-registering the app shell asks the browser to install it
  // again before we wait for readiness.
  const reRegistered = await navigator.serviceWorker
    .register('/sw.js', { scope: '/' })
    .catch(() => undefined)
  if (reRegistered?.active) return reRegistered

  let timeout: number | undefined
  const ready = await Promise.race([
    (async () => {
      // A registration can still be installing when `ready` has already
      // resolved without an active worker. Retry the root registration before
      // trusting that stale readiness result; keep the entire retry bounded.
      const workers = navigator.serviceWorker
      const registration = await workers
        .register('/sw.js', { scope: '/' })
        .catch(() => undefined)
      if (registration?.active) return registration
      return workers.ready.catch(() => undefined)
    })(),
    new Promise<undefined>((resolve) => {
      timeout = window.setTimeout(() => resolve(undefined), 8_000)
    }),
  ]).finally(() => {
    if (timeout !== undefined) window.clearTimeout(timeout)
  })
  if (ready?.active) return ready

  const latest = await registeredForCurrentPage()
  if (latest) return latest
  throw new Error('Reload DearDaily to finish preparing offline access.')
}

export async function prepareOfflineShell() {
  if (!navigator.serviceWorker)
    throw new Error('Offline access is unavailable in this browser.')
  const registration = await activeServiceWorkerRegistration()
  await new Promise<void>((resolve, reject) => {
    const channel = new MessageChannel()
    const timeout = window.setTimeout(() => {
      channel.port1.close()
      reject(
        new Error('Offline pages could not be prepared. Reload and try again.'),
      )
    }, 60_000)
    channel.port1.onmessage = ({ data }) => {
      window.clearTimeout(timeout)
      channel.port1.close()
      if (data?.ready === true) resolve()
      else
        reject(
          new Error(
            'Offline pages could not be prepared. Check your connection and storage.',
          ),
        )
    }
    registration.active!.postMessage('prepare-offline-shell', [channel.port2])
  })
}
