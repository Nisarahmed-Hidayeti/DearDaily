import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { DeletionRequest } from './DeletionRequest'

const rpc = vi.hoisted(() => vi.fn())
const client = { rpc }
const session = { user: { id: 'disposable-account' } }
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ client, session }),
}))

it('reconciles a lost submission response with the recorded request status', async () => {
  let recorded = false
  rpc.mockImplementation((method: string) => {
    if (method === 'request_account_deletion') {
      recorded = true
      return Promise.reject(Error('Response lost'))
    }
    return {
      abortSignal: async () => ({
        data: recorded ? '2026-11-30T00:00:00Z' : null,
        error: null,
      }),
    }
  })
  render(
    <MemoryRouter>
      <DeletionRequest />
    </MemoryRouter>,
  )
  fireEvent.click(
    screen.getByRole('button', { name: 'Request account deletion' }),
  )
  fireEvent.click(
    screen.getByRole('button', { name: 'Confirm deletion request' }),
  )
  expect(await screen.findByText(/Awaiting owner review/)).toBeVisible()
  expect(
    screen.queryByRole('button', { name: 'Request account deletion' }),
  ).toBeNull()
  expect(
    rpc.mock.calls.filter(([method]) => method === 'request_account_deletion'),
  ).toHaveLength(1)
})
