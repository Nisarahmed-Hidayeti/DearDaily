import { QuickDraftProvider } from './HomeWriting'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { findOnThisDay, HomeSanctuary } from './HomeSanctuary'
import { homeCoverIds, sampleWritingIdeas, writingIdeas } from './HomeWriting'
import { photographicCovers } from '../rich-editor/covers'
import type { HomeMemory } from './homeMemories'

afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

function memory(id: string, entry_date: string, title = id): HomeMemory {
  return { id, title, entry_date, updated_at: `${entry_date}T12:00:00.000Z` }
}

it('finds the newest previous-year entry for the local calendar date', () => {
  expect(
    findOnThisDay(
      [
        memory('older', '2022-12-27'),
        memory('newer', '2025-12-27'),
        memory('today', '2026-12-27'),
        memory('other-day', '2025-12-26'),
      ],
      '2026-12-27',
    )?.id,
  ).toBe('newer')
})

it('handles leap day and has a clean no-match state', () => {
  expect(findOnThisDay([memory('leap', '2024-02-29')], '2028-02-29')?.id).toBe(
    'leap',
  )
  expect(
    findOnThisDay([memory('nearby', '2023-02-28')], '2028-02-29'),
  ).toBeNull()
  expect(findOnThisDay([], '2026-12-27')).toBeNull()
})

it('shows a memory carousel without exposing private body, mood, or tags', async () => {
  render(
    <MemoryRouter>
      <HomeSanctuary
        memories={[memory('memory-1', '2025-12-27', 'Private title')]}
        recentEntries={[memory('recent-1', '2026-12-26', 'Recent title')]}
        activeDates={['2026-12-26']}
      />
    </MemoryRouter>,
  )
  expect(screen.getByRole('link', { name: /Private title/ })).toHaveAttribute(
    'href',
    '/app/write/memory-1',
  )
  expect(screen.getByRole('link', { name: /Recent title/ })).toBeInTheDocument()
  expect(
    screen.queryByText(/private body|secret tag|private mood/i),
  ).not.toBeInTheDocument()
  expect(
    screen.queryByRole('link', { name: /Continue writing|Write today/ }),
  ).not.toBeInTheDocument()
})

it('leads with a different private journal entry on each reload until the entries have rotated', () => {
  const memories = [
    memory('rotation-a', '2026-12-01', 'First private memory'),
    memory('rotation-b', '2026-11-21', 'Second private memory'),
    memory('rotation-c', '2026-11-10', 'Third private memory'),
    memory('rotation-d', '2026-10-30', 'Fourth private memory'),
  ]
  const leadIds: string[] = []
  const storageKey = 'deardaily.home-lead.v1:guest'

  for (let index = 0; index < memories.length; index += 1) {
    const view = render(
      <MemoryRouter>
        <HomeSanctuary memories={memories} />
      </MemoryRouter>,
    )
    const href = view.container
      .querySelector('.home-memory-title')
      ?.getAttribute('href')
    expect(href).toBeTruthy()
    leadIds.push(href!.split('/').at(-1)!)
    expect(JSON.parse(localStorage.getItem(storageKey) ?? '[]')).toContain(
      leadIds.at(-1),
    )
    view.unmount()
  }

  expect([...new Set(leadIds)]).toHaveLength(memories.length)
})

it('keeps primary memories distinct from recent pages when enough alternatives exist', () => {
  const entries = Array.from({ length: 10 }, (_, index) =>
    memory(`entry-${index}`, `2026-12-${String(27 - index).padStart(2, '0')}`),
  )
  const { container } = render(
    <MemoryRouter>
      <HomeSanctuary memories={entries} recentEntries={entries.slice(0, 3)} />
    </MemoryRouter>,
  )
  const idFromLink = (link: Element) =>
    link.getAttribute('href')?.split('/').at(-1)
  const memoryIds = Array.from(
    container.querySelectorAll('.home-memory-title'),
  ).map(idFromLink)
  const recentIds = Array.from(
    container.querySelectorAll('.home-recent-card'),
  ).map(idFromLink)
  expect(memoryIds.some((id) => recentIds.includes(id))).toBe(false)
})

it('supports horizontal memory selection with the controls and scroll snapping', async () => {
  render(
    <MemoryRouter>
      <HomeSanctuary
        memories={[
          memory('first', '2026-12-24', 'First memory'),
          memory('second', '2026-12-20', 'Second memory'),
        ]}
      />
    </MemoryRouter>,
  )
  const track = screen.getByLabelText('Your memories')
  expect(track).toHaveClass('home-memory-track')
  expect(track.querySelectorAll('[data-memory-index]')).toHaveLength(2)
  const cards = track.querySelectorAll<HTMLElement>('[data-memory-index]')
  vi.spyOn(cards[0], 'getBoundingClientRect').mockReturnValue({
    left: -260,
  } as DOMRect)
  vi.spyOn(cards[1], 'getBoundingClientRect').mockReturnValue({
    left: 0,
  } as DOMRect)
  vi.spyOn(track, 'getBoundingClientRect').mockReturnValue({
    left: 0,
  } as DOMRect)
  fireEvent.scroll(track)
  expect(await screen.findByText('2 / 2')).toBeInTheDocument()
  expect(
    await screen.findByRole('link', { name: /Second memory/ }),
  ).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Previous memory' }))
  expect(screen.getByRole('link', { name: /First memory/ })).toBeInTheDocument()
})

