import { describe, expect, it, vi } from 'vitest'
import { searchPublicProfiles } from './communityApi'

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
