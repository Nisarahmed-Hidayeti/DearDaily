import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { Modal } from './Shared'

it('keeps Home modal presentation and dismissal unchanged', () => {
  const onClose = vi.fn()
  render(
    <MemoryRouter initialEntries={['/']}>
      <Modal title="Home dialog" onClose={onClose}>
        <p>Home content</p>
      </Modal>
    </MemoryRouter>,
  )

  const dialog = screen.getByRole('dialog', { name: 'Home dialog' })
  expect(dialog).not.toHaveClass('modal-responsive')
  fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }))
  expect(onClose).toHaveBeenCalledTimes(1)
})

it('uses a responsive non-Home modal and lets its close animation finish', async () => {
  const onClose = vi.fn()
  render(
    <MemoryRouter initialEntries={['/app/journal']}>
      <Modal title="Journal dialog" onClose={onClose}>
        <p>Journal content</p>
      </Modal>
    </MemoryRouter>,
  )

  const dialog = screen.getByRole('dialog', { name: 'Journal dialog' })
  expect(dialog).toHaveClass('modal-responsive')
  fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }))
  expect(dialog).toHaveClass('is-closing')
  expect(onClose).not.toHaveBeenCalled()
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
})
