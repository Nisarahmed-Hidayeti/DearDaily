import { afterEach, describe, expect, it, vi } from 'vitest'
import { prepareOfflineShell } from './shell'

describe('prepareOfflineShell', () => {
  const originalServiceWorker = Object.getOwnPropertyDescriptor(
    navigator,
    'serviceWorker',
  )

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    if (originalServiceWorker)
      Object.defineProperty(navigator, 'serviceWorker', originalServiceWorker)
    else Reflect.deleteProperty(navigator, 'serviceWorker')
  })

  it('re-registers the root worker when its registration has no active worker', async () => {
    let portMessage: ((event: MessageEvent) => void) | null = null
    const channel = {
      port1: {
        close: vi.fn(),
        set onmessage(handler: ((event: MessageEvent) => void) | null) {
          portMessage = handler
        },
      },
      port2: {
        postMessage: (data: unknown) => {
          queueMicrotask(() => portMessage?.({ data } as MessageEvent))
        },
      },
    }
    vi.stubGlobal(
      'MessageChannel',
      class {
        constructor() {
          return channel
        }
      },
    )

    const postMessage = vi.fn((_message: string, ports: MessagePort[]) =>
      ports[0].postMessage({ ready: true }),
    )
    const active = { postMessage } as unknown as ServiceWorker
    const registration = { active } as ServiceWorkerRegistration
    const inactive = {
      scope: window.location.origin + '/',
      active: null,
      installing: null,
      waiting: null,
    } as unknown as ServiceWorkerRegistration
    const serviceWorker = {
      getRegistration: vi.fn().mockResolvedValue(inactive),
      getRegistrations: vi.fn().mockResolvedValue([inactive]),
      register: vi.fn().mockResolvedValue(registration),
      ready: Promise.resolve(registration),
    } as unknown as ServiceWorkerContainer
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: serviceWorker,
    })

    await expect(prepareOfflineShell()).resolves.toBeUndefined()
    expect(serviceWorker.getRegistration).toHaveBeenCalledTimes(1)
    expect(serviceWorker.register).toHaveBeenCalledWith('/sw.js')
    expect(postMessage).toHaveBeenCalledWith(
      'prepare-offline-shell',
      expect.any(Array),
    )
  })

  it('uses the matching active registration when direct lookup is transiently empty', async () => {
    let portMessage: ((event: MessageEvent) => void) | null = null
    const channel = {
      port1: {
        close: vi.fn(),
        set onmessage(handler: ((event: MessageEvent) => void) | null) {
          portMessage = handler
        },
      },
      port2: {
        postMessage: (data: unknown) => {
          queueMicrotask(() => portMessage?.({ data } as MessageEvent))
        },
      },
    }
    vi.stubGlobal(
      'MessageChannel',
      class {
        constructor() {
          return channel
        }
      },
    )

    const postMessage = vi.fn((_message: string, ports: MessagePort[]) =>
      ports[0].postMessage({ ready: true }),
    )
    const active = { postMessage } as unknown as ServiceWorker
    const registration = {
      scope: window.location.origin + '/',
      active,
    } as ServiceWorkerRegistration
    const serviceWorker = {
      getRegistration: vi.fn().mockResolvedValue(undefined),
      getRegistrations: vi.fn().mockResolvedValue([registration]),
      ready: new Promise<ServiceWorkerRegistration>(() => {}),
    } as unknown as ServiceWorkerContainer
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: serviceWorker,
    })

    await expect(prepareOfflineShell()).resolves.toBeUndefined()
    expect(serviceWorker.getRegistration).toHaveBeenCalledWith(
      window.location.href,
    )
    expect(postMessage).toHaveBeenCalledWith(
      'prepare-offline-shell',
      expect.any(Array),
    )
  })

  it('retains a bounded recovery error when no active registration appears', async () => {
    vi.useFakeTimers()
    const serviceWorker = {
      getRegistration: vi.fn().mockResolvedValue(undefined),
      getRegistrations: vi.fn().mockResolvedValue([]),
      ready: new Promise<ServiceWorkerRegistration>(() => {}),
    } as unknown as ServiceWorkerContainer
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: serviceWorker,
    })

    const pending = expect(prepareOfflineShell()).rejects.toThrow(
      'Reload DearDaily to finish preparing offline access.',
    )
    await vi.advanceTimersByTimeAsync(8_000)
    await pending
  })
})
