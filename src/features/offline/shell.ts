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

  let timeout: number | undefined
  const serviceWorker = navigator.serviceWorker
  // A registration can exist without an active worker after a failed or
  // interrupted installation. Re-registering the same root worker is
  // idempotent and lets the browser finish installation before we retry.
  const recovered = await Promise.race([
    (async () => {
      const registration = await serviceWorker.register('/sw.js')
      if (registration.active) return registration
      return serviceWorker.ready
    })().catch(() => undefined),
    new Promise<undefined>((resolve) => {
      timeout = window.setTimeout(() => resolve(undefined), 8_000)
    }),
  ]).finally(() => {
    if (timeout !== undefined) window.clearTimeout(timeout)
  })
  if (recovered?.active) return recovered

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
