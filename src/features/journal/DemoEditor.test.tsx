import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import DemoEditor from './DemoEditor'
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
    await user.click(screen.getByRole('button', { name: /exit focus/i }))
    await user.click(screen.getByRole('button', { name: 'Share & details' }))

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
    expect(screen.getByText('Private on this device')).toBeInTheDocument()
  })

  it('saves real guest writing and metadata to device storage', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <DemoEditor />
      </MemoryRouter>,
    )

    await user.click(screen.getByRole('button', { name: /exit focus/i }))
    await user.click(screen.getByRole('button', { name: 'Share & details' }))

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
    await user.click(
      within(document.querySelector('.writer-topbar')!).getByRole('button', {
        name: 'Save now',
      }),
    )

    const drafts = JSON.parse(
      localStorage.getItem('deardaily.device-drafts.v1') ?? '[]',
    )
    expect(drafts).toHaveLength(1)
    expect(drafts[0]).toMatchObject({
      title: 'A quiet day',
      body: 'A real private note.',
      mood: 'Happy',
      category: 'Travel',
      status: 'draft',
    })
  })
})