it('moves exactly one memory for each horizontal touch swipe', async () => {
  render(
    <MemoryRouter>
      <HomeSanctuary
        memories={[
          memory('swipe-first', '2026-12-24', 'First swipe memory'),
          memory('swipe-second', '2026-12-20', 'Second swipe memory'),
          memory('swipe-third', '2026-12-16', 'Third swipe memory'),
        ]}
      />
    </MemoryRouter>,
  )
  const track = screen.getByLabelText('Your memories')
  const swipe = (startX: number, endX: number) => {
    fireEvent.pointerDown(track, {
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
      clientX: startX,
      clientY: 100,
    })
    fireEvent.pointerMove(track, {
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
      clientX: endX,
      clientY: 102,
    })
    fireEvent.pointerUp(track, {
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
      clientX: endX,
      clientY: 102,
    })
  }

  expect(screen.getByText('1 / 3')).toBeInTheDocument()
  swipe(260, 80)
  expect(await screen.findByText('2 / 3')).toBeInTheDocument()
  swipe(260, 80)
  expect(await screen.findByText('3 / 3')).toBeInTheDocument()
})

it('opens the prompt in Write with the selected prompt text when there is no memory', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 27, 12))
  render(
    <MemoryRouter>
      <HomeSanctuary memories={[]} />
    </MemoryRouter>,
  )
  const promptLink = screen.getByRole('link', { name: /Write this reflection/ })
  const target = new URL(
    promptLink.getAttribute('href')!,
    'https://deardaily.test',
  )
  expect(target.pathname).toBe('/app/write')
  expect(target.searchParams.get('prompt')).toBeTruthy()
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    target.searchParams.get('prompt')!,
  )
})

it('shows no more than three recent entries and keeps the full journal route', () => {
  render(
    <MemoryRouter>
      <HomeSanctuary
        recentEntries={[
          memory('one', '2026-12-26', 'One'),
          memory('two', '2026-12-25', 'Two'),
          memory('three', '2026-12-24', 'Three'),
          memory('four', '2026-12-23', 'Four'),
        ]}
      />
    </MemoryRouter>,
  )
  expect(screen.getByRole('link', { name: /One/ })).toBeInTheDocument()
  expect(
    screen
      .getByRole('region', { name: /Recent pages/ })
      .querySelector('a[href="/app/write/three"]'),
  ).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Four/ })).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: /My Journal/ })).toHaveAttribute(
    'href',
    '/app/journal',
  )
})

it('lets the user preview and apply suggested artwork without adding public text', async () => {
  const undoArtwork = vi.fn().mockResolvedValue(true)
  const useArtwork = vi.fn().mockResolvedValue(undoArtwork)
  render(
    <MemoryRouter>
      <HomeSanctuary
        memories={[memory('no-cover', '2026-12-20', 'Istanbul')]}
        onUseArtwork={useArtwork}
      />
    </MemoryRouter>,
  )
  await userEvent.click(
    screen.getByRole('button', {
      name: /Preview suggested artwork for Istanbul/,
    }),
  )
  expect(screen.getByRole('dialog', { name: 'Istanbul' })).toBeInTheDocument()
  expect(
    screen.getByText('Only your private entry will change.'),
  ).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Use as cover' }))
  await waitFor(() =>
    expect(useArtwork).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'no-cover' }),
      expect.any(String),
    ),
  )
  expect(await screen.findByRole('status')).toHaveTextContent('Cover added')
  expect(
    screen.queryByRole('button', {
      name: /Preview suggested artwork for Istanbul/,
    }),
  ).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(undoArtwork).toHaveBeenCalledOnce())
  expect(
    screen.getByRole('button', {
      name: /Preview suggested artwork for Istanbul/,
    }),
  ).toBeInTheDocument()
})

it('hides a memory from Home and supports undo', async () => {
  render(
    <MemoryRouter>
      <HomeSanctuary memories={[memory('hide-me', '2026-12-20', 'Hide me')]} />
    </MemoryRouter>,
  )
  await userEvent.click(
    screen.getByRole('button', { name: 'Hide Hide me from Home' }),
  )
  expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(
    await screen.findByRole('link', { name: /Hide me/ }),
  ).toBeInTheDocument()
})

it('marks saved days, keeps today distinct, and opens the correct date across weeks', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 28, 12))
  render(
    <MemoryRouter>
      <HomeSanctuary activeDates={['2026-12-28', '2026-12-27']} />
    </MemoryRouter>,
  )
  const day = screen.getByRole('link', { name: /open saved entries, today/ })
  expect(day).toHaveAttribute('href', '/app/journal?date=2026-12-28')
  expect(day.querySelector('.day-check svg')).toBeInTheDocument()
  expect(document.querySelectorAll('.day-check svg')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Previous week' }))
  expect(
    screen.getByRole('link', { name: /open saved entries/ }),
  ).toHaveAttribute('href', '/app/journal?date=2026-12-27')
  fireEvent.click(screen.getByRole('button', { name: 'Return to this week' }))
  expect(
    screen.getByRole('link', { name: /open saved entries, today/ }),
  ).toBeVisible()
})

