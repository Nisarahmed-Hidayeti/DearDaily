import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { StoryCard } from './StoryCard'
import type { CommunityStory } from './communityApi'

vi.mock('./PublicAuthor', () => ({ PublicAuthor: () => <span>Writer</span> }))

const story: CommunityStory = {
  id: 'public-story',
  title: 'A quiet afternoon',
  body: 'A short published reflection, with real words from its author.',
  published_at: '2026-12-01T10:00:00Z',
  public_username: 'writer',
  public_category: 'Personal',
}

it('gives an editorial story without a cover suggested artwork', () => {
  const { container } = render(
    <MemoryRouter>
      <StoryCard story={story} editorial index={3} />
    </MemoryRouter>,
  )

  expect(container.querySelector('.editorial-story-card')).toHaveAttribute(
    'data-art',
    'cover',
  )
  expect(container.querySelector('.story-default-cover')).toHaveAttribute(
    'src',
    expect.stringContaining('/'),
  )
  expect(screen.getByText(/A short published reflection/)).toBeInTheDocument()
  expect(
    screen.getByRole('link', { name: 'Read A quiet afternoon' }),
  ).toHaveAttribute('href', '/explore/published/public-story')
  expect(
    screen.getByRole('link', { name: 'A quiet afternoon' }),
  ).toHaveAttribute('href', '/explore/published/public-story')
})

it('retains the cover link for a story with an explicit cover', () => {
  render(
    <MemoryRouter>
      <StoryCard
        story={{ ...story, cover_preset: 'dawn' }}
        editorial
        index={0}
      />
    </MemoryRouter>,
  )

  expect(
    screen.getByRole('link', { name: 'Read A quiet afternoon' }),
  ).toHaveAttribute('href', '/explore/published/public-story')
})
