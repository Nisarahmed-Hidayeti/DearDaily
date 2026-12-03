import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import DemoEditor from './DemoEditor'
import { listDeviceDrafts } from './localDrafts'
import { availableMoods, journalCategories } from './entryMetadata'

describe('device-only writing experience', () => {
  beforeEach(() => localStorage.clear())

  it('shares the supported mood and category options and describes guest privacy clearly', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <DemoEditor />
      </MemoryRouter>,
    )
    await user.click(screen.getByRole('button', { name: 'Details & share' }))

    const moodGroup = screen.getByRole('group', {
      name: 'How are you feeling?',
    })
    expect(
      within(moodGroup)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-pressed')),
    ).toHaveLength(availableMoods.length)
    expect(
      Array.from(
        (screen.getByLabelText('Journal category') as HTMLSelectElement)
          .options,
      ).map((option) => option.value),
    ).toEqual([...journalCategories])
    expect(screen.queryByLabelText('Entry visibility')).not.toBeInTheDocument()
    expect(screen.queryByText('Private on this device')).not.toBeInTheDocument()
    expect(screen.queryByText('Saves as you type')).not.toBeInTheDocument()
  })

  it('saves real guest writing and metadata to device storage', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <DemoEditor />
      </MemoryRouter>,
    )

    await user.click(screen.getByRole('button', { name: 'Details & share' }))

    await user.type(screen.getByLabelText('Entry title'), 'A quiet day')
    await user.type(
      screen.getByLabelText('Journal body'),
      'A real private note.',
    )
    await user.click(screen.getByRole('button', { name: /Happy/ }))
    await user.selectOptions(
      screen.getByLabelText('Journal category'),
      'Travel',
    )
    await waitFor(() => {
      const pages = JSON.parse(
        localStorage.getItem('deardaily.device-drafts.v1') ?? '[]',
      )
      expect(pages).toHaveLength(1)
      expect(pages[0]).toMatchObject({
        title: 'A quiet day',
        body: 'A real private note.',
        mood: 'Happy',
        category: 'Travel',
        status: 'saved',
      })
    })
  })

  it('checkpoints a guest entry when the browser closes before the save timer', () => {
    render(
      <MemoryRouter>
        <DemoEditor />
      </MemoryRouter>,
    )
    fireEvent.change(screen.getByLabelText('Journal body'), {
      target: { value: 'Synthetic page before close' },
    })
    fireEvent(window, new Event('pagehide'))
    expect(listDeviceDrafts()[0]).toMatchObject({
      body: 'Synthetic page before close',
      status: 'saved',
    })
  })
})
