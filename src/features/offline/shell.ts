export const offlineJournalEnabled =
  import.meta.env.VITE_ENABLE_OFFLINE_JOURNAL === 'true'

export async function prepareOfflineShell() {
  if (!navigator.serviceWorker)
    throw new Error('Offline access is unavailable in this browser.')
  const registration = await navigator.serviceWorker.getRegistration()
  if (!registration?.active)
    throw new Error('Reload DearDaily to finish preparing offline access.')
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
