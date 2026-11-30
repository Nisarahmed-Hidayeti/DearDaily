import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { PinControl } from './PinControl'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ client: { rpc } }),
}))

it('keeps the pin unchanged when the profile quota is full', async () => {
  rpc.mockResolvedValue({ error: { code: '54000' } })
  const onChange = vi.fn()
  render(
    <PinControl
      id="example"
      label="Synthetic story"
      pinned={false}
      scope="profile"
      onChange={onChange}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Pin Synthetic story' }))
  expect(await screen.findByRole('status')).toHaveTextContent(
    'up to six profile stories',
  )
  expect(onChange).not.toHaveBeenCalled()
  expect(rpc).toHaveBeenCalledWith('set_profile_story_pin', {
    target: 'example',
    pinned: true,
  })
})

it('confirms a private unpin through the journal-only action', async () => {
  rpc.mockResolvedValue({ error: null })
  const onChange = vi.fn()
  render(
    <PinControl
      id="example"
      label="Synthetic page"
      pinned
      scope="journal"
      onChange={onChange}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Unpin Synthetic page' }))
  await vi.waitFor(() => expect(onChange).toHaveBeenCalledOnce())
  expect(rpc).toHaveBeenLastCalledWith('set_journal_pin', {
    target: 'example',
    pinned: false,
  })
})
