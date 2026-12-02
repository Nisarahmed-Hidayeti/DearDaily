import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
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
  it('offers a useful empty journal state', () => {
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    )
    expect(screen.getByText('Your first page is waiting.')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Write your first entry' }),
    ).toHaveAttribute('href', '/app/write')
  })
  it('opens journal Home at the root and navigates to the editor', async () => {
    page()
    expect(
      screen.getByRole('heading', { name: /Good (morning|afternoon|evening)/ }),
    ).toBeInTheDocument()
    await userEvent.click(primaryLink('Write'))
    expect(screen.getByLabelText('Entry title')).toBeInTheDocument()
  })
  it('renders a real-data guest home without fictional memories or statistics', async () => {
    page('/app')
    expect(primaryLink('Home')).toHaveAttribute('aria-current', 'page')
    expect(
      screen.queryByText(/Fictional sample content/),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('heading', {
        name: /Good (morning|afternoon|evening)\./,
      }),
    ).toBeInTheDocument()
    expect(screen.queryByText('24')).not.toBeInTheDocument()
    expect(screen.queryByText('Sample entries')).not.toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Write your first entry' }),
    ).toBeInTheDocument()
    await userEvent.click(primaryLink('Explore'))
    expect(
      screen.getByRole('heading', { name: /Different lives/ }),
    ).toBeInTheDocument()
  })
  it('reflects a locally saved guest entry on Home immediately', async () => {
    page('/app/write')
    await userEvent.type(
      screen.getByLabelText('Entry title'),
      'A real guest memory',
    )
    await userEvent.type(
      screen.getByLabelText('Journal body'),
      'Saved in this browser only',
    )
    await screen.findByText('Saved', {}, { timeout: 2000 })
    await userEvent.click(primaryLink('Home'))
    expect(
      await screen.findByRole('link', { name: /A real guest memory/ }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Sample entries')).not.toBeInTheDocument()
  })
  it('accepts writing, counts words and clearly identifies device privacy', async () => {
    page('/app/write')
    expect(screen.getByText('Private on this device')).toBeInTheDocument()
    expect(screen.queryByLabelText('Entry visibility')).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Entry title'), 'My quiet day')
    await userEvent.type(
      screen.getByLabelText('Journal body'),
      'Two little words',
    )
    expect(screen.getByText('3 words')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Preview' })).toBeNull()
    expect(screen.getByLabelText('Entry title')).toHaveValue('My quiet day')
    expect(screen.getByLabelText('Journal body')).toHaveValue(
      'Two little words',
    )
  })
  it('updates mood and tags and supports removing a tag', async () => {
    page('/app/write')
    await userEvent.click(screen.getByRole('button', { name: /exit focus/i }))
    await userEvent.click(
      screen.getByRole('button', { name: 'Share & details' }),
    )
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
    await userEvent.click(screen.getByRole('button', { name: /exit focus/i }))
    await userEvent.click(
      screen.getByRole('button', { name: 'Share & details' }),
    )
    expect(screen.getByText(/Sign in to sync this page/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Publish/ })).toBeDisabled()
    expect(
      within(document.querySelector('.writer-topbar')!).getByRole('button', {
        name: 'Save now',
      }),
    ).toBeDisabled()
  })
  it('shows filters and opens sample stories', async () => {
    page('/explore')
    expect(screen.getAllByText('Sample story')).toHaveLength(3)
    await userEvent.click(screen.getByRole('button', { name: 'Reflections' }))
    expect(screen.getAllByText('Sample story')).toHaveLength(1)
    await userEvent.click(
      screen.getByRole('link', { name: /What the night sky taught me/ }),
    )
    expect(
      screen.getByText(/Beyond the last streetlight, the sky opened up/),
    ).toBeInTheDocument()
  })
  it('keeps private writing when the editor unmounts', async () => {
    page('/app/write')
    await userEvent.type(
      screen.getByLabelText('Journal body'),
      'A private thought to keep',
    )
    await userEvent.click(primaryLink('My Journal'))
    const savedPage = await screen.findByRole('link', {
      name: /A private thought to keep/,
    })
    expect(savedPage).toBeInTheDocument()
    await userEvent.click(savedPage)
    expect(screen.getByLabelText('Journal body')).toHaveValue(
      'A private thought to keep',
    )
  })
  it('has a 404 and honest unconfigured authentication page', async () => {
    const view = page('/missing')
    expect(
      screen.getByText('A little off the beaten path.'),
    ).toBeInTheDocument()
    view.unmount()
    page()
    await userEvent.click(
      within(screen.getByRole('main')).getByRole('link', { name: 'Sign in' }),
    )
    expect(screen.getByRole('status')).toHaveTextContent(
      'Account services are not configured yet',
    )
  })
})

it('provides a journal library destination without overview widgets', () => {
  page('/app/journal')
  expect(
    screen.getByRole('heading', { name: 'My Journal' }),
  ).toBeInTheDocument()
  expect(screen.queryByText('24')).toBeNull()
  expect(
    document.querySelector('.journal-library .dashboard-banner'),
  ).toBeNull()
})
