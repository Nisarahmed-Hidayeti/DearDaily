import { describe, expect, it, vi } from 'vitest'
import {
  restoreAllStoryBylines,
  restoreStoryByline,
  searchPublicProfiles,
} from './communityApi'

describe('public profile search', () => {
  it('only queries public profile fields and filters explicitly visible writers', async () => {
    const query = {
      select: vi.fn(),
      eq: vi.fn(),
      or: vi.fn(),
      order: vi.fn(),
      limit: vi.fn(),
    }
    query.select.mockReturnValue(query)
    query.eq.mockReturnValue(query)
    query.or.mockReturnValue(query)
    query.order.mockReturnValue(query)
    query.limit.mockResolvedValue({
      data: [
        {
          username: 'alice_writer',
          display_name: 'Alice Writer',
          bio: 'Short public bio',
          avatar: 'book',
          visible: true,
          joined_month: null,
        },
        {
          username: 'hidden_writer',
          display_name: 'Hidden Writer',
          bio: '',
          avatar: 'leaf',
          visible: false,
          joined_month: null,
        },
      ],
      error: null,
    })
    const client = { from: vi.fn(() => query) }

    const results = await searchPublicProfiles(client as never, ' Alice, % ')

    expect(client.from).toHaveBeenCalledWith('public_profiles')
    expect(query.select).toHaveBeenCalledWith(
      'username,display_name,bio,avatar,visible,joined_month',
    )
    expect(query.eq).toHaveBeenCalledWith('visible', true)
    expect(query.or).toHaveBeenCalledWith(
      'username.ilike.%Alice%,display_name.ilike.%Alice%',
    )
    expect(query.limit).toHaveBeenCalledWith(12)
    expect(results.map((profile) => profile.username)).toEqual(['alice_writer'])
  })

  it('does not make a request for an empty or punctuation-only search', async () => {
    const client = { from: vi.fn() }
    expect(await searchPublicProfiles(client as never, '   %,!$ ')).toEqual([])
    expect(client.from).not.toHaveBeenCalled()
  })
})

describe('owner-confirmed byline recovery', () => {
  it('uses the owner-scoped server action and returns its verified handle', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 'alice_writer', error: null })
    const client = { rpc }

    await expect(restoreStoryByline(client as never, 'story-id')).resolves.toBe(
      'alice_writer',
    )
    expect(rpc).toHaveBeenCalledWith('restore_my_public_story_byline', {
      story: 'story-id',
    })
  })

  it('does not report a byline restored when the server cannot confirm it', async () => {
    const client = {
      rpc: vi
        .fn()
        .mockResolvedValue({ data: null, error: new Error('denied') }),
    }
    await expect(
      restoreStoryByline(client as never, 'story-id'),
    ).rejects.toThrow('Byline restoration was not confirmed')
  })

  it('requests owner-scoped restoration for all legacy anonymous public copies', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { username: 'alice_writer', restored: 4 },
      error: null,
    })
    const client = { rpc }

    await expect(restoreAllStoryBylines(client as never)).resolves.toEqual({
      username: 'alice_writer',
      restored: 4,
    })
    expect(rpc).toHaveBeenCalledWith('restore_my_anonymous_story_bylines')
  })

  it('does not report bulk restoration without a complete server result', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { username: 'alice_writer', restored: null },
      error: null,
    })
    await expect(
      restoreAllStoryBylines({ rpc } as never),
    ).rejects.toThrow('Byline restoration was not confirmed')
  })
})
