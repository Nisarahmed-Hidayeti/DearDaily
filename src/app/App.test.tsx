import { describe, it, expect } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AppRoutes } from '../App'
import Dashboard from '../features/dashboard/Dashboard'
function page(route = '/') {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <AppRoutes />
    </MemoryRouter>,
  )
}
function primaryLink(label: string) {
  return within(
    screen.getByRole('navigation', { name: 'Primary navigation' }),
  ).getByRole('link', { name: label })
}
describe('DearDaily prototype', () => {
  it('offers the daily prompt as the empty Home memory card', () => {
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    )
    const prompt = screen.getByRole('link', {
      name: /Write this reflection:/,
    })
    expect(prompt.getAttribute('href')).toContain('/app/write?prompt=')
    expect(
      screen.queryByText('Your first page is waiting.'),
    ).not.toBeInTheDocument()
  })
  it('opens journal Home at the root and navigates to the editor', async () => {
    page()
    expect(
      screen.getByRole('link', { name: /Write this reflection:/ }),
    ).toBeInTheDocument()
    await userEvent.click(primaryLink('Write'))
    expect(
      await screen.findByLabelText('Entry title', {}, { timeout: 5000 }),
    ).toBeInTheDocument()
  })
  it('opens the Home prompt in Write with the same prompt text', async () => {
    page('/app')
    const promptLink = screen.getByRole('link', {
      name: /Write this reflection:/,
    })
    const promptUrl = new URL(
      promptLink.getAttribute('href')!,
      'https://deardaily.test',
    )
    const prompt = promptUrl.searchParams.get('prompt')
    expect(prompt).toBeTruthy()

    await userEvent.click(promptLink)
    expect(await screen.findByRole('dialog', { name: 'A moment to reflect' })).toHaveTextContent(
      prompt!,
    )
    expect(await screen.findByLabelText('Journal body')).toHaveValue('')
  })
  it('renders a real-data guest home without fictional memories or statistics', async () => {
    page('/app')
    await waitFor(() =>
      expect(primaryLink('Home')).toHaveAttribute('aria-current', 'page'),
    )
    expect(
      screen.queryByText(/Fictional sample content/),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /Write this reflection:/ }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Sample entries')).not.toBeInTheDocument()
    expect(
      screen.queryByText(/Your pages|entries written/i),
    ).not.toBeInTheDocument()
    await userEvent.click(primaryLink('Explore'))
    expect(
      await screen.findByRole(
        'heading',
        { name: /Different lives/ },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument()
  })
  it('reflects a locally saved guest entry on Home immediately', async () => {
    page('/app/write')
    await userEvent.type(
      await screen.findByLabelText('Entry title'),
      'A real guest memory',
    )
    await userEvent.type(
      await screen.findByLabelText('Journal body'),
      'Saved in this browser only',
    )
    await userEvent.click(primaryLink('Home'))
    expect(
      await screen.findByRole(
        'link',
        { name: /A real guest memory/ },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText('Sample entries')).not.toBeInTheDocument()
  })
  it('accepts writing without a word counter or extra guest header', async () => {
    page('/app/write')
    expect(screen.queryByText('Private on this device')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Entry visibility')).not.toBeInTheDocument()
    await userEvent.type(
      await screen.findByLabelText('Entry title'),
      'My quiet day',
    )
    await userEvent.type(
      await screen.findByLabelText('Journal body'),
      'Two little words',
    )
    expect(screen.queryByText(/\b3 words\b/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Preview' })).toBeNull()
    expect(await screen.findByLabelText('Entry title')).toHaveValue(
      'My quiet day',
    )
    expect(await screen.findByLabelText('Journal body')).toHaveValue(
      'Two little words',
    )
  })
  it('updates mood and tags and supports removing a tag', async () => {
    page('/app/write')
    await screen.findByLabelText('Entry title')
    await userEvent.click(
      screen.getByRole('button', { name: 'Details & share' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Add mood' }))
    await userEvent.click(screen.getByRole('button', { name: /Happy/ }))
    expect(screen.getByRole('button', { name: /Happy/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await userEvent.type(screen.getByLabelText('Tags'), 'gratitude{enter}')
    expect(screen.getByText('#gratitude')).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: 'Remove gratitude tag' }),
    )
    expect(screen.queryByText('#gratitude')).not.toBeInTheDocument()
  })
  it('saves privately on the device and does not publish an empty entry', async () => {
    page('/app/write')
    await screen.findByLabelText('Entry title')
    await userEvent.click(
      screen.getByRole('button', { name: 'Details & share' }),
    )
    expect(screen.getByText(/Sign in to sync this page/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Publish/ })).toBeDisabled()
    expect(
      within(document.querySelector('.writer-topbar')!).queryByRole('button', {
        name: 'Save now',
      }),
    ).toBeNull()
  })
  it('shows filters and opens sample stories', async () => {
    page('/explore')
    expect(await screen.findAllByText('Sample story')).toHaveLength(3)
    await userEvent.click(screen.getByRole('button', { name: 'Reflections' }))
    expect(screen.getAllByText('Sample story')).toHaveLength(1)
    await userEvent.click(
      screen.getByRole('link', { name: /What the night sky taught me/ }),
    )
    // The first paragraph is also visible in the card before navigation.
    expect(
      await screen.findByText(/I stood still and let the evening be bigger/),
    ).toBeInTheDocument()
  })
  it('keeps private writing when the editor unmounts', async () => {
    page('/app/write')
    await userEvent.type(
      await screen.findByLabelText('Journal body'),
      'A private thought to keep',
    )
    await userEvent.click(primaryLink('My Journal'))
    const savedPage = await screen.findByRole('link', {
      name: /A private thought to keep/,
    })
    expect(savedPage).toBeInTheDocument()
    await userEvent.click(savedPage)
    expect(await screen.findByLabelText('Journal body')).toHaveValue(
      'A private thought to keep',
    )
  })
  it('has a 404 and honest unconfigured authentication page', async () => {
    const view = page('/missing')
    expect(
      screen.getByText('A little off the beaten path.'),
    ).toBeInTheDocument()
    view.unmount()
    page('/auth/sign-in')
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Account services are not configured yet',
    )
  })
})

it('provides a journal library destination without overview widgets', () => {
  page('/app/journal')
  expect(
    screen.getByRole('heading', { name: 'My Journal' }),
  ).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Journal entries' })).toHaveClass(
    'sr-only',
  )
  expect(screen.queryByText('Your pages')).toBeNull()
  expect(screen.getByRole('link', { name: 'New entry' })).toBeInTheDocument()
  expect(screen.queryByText('24')).toBeNull()
  expect(
    document.querySelector('.journal-library .dashboard-banner'),
  ).toBeNull()
})
