import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { moodOptions } from './entryMetadata'
import { MoodPicker } from './MoodPicker'
it('starts with no assumed mood and shows every choice when opened', async () => {
  const change = vi.fn()
  render(<MoodPicker value={null} onChange={change} />)
  expect(screen.getByRole('button', { name: 'Add mood' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Calm' })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Add mood' }))
  expect(screen.queryByRole('button', { name: 'All moods' })).toBeNull()
  for (const [mood] of moodOptions) {
    expect(screen.getByRole('button', { name: mood })).toBeVisible()
  }
})
it('shows all moods immediately in a uniform scrollable grid', async () => {
  const change = vi.fn()
  render(<MoodPicker preview value="Calm" onChange={change} />)
  expect(screen.getByRole('button', { name: 'Grateful' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'More moods' })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Grateful' }))
  expect(change).toHaveBeenCalledWith('Grateful')
})
