import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useAuth } from '../auth/AuthProvider'
import { createUuid } from '../../lib/uuid'
import { createJournalKey, unlockJournalKey } from './crypto'
import { addVault, listVaults, OfflineJournal, type Vault } from './database'
import {
  downloadJournal,
  downloadJournalMedia,
  syncJournal,
  verifiedAccountClient,
} from './sync'
import { offlineJournalEnabled, prepareOfflineShell } from './shell'

type OfflineState = {
  device: Vault | undefined
  journal: OfflineJournal | undefined
  localMode: boolean
  online: boolean
  ready: boolean
  changed: number
  message: string
  lastSync: Date | undefined
  enable: (passphrase: string) => Promise<void>
  unlock: (passphrase: string) => Promise<void>
  refresh: () => Promise<void>
  downloadMedia: () => Promise<number>
  remove: () => Promise<void>
  lock: () => void
  open: () => void
  openCloud: () => void
  notifySaved: () => void
}
const OfflineContext = createContext<OfflineState | null>(null)
export function useOffline() {
  return useContext(OfflineContext)
}

export function OfflineProvider({ children }: { children: ReactNode }) {
  return offlineJournalEnabled ? (
    <DeviceProvider>{children}</DeviceProvider>
  ) : (
    children
  )
}

function DeviceProvider({ children }: { children: ReactNode }) {
  const { client, session, loading, recovery } = useAuth()
  const account = session?.user.id
  const [devices, setDevices] = useState<Vault[]>([])
  const [ready, setReady] = useState(false)
  const [journal, setJournal] = useState<OfflineJournal>()
  const [online, setOnline] = useState(navigator.onLine)
  const [localMode, setLocalMode] = useState(
    () =>
      !navigator.onLine ||
      !!document.querySelector('meta[name="deardaily-offline-shell"]'),
  )
  const [changed, setChanged] = useState(0)
  const [message, setMessage] = useState('')
  const [lastSync, setLastSync] = useState<Date>()
  const [authAccount, setAuthAccount] = useState(account)
  const work = useRef<AbortController | null>(null)
  const channel = useRef<BroadcastChannel | undefined>(undefined)
  const kickSync = useRef<(() => void) | undefined>(undefined)
  const dirtyEditors = useRef(0)
  const trackUnsavedEditor = useCallback(() => {
    dirtyEditors.current++
    return () => {
      dirtyEditors.current--
    }
  }, [])
  const device = account
    ? devices.find((item) => item.account === account)
    : devices.length === 1
      ? devices[0]
      : undefined

  if (account !== authAccount) {
    setAuthAccount(account)
    if (account && account !== journal?.account) {
      setJournal(undefined)
      setMessage('')
      setLastSync(undefined)
    }
  }
  const unlocked =
    journal && (!account || account === journal.account) && !recovery
      ? journal
      : undefined
  const notifySaved = useCallback(() => {
    setChanged((value) => value + 1)
    kickSync.current?.()
    channel.current?.postMessage('changed')
  }, [])

  useEffect(() => {
    let active = true
    const update = () => setOnline(navigator.onLine)
    const read = () =>
      void listVaults()
        .then((records) => {
          if (active) setDevices(records)
        })
        .catch(() => {
          if (active) setMessage('Browser storage is unavailable.')
        })
        .finally(() => {
          if (active) setReady(true)
        })
    read()
    const changes =
      typeof BroadcastChannel === 'function'
        ? new BroadcastChannel('deardaily-offline-journal')
        : undefined
    channel.current = changes
    if (changes)
      changes.onmessage = ({ data }) => {
        if (data === 'removed') {
          setJournal(undefined)
          read()
        }
        if (data === 'changed') {
          setChanged((value) => value + 1)
          kickSync.current?.()
        }
      }
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    function resume() {
      update()
      read()
    }
    window.addEventListener('focus', resume)
    window.addEventListener('pageshow', resume)
    return () => {
      active = false
      channel.current = undefined
      changes?.close()
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
      window.removeEventListener('focus', resume)
      window.removeEventListener('pageshow', resume)
    }
  }, [])

  useEffect(() => {
    if (!unlocked || !client || !session || !online || recovery || loading)
      return
    const controller = new AbortController()
    work.current = controller
    let timer: number | undefined
    let running = false
    let failures = 0
    let again = false
    const run = async () => {
      if (controller.signal.aborted || running) return
      running = true
      window.clearTimeout(timer)
      try {
        if (
          !(await unlocked.list()).some(
            ({ copy }) => copy.dirty && !copy.conflict,
          )
        )
          return
        const verified = await verifiedAccountClient(
          client,
          session,
          unlocked.account,
          controller.signal,
        )
        await syncJournal(unlocked, verified, controller.signal)
        if (!controller.signal.aborted) {
          setLastSync(new Date())
          setMessage('')
          failures = 0
          // If an edit arrived during a request, process it on the next pass.
          setChanged((value) => value + 1)
          channel.current?.postMessage('changed')
          again = true
        }
      } catch {
        if (!controller.signal.aborted) {
          setMessage(
            'Changes are on this device. Cloud synchronization is paused.',
          )
          timer = window.setTimeout(
            run,
            Math.min(60_000, 2_000 * 2 ** Math.min(++failures, 5)),
          )
        }
      } finally {
        running = false
        if (again && !controller.signal.aborted) {
          again = false
          timer = window.setTimeout(run, 900)
        }
      }
    }
    kickSync.current = () => {
      if (running) {
        again = true
      } else if (!failures) {
        window.clearTimeout(timer)
        timer = window.setTimeout(run, 900)
      }
    }
    timer = window.setTimeout(run, 900)
    window.addEventListener('focus', run)
    return () => {
      window.removeEventListener('focus', run)
      window.clearTimeout(timer)
      controller.abort()
      kickSync.current = undefined
      if (work.current === controller) work.current = null
    }
  }, [client, loading, online, recovery, session, unlocked])

  const download = async (target: OfflineJournal) => {
    if (!client || !session || recovery || !navigator.onLine)
      throw new Error('Sign in online to download your journal.')
    const controller = new AbortController()
    const verified = await verifiedAccountClient(
      client,
      session,
      target.account,
      controller.signal,
    )
    await prepareOfflineShell()
    await downloadJournal(target, verified, controller.signal)
    setDevices(await listVaults())
    notifySaved()
  }

  async function enable(passphrase: string) {
    if (!client || !session || recovery || !navigator.onLine)
      throw new Error('Sign in online to set up offline access.')
    const persistenceRequest = (async () => {
      let timeout: number | undefined
      try {
        const request = navigator.storage?.persist?.()
        if (!request) return false
        return await Promise.race([
          request,
          new Promise<boolean>((resolve) => {
            timeout = window.setTimeout(() => resolve(false), 1500)
          }),
        ])
      } catch {
        return false
      } finally {
        if (timeout !== undefined) window.clearTimeout(timeout)
      }
    })()
    const { data, error } = await client.auth.getUser(session.access_token)
    if (error || data.user?.id !== session.user.id)
      throw new Error('Could not verify your account.')
    await persistenceRequest
    const key = await createJournalKey(session.user.id, passphrase)
    const newVault = {
      account: session.user.id,
      id: createUuid(),
      key,
      complete: false,
    }
    await addVault(newVault)
    setDevices(await listVaults())
    const target = new OfflineJournal(
      newVault,
      await unlockJournalKey(newVault.account, passphrase, key),
    )
    setJournal(target)
    await download(target)
  }

  async function unlock(passphrase: string) {
    if (!device || recovery || (account && account !== device.account))
      throw new Error('This account has no offline journal on this device.')
    setJournal(
      new OfflineJournal(
        device,
        await unlockJournalKey(device.account, passphrase, device.key),
      ),
    )
  }

  function lock() {
    if (dirtyEditors.current)
      throw new Error(
        'Wait for local saving or export your changes before locking.',
      )
    work.current?.abort()
    setJournal(undefined)
    setMessage('')
  }

  async function remove() {
    if (!unlocked)
      throw new Error('Unlock this journal before removing its device copy.')
    if (dirtyEditors.current)
      throw new Error('Finish saving or export your writing first.')
    work.current?.abort()
    await unlocked.removeFromDevice()
    channel.current?.postMessage('removed')
    setJournal(undefined)
    setDevices(await listVaults())
    setLocalMode(false)
  }

  return (
    <OfflineContext.Provider
      value={{
        device,
        journal: unlocked,
        localMode,
        online,
        ready,
        changed,
        message,
        lastSync,
        enable,
        unlock,
        refresh: async () => {
          if (!unlocked)
            throw new Error('Unlock this journal to refresh the download.')
          await download(unlocked)
        },
        downloadMedia: async () => {
          if (!unlocked || !client || !session || recovery)
            throw new Error(
              'Unlock this journal and sign in to download media.',
            )
          const signal = AbortSignal.timeout(120_000)
          const verified = await verifiedAccountClient(
            client,
            session,
            unlocked.account,
            signal,
          )
          return downloadJournalMedia(unlocked, verified, signal)
        },
        remove,
        lock,
        open: () => setLocalMode(true),
        openCloud: () => setLocalMode(false),
        notifySaved,
      }}
    >
      <OfflineWriteGuard.Provider value={trackUnsavedEditor}>
        {children}
      </OfflineWriteGuard.Provider>
    </OfflineContext.Provider>
  )
}

export const OfflineWriteGuard = createContext<(() => () => void) | null>(null)
