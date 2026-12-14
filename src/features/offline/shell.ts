export const offlineJournalEnabled =
  import.meta.env.VITE_ENABLE_OFFLINE_JOURNAL === 'true'

async function activeServiceWorkerRegistration() {
  const current = await navigator.serviceWorker.getRegistration()
  if (current?.active) return current

  let timeout: number | undefined
  const ready = await Promise.race([
    navigator.serviceWorker.ready.catch(() => undefined),
    new Promise<undefined>((resolve) => {
      timeout = window.setTimeout(() => resolve(undefined), 8_000)
    }),
  ]).finally(() => {
    if (timeout !== undefined) window.clearTimeout(timeout)
  })
  if (ready?.active) return ready

  const latest = await navigator.serviceWorker.getRegistration()
  if (latest?.active) return latest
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
