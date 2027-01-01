import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { CommunityStory } from './communityApi'

vi.mock('../rich-editor/studioPolish', () => ({
  studioPolishEnabled: true,
}))
vi.mock('./publicRhythm', () => ({
  publicRhythmEnabled: false,
  rhythmActivity: () => null,
}))
vi.mock('./liveRhythm', () => ({ liveRhythmEnabled: false }))
vi.mock('../profile-images/ProfileImage', () => ({
  ProfileImage: () => null,
  usePublicImages: () => null,
}))

import { PublicProfileSurface } from './PublicProfile'

const story: CommunityStory = {
  id: 'story-1',
  title: 'A public story',
  body: 'A few words',
  published_at: '2026-12-12T12:00:00.000Z',
  public_username: 'writer_a',
  public_category: 'Personal',
  public_tags: [],
}

describe('public profile layout', () => {
  it('keeps the personal website beside the author and lets stories fill the row', () => {
    render(
      <MemoryRouter>
        <PublicProfileSurface
          profile={{
            username: 'writer_a',
            display_name: 'Writer',
            bio: 'A short public bio',
            avatar: 'leaf',
            visible: true,
            joined_month: null,
            public_panel: {
              show_count: false,
              show_words: true,
              show_streak: true,
              interests: ['Books'],
              link: 'https://example.com',
            },
          }}
          stories={[story]}
          photos={null}
          page={0}
          more={false}
          onPageChange={vi.fn()}
        />
      </MemoryRouter>,
    )

    const website = screen.getByRole('link', { name: 'Personal website ↗' })
    expect(website).toHaveAttribute('href', 'https://example.com')
    expect(website).toHaveAttribute('target', '_blank')
    expect(website.closest('.profile-masthead')).not.toBeNull()
    expect(
      document.querySelector(
        '.profile-writing-layout > .profile-stories-disclosure',
      ),
    ).toBeInTheDocument()
    expect(
      document.querySelector('.profile-writing-layout > .profile-details'),
    ).toBeNull()
  })
  it('opens public tiles without owner controls and keeps the reader list available', () => {
    render(
      <MemoryRouter>
        <PublicProfileSurface
          profile={{
            username: 'writer_a',
            display_name: 'Writer',
            bio: '',
            avatar: 'leaf',
            visible: true,
            joined_month: null,
          }}
          stories={[{ ...story, pinned_at: story.published_at }]}
          photos={null}
          page={0}
          more={false}
          onPageChange={vi.fn()}
        />
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: story.title })).toHaveAttribute(
      'href',
      '/explore/published/story-1',
    )
    expect(screen.getByRole('img', { name: 'Pinned story' })).toBeVisible()
    expect(screen.queryByRole('button', { name: /Unpin/ })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Edit profile' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'List view' }))
    expect(screen.getByText('Personal')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Grid view' }))
    expect(screen.queryByText('Personal')).toBeNull()
  })
})
