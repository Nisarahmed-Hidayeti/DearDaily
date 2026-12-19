import { describe, expect, it, vi } from 'vitest'
import { navigateToNotFound } from './navigateToNotFound'

describe('navigateToNotFound', () => {
  it('requests Netlify’s HTTP 404 sentinel for missing SPA records', () => {
    const replace = vi.fn()

    navigateToNotFound({ replace })

    expect(replace).toHaveBeenCalledWith('/app-shell.html')
  })
})
