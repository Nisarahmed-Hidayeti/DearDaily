import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { followingChangedEvent } from './followingEvents'
import { FollowButton } from './ReaderActions'

const authState = vi.hoisted(() => ({
  client: null as unknown,
  session: { user: { id: 'reader-a', is_anonymous: false } },
  loading: false,
}))

vi.mock('../auth/AuthProvider', () => ({ useAuth: () => authState }))

let changedListener: EventListener | undefined

describe('FollowButton', () => {
  afterEach(() => {
    cleanup()
    if (changedListener)
      window.removeEventListener(followingChangedEvent, changedListener)
    changedListener = undefined
  })

  it('announces the current action and refreshes followers after confirmed changes', async () => {
    let active = false
    const rpc = vi.fn((_name: string, args: { enabled: boolean | null }) => {
      if (args.enabled === true) active = true
      if (args.enabled === false) active = false
      const response = Promise.resolve({ data: active, error: null })
      return Object.assign(response, { abortSignal: () => response })
    })
    authState.client = { rpc }
    const changed = vi.fn()
    changedListener = changed
    window.addEventListener(followingChangedEvent, changedListener)
    render(
      <MemoryRouter>
        <FollowButton username="writer_a" />
      </MemoryRouter>,
    )
    const follow = await screen.findByRole('button', {
      name: 'Follow @writer_a',
    })
    expect(follow).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(follow)
    const unfollow = await screen.findByRole('button', {
      name: 'Unfollow @writer_a',
    })
    expect(unfollow).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(unfollow)
    expect(
      await screen.findByRole('button', { name: 'Follow @writer_a' }),
    ).toHaveAttribute('aria-pressed', 'false')
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(2))
    expect(rpc).toHaveBeenCalledWith('dd_writer_follow', {
      handle: 'writer_a',
      enabled: null,
    })
    expect(rpc).toHaveBeenCalledWith('dd_writer_follow', {
      handle: 'writer_a',
      enabled: true,
    })
    expect(rpc).toHaveBeenCalledWith('dd_writer_follow', {
      handle: 'writer_a',
      enabled: false,
    })
  })
})
