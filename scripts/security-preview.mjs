// Serve the policy at the HTTP layer, including documents cached by the worker.
// Playwright routes can be short-circuited by later handlers or a service worker.
import { preview } from 'vite'
import { browserPolicy } from './browser-policy.mjs'

export function securityPreview(port, policy = browserPolicy, proxy = undefined) {
  return preview({
    preview: {
      host: '127.0.0.1',
      port,
      strictPort: true,
      headers: { 'Content-Security-Policy': policy },
      ...(proxy ? { proxy } : {}),
    },
  })
}