it('offers new illustrated ideas without creating pages and keeps the question in sync with Write', () => {
  render(
    <MemoryRouter>
      <HomeSanctuary />
    </MemoryRouter>,
  )
  const first = screen
    .getByRole('link', { name: /Write this reflection/ })
    .getAttribute('href')
  const ideas = screen.getByRole('region', { name: 'Writing ideas' })
  const before = ideas.textContent
  fireEvent.click(screen.getByRole('button', { name: 'Shuffle' }))
  expect(ideas.textContent).not.toBe(before)
  expect(ideas.querySelectorAll('a[href^="/app/write?prompt="]')).toHaveLength(
    3,
  )
  for (const link of ideas.querySelectorAll<HTMLAnchorElement>('a.idea')) {
    const params = new URL(link.href).searchParams
    const cover = params.get('cover')
    expect(params.get('prompt')).toBeTruthy()
    expect(cover).toBeTruthy()
    expect(photographicCovers.some((item) => item.id === cover)).toBe(true)
  }
  fireEvent.click(screen.getByRole('button', { name: 'Another reflection' }))
  const href = screen
    .getByRole('link', { name: /Write this reflection/ })
    .getAttribute('href')
  expect(href).not.toBe(first)
  expect(
    new URL(href!, 'https://deardaily.test').searchParams.get('prompt'),
  ).toBe(screen.getByRole('heading', { level: 1 }).textContent)
})

it('has 25 unique writing ideas and samples three different ideas, covers, and colors', () => {
  expect(writingIdeas).toHaveLength(25)
  expect(new Set(writingIdeas.map(([name]) => name)).size).toBe(25)
  const sampled = sampleWritingIdeas(() => 0.37)
  expect(sampled).toHaveLength(3)
  expect(new Set(sampled.map(({ name }) => name)).size).toBe(3)
  expect(new Set(sampled.map(({ cover }) => cover)).size).toBe(3)
  expect(new Set(sampled.map(({ color }) => color)).size).toBe(3)
  for (const { cover, thumbnail } of sampled) {
    expect(
      photographicCovers.some(
        (item) => item.id === cover && item.thumbnail === thumbnail,
      ),
    ).toBe(true)
  }
})

it('keeps every featured Home cover available in the Write cover picker', () => {
  const pickerIds = new Set(photographicCovers.map(({ id }) => id))
  for (const cover of homeCoverIds)
    expect(pickerIds.has(cover), cover).toBe(true)
})

it('keeps a failed thought editable and retries a private save with the same insert id', async () => {
  const save = vi
    .fn()
    .mockRejectedValueOnce(new Error('Network'))
    .mockResolvedValueOnce(undefined)
  render(
    <MemoryRouter>
      <HomeSanctuary onSaveThought={save} />
    </MemoryRouter>,
  )
  const field = screen.getByRole('textbox', { name: 'Quick entry' })
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  fireEvent.change(field, { target: { value: 'A private thought.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  const retry = await screen.findByRole('button', { name: 'Retry' })
  expect(field).toHaveValue('A private thought.')
  expect(save).toHaveBeenCalledWith(
    expect.any(String),
    expect.objectContaining({
      body: 'A private thought.',
      mood: null,
      status: 'saved',
      title: '',
    }),
  )
  fireEvent.click(retry)
  expect(
    await screen.findByRole('link', { name: /Open entry/ }),
  ).toHaveAttribute('href', '/app/write/' + save.mock.calls[0][0])
  expect(save.mock.calls[0][0]).toBe(save.mock.calls[1][0])
  expect(field).toHaveValue('')
})

it('keeps an unsaved quick entry across navigation only within the same workspace', () => {
  const view = (key: string, home = true) => (
    <MemoryRouter>
      <QuickDraftProvider key={key}>
        {home ? (
          <HomeSanctuary workspaceKey={key} onSaveThought={vi.fn()} />
        ) : null}
      </QuickDraftProvider>
    </MemoryRouter>
  )
  const { rerender } = render(view('A'))
  const field = () => screen.getByRole('textbox', { name: 'Quick entry' })
  fireEvent.change(field(), { target: { value: 'Unfinished thought' } })
  rerender(view('A', false))
  rerender(view('A'))
  expect(field()).toHaveValue('Unfinished thought')
  rerender(view('B'))
  expect(field()).toHaveValue('')
})
it('shows an untitled page date only once', () => {
  const { container } = render(
    <MemoryRouter>
      <HomeSanctuary recentEntries={[memory('sample', '2026-12-28', '')]} />
    </MemoryRouter>,
  )
  expect(
    container.querySelector('.home-recent-card')?.textContent?.match(/2026/g),
  ).toHaveLength(1)
})
