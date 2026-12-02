vi.mock('./publicRhythm', async (original) => ({
  ...(await original<typeof import('./publicRhythm')>()),
  publicRhythmEnabled: false,
}))
vi.mock('./liveRhythm', () => ({ liveRhythmEnabled: false }))
import { documentFromText } from '../rich-editor/document'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import {
  validUsername,
  readingTime,
  saveProfile,
  removePublicProfile,
  discoveryCandidates,
  storyPage,
} from './communityApi'
import { StoryCard } from './StoryCard'
import { PublicProfileSurface } from './PublicProfile'
import ReportStory from './ReportStory'
import Moderation from './Moderation'
import ProfileSettings from './ProfileSettings'
import type { SupabaseClient } from '@supabase/supabase-js'
const auth = vi.hoisted(() => ({
  client: null as unknown,
  session: null as unknown,
}))
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => auth }))
// Preserve coverage of the legacy client contract independently of rollout flags.
vi.mock('../rich-editor/studioPolish', () => ({ studioPolishEnabled: false }))
vi.mock('./publicStreakConfig', () => ({ publicStreaksEnabled: false }))
const story = {
  id: 'synthetic',
  title: '<script>alert(1)</script>',
  body: 'Only deliberately public words',
  published_at: '2026-10-28T12:00:00Z',
  public_username: null,
  public_category: 'Growth',
  public_tags: ['chosen'],
}
const ownStoryPreferences = () => ({
  select: () => ({
    eq: () => ({
      single: async () => ({
        data: { stories_collapsed: false },
        error: null,
      }),
    }),
  }),
})
describe('public identity validation', () => {
  it.each(['abc', 'writer_123', 'a'.repeat(24)])('accepts %s', (v) =>
    expect(validUsername(v)).toBe(true),
  )
  it.each([
    'ab',
    'Admin',
    'admin',
    '../x',
    'hello world',
    'a'.repeat(25),
    '1abc',
    'support',
    '<img>',
  ])('rejects %s', (v) => expect(validUsername(v)).toBe(false))
  it('estimates reading time with a minimum of one minute', () => {
    expect(readingTime('')).toBe(1)
    expect(readingTime('word '.repeat(201))).toBe(2)
  })
  it('does not call the backend for malformed usernames', async () => {
    const from = vi.fn()
    await expect(
      saveProfile(
        { from } as unknown as SupabaseClient,
        {
          username: '../bad',
          display_name: 'Name',
          bio: '',
          avatar: 'leaf',
          visible: true,
          joined_month: null,
        },
        null,
      ),
    ).rejects.toThrow('3–24')
    expect(from).not.toHaveBeenCalled()
  })
})
describe('public surfaces', () => {
  it('opens published stories by default and omits the back-to-explore link', () => {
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
          stories={[story]}
          photos={null}
          page={0}
          more={false}
          onPageChange={vi.fn()}
        />
      </MemoryRouter>,
    )
    expect(
      document.querySelector('.profile-stories-disclosure'),
    ).toHaveAttribute('open')
    expect(
      screen.queryByRole('link', { name: 'Back to Explore' }),
    ).not.toBeInTheDocument()
  })
  it('keeps published stories collapsed when that profile preference is saved', () => {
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
            stories_collapsed: true,
          }}
          stories={[story]}
          photos={null}
          page={0}
          more={false}
          onPageChange={vi.fn()}
        />
      </MemoryRouter>,
    )
    expect(
      document.querySelector('.profile-stories-disclosure'),
    ).not.toHaveAttribute('open')
  })
  it('renders escaped story text, no owner identifier and no implied byline', () => {
    render(
      <MemoryRouter>
        <StoryCard story={story} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading').textContent).toBe(story.title)
    expect(document.querySelector('script')).toBeNull()
    expect(screen.queryByText('Anonymous writer')).toBeNull()
    expect(screen.queryByText('#chosen')).toBeNull()
    expect(screen.queryByText(story.body)).toBeNull()
    expect(screen.getByText('Growth')).toBeVisible()
    expect(document.querySelector('time')).toHaveAttribute(
      'dateTime',
      story.published_at,
    )
  })
  it('links an explicitly chosen pseudonym after confirming its public profile', async () => {
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({
        data: { username: 'writer_a', display_name: '', avatar: 'leaf' },
        error: null,
      }),
    }
    auth.client = { from: () => query }
    render(
      <MemoryRouter>
        <StoryCard story={{ ...story, public_username: 'writer_a' }} />
      </MemoryRouter>,
    )
    expect(
      await screen.findByRole('link', { name: '@writer_a' }),
    ).toHaveAttribute('href', '/u/writer_a')
  })
  it('requires sign-in for reporting and does not submit anonymous requests', async () => {
    auth.client = { rpc: vi.fn() }
    auth.session = null
    render(
      <MemoryRouter>
        <ReportStory id="synthetic" />
      </MemoryRouter>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Report story' }))
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeVisible()
    expect(
      (auth.client as { rpc: ReturnType<typeof vi.fn> }).rpc,
    ).not.toHaveBeenCalled()
  })
  it('reports only after form submission and shows backend confirmation', async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null })
    auth.client = { rpc }
    auth.session = { user: { id: 'fixture' } }
    render(
      <MemoryRouter>
        <ReportStory id="synthetic" />
      </MemoryRouter>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Report story' }))
    expect(rpc).not.toHaveBeenCalled()
    await userEvent.selectOptions(screen.getByLabelText('Reason'), 'spam')
    await userEvent.click(screen.getByRole('button', { name: 'Submit report' }))
    expect(rpc).toHaveBeenCalledWith('submit_story_report', {
      story: 'synthetic',
      reason: 'spam',
      explanation: '',
    })
    expect(await screen.findByText(/Report received/)).toBeVisible()
  })
  it('does not claim report success on backend rejection', async () => {
    auth.client = {
      rpc: vi.fn().mockResolvedValue({ error: { code: '54000' } }),
    }
    auth.session = { user: { id: 'fixture' } }
    render(
      <MemoryRouter>
        <ReportStory id="synthetic" />
      </MemoryRouter>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Report story' }))
    await userEvent.click(screen.getByRole('button', { name: 'Submit report' }))
    expect(await screen.findByText(/Daily limit reached/)).toBeVisible()
  })
  it('shows denied moderation access with no action controls', async () => {
    auth.client = {
      rpc: vi.fn().mockResolvedValue({ data: null, error: { code: '42501' } }),
    }
    render(<Moderation />)
    expect(await screen.findByText(/Access denied/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Review decision' })).toBeNull()
  })
  it('paginates on the backend and escapes wildcard searches', async () => {
    const chain = {
      select: vi.fn(),
      order: vi.fn(),
      ilike: vi.fn(),
      eq: vi.fn(),
      range: vi.fn().mockResolvedValue({
        data: Array.from({ length: 13 }, () => story),
        error: null,
      }),
    }
    for (const key of ['select', 'order', 'ilike', 'eq'] as const)
      chain[key].mockReturnValue(chain)
    const from = vi.fn().mockReturnValue(chain)
    const result = await storyPage({ from } as unknown as SupabaseClient, {
      search: '100%_test',
      category: 'Growth',
      oldest: true,
      page: 2,
    })
    expect(chain.range).toHaveBeenCalledWith(24, 36)
    expect(chain.ilike).toHaveBeenCalledWith('title', '%100\\%\\_test%')
    expect(chain.eq).toHaveBeenCalledWith('public_category', 'Growth')
    expect(result.stories).toHaveLength(12)
    expect(result.more).toBe(true)
  })
  it('uses a stable compound cursor for chronological story pages', async () => {
    const chain = {
      select: vi.fn(),
      order: vi.fn(),
      ilike: vi.fn(),
      eq: vi.fn(),
      or: vi.fn(),
      range: vi.fn().mockResolvedValue({ data: [], error: null }),
    }
    for (const key of ['select', 'order', 'ilike', 'eq', 'or'] as const)
      chain[key].mockReturnValue(chain)
    const from = vi.fn().mockReturnValue(chain)
    await storyPage({ from } as unknown as SupabaseClient, {
      oldest: true,
      after: {
        id: 'entry-2',
        published_at: '2026-11-30T09:00:00.000Z',
      },
    })
    expect(chain.or).toHaveBeenCalledWith(
      'published_at.gt.2026-11-30T09:00:00.000Z,and(published_at.eq.2026-11-30T09:00:00.000Z,id.gt.entry-2)',
    )
    expect(chain.range).toHaveBeenCalledWith(0, 12)
  })
  it('samples public metadata in fresh, non-overlapping chronological bands', async () => {
    const chain = {
      select: vi.fn(),
      order: vi.fn(),
      eq: vi.fn(),
      ilike: vi.fn(),
      range: vi.fn(async (start: number, end: number) => ({
        data: Array.from(
          { length: Math.max(0, end - start + 1) },
          (_, offset) => ({
            id: `story-${start + offset}`,
            title: `Story ${start + offset}`,
            published_at: '2026-12-01T12:00:00.000Z',
            public_username: 'writer',
            public_category: 'Personal',
            public_tags: ['art'],
          }),
        ),
        count: 200,
        error: null,
      })),
    }
    for (const key of ['select', 'order', 'eq', 'ilike'] as const)
      chain[key].mockReturnValue(chain)
    const from = vi.fn().mockReturnValue(chain)
    const result = await discoveryCandidates(
      { from } as unknown as SupabaseClient,
      { batch: 1 },
    )
    expect(chain.select).toHaveBeenCalledWith(
      'id,title,published_at,public_username,public_category,public_tags',
      { count: 'exact' },
    )
    expect(chain.range.mock.calls.map(([start, end]) => [start, end])).toEqual([
      [0, 0],
      [40, 66],
      [107, 133],
      [174, 199],
    ])
    expect(result.candidates).toHaveLength(80)
    expect(result.hasMore).toBe(false)
  })
})

describe('profile writes preserve hidden ownership', () => {
  const profile = {
    username: 'writer_a',
    display_name: 'Chosen name',
    bio: 'Chosen biography',
    avatar: 'leaf',
    visible: false,
    joined_month: null,
    stories_collapsed: false,
  }
  it('inserts with no row representation and confirms via the safe own-profile RPC', async () => {
    const insert = vi.fn().mockResolvedValue({ error: null })
    const rpc = vi.fn().mockResolvedValue({ data: profile, error: null })
    const client = {
      from: vi.fn().mockReturnValue({ insert, ...ownStoryPreferences() }),
      rpc,
    } as unknown as SupabaseClient
    expect(await saveProfile(client, profile, null)).toEqual(profile)
    expect(insert).toHaveBeenCalledWith(profile)
    await saveProfile(
      client,
      {
        ...profile,
        public_rhythm: { start: '2026-11-02', days: ['2026-11-03'] },
      },
      null,
    )
    expect(insert).toHaveBeenLastCalledWith(profile)
    expect(rpc).toHaveBeenCalledWith('my_public_profile')
  })
  it('updates minimally and checks the server-confirmed safe fields', async () => {
    const eq = vi.fn().mockResolvedValue({ error: null })
    const update = vi.fn().mockReturnValue({ eq })
    const client = {
      from: vi
        .fn()
        .mockReturnValue({ update, select: ownStoryPreferences().select }),
      rpc: vi.fn().mockResolvedValue({ data: profile, error: null }),
    } as unknown as SupabaseClient
    expect(await saveProfile(client, profile, 'previous_name')).toEqual(profile)
    expect(eq).toHaveBeenCalledWith('username', 'previous_name')
  })
  it('never claims success when the confirmation differs', async () => {
    const client = {
      from: vi.fn().mockReturnValue({
        insert: vi.fn().mockResolvedValue({ error: null }),
        ...ownStoryPreferences(),
      }),
      rpc: vi.fn().mockResolvedValue({
        data: { ...profile, bio: 'Old server version' },
        error: null,
      }),
    } as unknown as SupabaseClient
    await expect(saveProfile(client, profile, null)).rejects.toThrow(
      'reconcile',
    )
  })
  it('does not hide a write failure behind a later read', async () => {
    const rpc = vi.fn()
    const client = {
      from: vi.fn().mockReturnValue({
        insert: vi.fn().mockResolvedValue({ error: { code: '42501' } }),
      }),
      rpc,
    } as unknown as SupabaseClient
    await expect(saveProfile(client, profile, null)).rejects.toThrow(
      'not confirmed',
    )
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('public profile removal confirmation', () => {
  it('uses an exact username and confirms removal through the safe own-profile RPC', async () => {
    const eq = vi.fn().mockResolvedValue({ error: null })
    const del = vi.fn(() => ({ eq }))
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null })
    const client = {
      from: vi.fn(() => ({ delete: del, ...ownStoryPreferences() })),
      rpc,
    } as unknown as SupabaseClient
    await removePublicProfile(client, 'synthetic_writer')
    expect(eq).toHaveBeenCalledWith('username', 'synthetic_writer')
    expect(rpc).toHaveBeenCalledWith('my_public_profile')
  })
  it('does not claim removal if the server still returns an own profile', async () => {
    const client = {
      from: () => ({
        delete: () => ({ eq: async () => ({ error: null }) }),
        ...ownStoryPreferences(),
      }),
      rpc: async () => ({
        data: { username: 'synthetic_writer' },
        error: null,
      }),
    } as unknown as SupabaseClient
    await expect(
      removePublicProfile(client, 'synthetic_writer'),
    ).rejects.toThrow('not confirmed')
  })
})

it('removes an own public profile only after its confirmation dialog', async () => {
  auth.session = null
  const eq = vi.fn().mockResolvedValue({ error: null })
  const rpc = vi
    .fn()
    .mockResolvedValueOnce({
      data: {
        username: 'synthetic_writer',
        display_name: 'Synthetic',
        bio: '',
        avatar: 'leaf',
        visible: false,
        joined_month: null,
      },
      error: null,
    })
    .mockResolvedValue({ data: null, error: null })
  auth.client = {
    rpc,
    from: () => ({ delete: () => ({ eq }), ...ownStoryPreferences() }),
  }
  render(
    <MemoryRouter>
      <ProfileSettings />
    </MemoryRouter>,
  )
  await userEvent.click(
    await screen.findByRole('button', { name: 'Remove public profile' }),
  )
  expect(eq).not.toHaveBeenCalled()
  await userEvent.click(
    screen.getByRole('button', { name: 'Confirm profile removal' }),
  )
  expect(
    await screen.findByText(
      'Public profile removed. Your private account and journals remain unchanged.',
    ),
  ).toBeVisible()
  expect(eq).toHaveBeenCalledWith('username', 'synthetic_writer')
})

it('replaces a failed public cover with its page symbol instead of a broken placeholder', () => {
  render(
    <MemoryRouter>
      <StoryCard
        story={{
          ...story,
          writing_document: {
            ...documentFromText(story.body),
            page: { cover: 'forest-light', position: 50 },
          },
          page_icon: '🌿',
        }}
      />
    </MemoryRouter>,
  )
  const image = screen.getByRole('img')
  fireEvent.error(image)
  expect(screen.queryByRole('img')).toBeNull()
  expect(
    document.querySelector('.story-art .story-icon-fallback'),
  ).toHaveTextContent('🌿')
  expect(screen.queryByText('Selected page cover')).toBeNull()
})

it('offers Listen only for validated public snapshot music', () => {
  const view = render(
    <MemoryRouter>
      <StoryCard
        story={{
          ...story,
          music: { provider: 'youtube', kind: 'video', id: 'M7lc1UVf-VE' },
        }}
      />
    </MemoryRouter>,
  )
  expect(
    screen.getByRole('link', { name: `Listen with ${story.title}` }),
  ).toHaveAttribute('href', '/explore/published/synthetic')
  view.rerender(
    <MemoryRouter>
      <StoryCard story={story} />
    </MemoryRouter>,
  )
  expect(screen.queryByRole('link', { name: /Listen with/ })).toBeNull()
})
