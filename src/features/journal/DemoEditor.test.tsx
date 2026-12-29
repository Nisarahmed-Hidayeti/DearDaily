import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import RouteFocus from '../../app/RouteFocus'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DemoEditor from './DemoEditor'
import { listDeviceDrafts, saveDeviceDraft } from './localDrafts'
import { availableMoods, journalCategories } from './entryMetadata'
import { newDraft } from './journalApi'
import { photographicCovers } from '../rich-editor/covers'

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

    await user.click(screen.getByRole('button', { name: 'Add mood' }))
    const moodGroup = screen.getByRole('group', {
      name: 'Mood (optional)',
    })
    expect(
      moodGroup.querySelectorAll('.moods button'),
    ).toHaveLength(availableMoods.length)
    await user.click(screen.getByRole('button', { name: 'All moods' }))
    expect(moodGroup.querySelectorAll('.moods button')).toHaveLength(16)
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

  it('keeps the focused writer through its first saved URL and resets for a new page', async () => {
    function CurrentRoute() {
      return useLocation().pathname.startsWith('/app/write/') ? 'Saved URL' : null
    }
    render(
      <MemoryRouter initialEntries={['/app/write']}>
        <CurrentRoute />
        <RouteFocus />
        <Link to="/app/write">Blank page</Link>
        <main id="main" tabIndex={-1}>
          <Routes>
            <Route path="/app/write" element={<DemoEditor />} />
            <Route path="/app/write/:id" element={<DemoEditor />} />
          </Routes>
        </main>
      </MemoryRouter>,
    )
    const body = screen.getByLabelText('Journal body')
    body.focus()
    fireEvent.change(body, { target: { value: 'Keep this selection' } })
    fireEvent(window, new Event('pagehide'))
    await screen.findByText('Saved URL')
    expect(screen.getByLabelText('Journal body')).toBe(body)
    expect(body).toHaveFocus()
    await userEvent.click(screen.getByRole('link', { name: 'Blank page' }))
    await waitFor(() => expect(screen.getByLabelText('Journal body')).toHaveValue(''))
    expect(listDeviceDrafts()[0].body).toBe('Keep this selection')
  })

  it('opens a local draft through its old bookmarked query link', async () => {
    const id = '22000000-0000-4000-8000-000000000002'
    await saveDeviceDraft(
      { ...newDraft(), title: 'Opened from the old link', body: 'Still here' },
      id,
    )
    render(
      <MemoryRouter initialEntries={[`/app/write?deviceDraft=${id}`]}>
        <DemoEditor />
      </MemoryRouter>,
    )
    expect(await screen.findByLabelText('Entry title')).toHaveValue(
      'Opened from the old link',
    )
    expect(await screen.findByLabelText('Journal body')).toHaveValue(
      'Still here',
    )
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
    await user.click(screen.getByRole('button', { name: 'Add mood' }))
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

  it('keeps the local save status visible and follows completed writes', async () => {
    render(
      <MemoryRouter>
        <DemoEditor />
      </MemoryRouter>,
    )

    expect(screen.getByRole('status')).toHaveTextContent(
      'Saved in this browser',
    )
    fireEvent.change(screen.getByLabelText('Journal body'), {
      target: { value: 'A note that is saving.' },
    })
    expect(screen.getByRole('status')).toHaveTextContent('Saving…')

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Saved in this browser',
      ),
    )
  })

  it('shows a persistent save failure when the browser rejects a write', async () => {
    const originalSetItem = Storage.prototype.setItem
    const setItem = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(function (this: Storage, key, value) {
        if (key === 'deardaily.device-drafts.v1')
          throw new DOMException('Storage quota exceeded', 'QuotaExceededError')
        return originalSetItem.call(this, key, value)
      })

    try {
      render(
        <MemoryRouter>
          <DemoEditor />
        </MemoryRouter>,
      )
      fireEvent.change(screen.getByLabelText('Journal body'), {
        target: { value: 'A note that cannot be saved.' },
      })
      expect(screen.getByRole('status')).toHaveTextContent('Saving…')

      await waitFor(() =>
        expect(screen.getByRole('status')).toHaveTextContent('Couldn’t save'),
      )
      expect(screen.getByRole('alert')).toHaveTextContent(
        'could not safely update its saved drafts',
      )
    } finally {
      setItem.mockRestore()
    }
  })

  it('shows a carried reflection prompt separately from blank journal content', async () => {
    render(
      <MemoryRouter
        initialEntries={[
          '/app/write?prompt=What%20felt%20quietly%20good%20today%3F',
        ]}
      >
        <DemoEditor />
      </MemoryRouter>,
    )
    expect(
      await screen.findByRole('region', { name: 'A moment to reflect' }),
    ).toHaveTextContent('What felt quietly good today?')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close reflection prompt' }))
    expect(screen.queryByRole('region', { name: 'A moment to reflect' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Journal body')).toHaveValue('')
  })

  it('offers the linked idea cover and saves it only after choosing Use cover', async () => {
    const cover = photographicCovers[0]
    render(
      <MemoryRouter
        initialEntries={[`/app/write?prompt=An%20idea&cover=${cover.id}`]}
      >
        <DemoEditor />
      </MemoryRouter>,
    )

    expect(await screen.findByText(`Use “${cover.name}” as this page’s cover?`)).toBeInTheDocument()
    expect(listDeviceDrafts()).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Use cover' }))
    await waitFor(() => {
      expect(listDeviceDrafts()).toHaveLength(1)
      expect(listDeviceDrafts()[0].writing_document?.page).toEqual({
        cover: cover.id,
        position: 50,
      })
    })
    expect(listDeviceDrafts()[0].body).toBe('')
  })

  it('checkpoints a guest entry when the browser closes before the save timer', async () => {
    render(
      <MemoryRouter>
        <DemoEditor />
      </MemoryRouter>,
    )
    fireEvent.change(screen.getByLabelText('Journal body'), {
      target: { value: 'Synthetic page before close' },
    })
    fireEvent(window, new Event('pagehide'))
    await waitFor(() => {
      expect(listDeviceDrafts()[0]).toMatchObject({
        body: 'Synthetic page before close',
        status: 'saved',
      })
    })
  })

  it('keeps unsafe browser data unchanged and offers explicit recovery exports', async () => {
    const raw = '{"version":2,"drafts":[{"body":"Future data"}]}'
    localStorage.setItem('deardaily.device-drafts.v1', raw)
    const user = userEvent.setup()
    const createObjectURL = vi.fn(() => 'blob:recovery-fixture')
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {})
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURL,
    })

    const { unmount } = render(
      <MemoryRouter initialEntries={['/app/write/22000000-0000-4000-8000-000000000001']}>
        <DemoEditor />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'could not safely update its saved drafts',
    )
    await user.type(screen.getByLabelText('Journal body'), 'Unsaved fixture')
    await user.click(
      screen.getByRole('button', { name: 'Export current writing' }),
    )
    await user.click(
      screen.getByRole('button', { name: 'Export original browser storage' }),
    )

    expect(click).toHaveBeenCalledTimes(2)
    expect(localStorage.getItem('deardaily.device-drafts.v1')).toBe(raw)
    unmount()
    click.mockRestore()
    Reflect.deleteProperty(URL, 'createObjectURL')
  })
})
