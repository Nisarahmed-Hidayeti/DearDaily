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
    const serviceWorker = {
      getRegistration: vi.fn().mockResolvedValueOnce(undefined),
      getRegistrations: vi.fn().mockResolvedValue([]),
      register: vi.fn().mockRejectedValue(Error('Synthetic offline failure')),
      ready: Promise.resolve(registration),
    } as unknown as ServiceWorkerContainer
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: serviceWorker,
    })

    await expect(prepareOfflineShell()).resolves.toBeUndefined()
    expect(serviceWorker.getRegistration).toHaveBeenCalledTimes(1)
    expect(serviceWorker.register).toHaveBeenCalledTimes(2)
    expect(serviceWorker.register).toHaveBeenCalledWith('/sw.js', { scope: '/' })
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
      register: vi.fn(),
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
    expect(serviceWorker.register).not.toHaveBeenCalled()
    expect(postMessage).toHaveBeenCalledWith(
      'prepare-offline-shell',
      expect.any(Array),
    )
  })

  it('retries root registration when ready resolves to an inactive worker', async () => {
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
    const inactive = { scope: window.location.origin + '/', active: null }
    const postMessage = vi.fn((_message: string, ports: MessagePort[]) =>
      ports[0].postMessage({ ready: true }),
    )
    const active = { scope: window.location.origin + '/', active: { postMessage } }
    const register = vi
      .fn()
      .mockResolvedValueOnce(inactive)
      .mockResolvedValueOnce(active)
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: vi.fn().mockResolvedValue(inactive),
        getRegistrations: vi.fn().mockResolvedValue([inactive]),
        ready: Promise.resolve(inactive),
        register,
      },
    })

    await expect(prepareOfflineShell()).resolves.toBeUndefined()
    expect(register).toHaveBeenCalledTimes(2)
    expect(postMessage).toHaveBeenCalledTimes(1)
  })

  it('retains a bounded recovery error when no active registration appears', async () => {
    vi.useFakeTimers()
    const serviceWorker = {
      getRegistration: vi.fn().mockResolvedValue(undefined),
      getRegistrations: vi.fn().mockResolvedValue([]),
      register: vi.fn().mockRejectedValue(Error('Synthetic offline failure')),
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

  it('re-registers the root worker when quota left no active registration', async () => {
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
    const registration = {
      active: { postMessage },
    } as unknown as ServiceWorkerRegistration
    const serviceWorker = {
      getRegistration: vi.fn().mockResolvedValue(undefined),
      getRegistrations: vi.fn().mockResolvedValue([]),
      register: vi.fn().mockResolvedValue(registration),
      ready: new Promise<ServiceWorkerRegistration>(() => {}),
    } as unknown as ServiceWorkerContainer
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: serviceWorker,
    })

    await expect(prepareOfflineShell()).resolves.toBeUndefined()
    expect(serviceWorker.register).toHaveBeenCalledWith('/sw.js', {
      scope: '/',
    })
    expect(postMessage).toHaveBeenCalledWith(
      'prepare-offline-shell',
      expect.any(Array),
    )
  })

  it('repairs an inactive registration even when ready already resolved without a worker', async () => {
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

    const inactive = {
      scope: window.location.origin + '/',
      active: null,
    } as unknown as ServiceWorkerRegistration
    const postMessage = vi.fn((_message: string, ports: MessagePort[]) =>
      ports[0].postMessage({ ready: true }),
    )
    const register = vi.fn().mockResolvedValue({
      active: { postMessage },
    })
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: vi.fn().mockResolvedValue(inactive),
        getRegistrations: vi.fn().mockResolvedValue([inactive]),
        ready: Promise.resolve(inactive),
        register,
      },
    })

    await expect(prepareOfflineShell()).resolves.toBeUndefined()
    expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/' })
    expect(postMessage).toHaveBeenCalledTimes(1)
  })
})
