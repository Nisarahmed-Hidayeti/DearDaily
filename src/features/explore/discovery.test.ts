import { beforeEach, describe, expect, it } from 'vitest'
import {
  discoverySnapshotKey,
  rankDiscoveryStories,
  rankDiscoveryBatch,
  rankMoreByAuthor,
  rankSearchStories,
  readDiscoverySnapshot,
  readViewedStoryIds,
  rememberViewedStory,
  writeDiscoverySnapshot,
} from './discovery'
import type {
  CommunityStory,
  StoryDiscoveryCandidate,
} from '../community/communityApi'

function candidate(
  id: string,
  author: string | null,
  category = 'Personal',
  publishedAt = '2026-12-01T12:00:00.000Z',
  tags: string[] = [],
): StoryDiscoveryCandidate {
  return {
    id,
    title: id,
    published_at: publishedAt,
    public_username: author,
    public_category: category,
    public_tags: tags,
  }
}

function story(
  id: string,
  category: string,
  tags: string[],
  publishedAt: string,
): CommunityStory {
  return {
    id,
    title: id,
    body: '',
    published_at: publishedAt,
    public_username: 'writer',
    public_category: category,
    public_tags: tags,
  }
}

describe('Explore discovery ranking', () => {
  it('puts unseen stories from other writers before seen and own stories', () => {
    const rows = [
      candidate('mine', 'writer', 'Work'),
      candidate('seen', 'other', 'Personal'),
      candidate('new', 'new_writer', 'Growth'),
    ]
    const ordered = rankDiscoveryStories(rows, {
      seed: 'stable',
      viewedIds: ['seen'],
      ownIds: ['mine'],
    })
    expect(ordered.map((row) => row.id)).toEqual(['new', 'seen', 'mine'])
  })

  it('keeps seen and own groups separate for cross-batch ordering', () => {
    const groups = rankDiscoveryBatch(
      [
        candidate('mine', 'writer', 'Work'),
        candidate('seen', 'other', 'Personal'),
        candidate('new', 'new_writer', 'Growth'),
      ],
      { seed: 'batch', viewedIds: ['seen'], ownIds: ['mine'] },
    )
    expect(groups.unseen.map(({ id }) => id)).toEqual(['new'])
    expect(groups.seen.map(({ id }) => id)).toEqual(['seen'])
    expect(groups.own.map(({ id }) => id)).toEqual(['mine'])
  })

  it('keeps the ordering stable for one seed and changes it for a fresh seed', () => {
    const rows = Array.from({ length: 12 }, (_, index) =>
      candidate(`story-${index}`, `writer-${index % 4}`, `Topic ${index % 3}`),
    )
    const first = rankDiscoveryStories(rows, { seed: 'visit-a' })
    expect(rankDiscoveryStories(rows, { seed: 'visit-a' })).toEqual(first)
    expect(rankDiscoveryStories(rows, { seed: 'visit-b' })).not.toEqual(first)
  })

  it('spreads stories from the same author and treats an all-seen feed safely', () => {
    const rows = [
      candidate('a1', 'author-a'),
      candidate('a2', 'author-a'),
      candidate('b1', 'author-b'),
      candidate('c1', 'author-c'),
    ]
    const ranked = rankDiscoveryStories(rows, {
      seed: 'mix',
      viewedIds: rows.map(({ id }) => id),
    })
    expect(ranked).toHaveLength(4)
    expect(ranked[0].public_username).not.toBe(ranked[1].public_username)
  })

  it('ranks exact and prefix title matches before loose substring matches', () => {
    const rows = [
      candidate('loose', 'a', 'Personal', '2026-12-02T12:00:00Z'),
      candidate('prefix', 'b', 'Personal', '2026-11-01T12:00:00Z'),
      candidate('exact', 'c', 'Personal', '2026-10-01T12:00:00Z'),
    ]
    rows[0].title = 'A note about moonlight'
    rows[1].title = 'Moonlight walks'
    rows[2].title = 'Moonlight'
    expect(rankSearchStories(rows, 'moonlight').map(({ id }) => id)).toEqual([
      'exact',
      'prefix',
      'loose',
    ])
  })
})

describe('More from this author ranking', () => {
  it('excludes the open story, favors shared topics, and uses date as a tie breaker', () => {
    const current = story(
      'current',
      'Growth',
      ['art', 'practice'],
      '2026-12-02',
    )
    const rows = [
      current,
      story('old-match', 'Growth', ['art'], '2026-01-01'),
      story('new-match', 'Personal', ['practice'], '2026-11-01'),
      story('new-other', 'Personal', ['travel'], '2026-12-01'),
    ]
    expect(rankMoreByAuthor(rows, current, 3).map(({ id }) => id)).toEqual([
      'old-match',
      'new-match',
      'new-other',
    ])
  })

  it('uses unseen stories to break relevance ties, while keeping related stories ahead', () => {
    const current = story('current', 'Growth', ['reflection'], '2026-12-02')
    const rows = [
      current,
      story('seen-related', 'Growth', ['reflection'], '2026-12-01'),
      story('unseen-related', 'Growth', ['reflection'], '2026-11-01'),
      story('unseen-other', 'Travel', ['journey'], '2026-12-03'),
    ]

    expect(
      rankMoreByAuthor(rows, current, 3, ['current', 'seen-related']).map(
        ({ id }) => id,
      ),
    ).toEqual(['unseen-related', 'seen-related', 'unseen-other'])
  })

  it('uses shared title words to recommend related writing without tags', () => {
    const current = story('current', 'Personal', [], '2026-12-02')
    current.title = 'Finding calm in a quiet morning'
    const related = story('related', 'Work', [], '2026-11-01')
    related.title = 'A quiet morning walk'
    const unrelated = story('unrelated', 'Work', [], '2026-12-01')
    unrelated.title = 'Learning to cook pasta'

    expect(rankMoreByAuthor([unrelated, related], current, 2)).toEqual([
      related,
      unrelated,
    ])
  })
})

describe('local discovery memory', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('keeps guest and signed-in viewed IDs separate and bounded', () => {
    rememberViewedStory('guest-story')
    rememberViewedStory('account-story', 'user-1')
    expect(readViewedStoryIds()).toEqual(['guest-story'])
    expect(readViewedStoryIds('user-1')).toEqual(['account-story'])
    for (let index = 0; index < 505; index += 1)
      rememberViewedStory(`story-${index}`)
    expect(readViewedStoryIds()).toHaveLength(500)
  })

  it('stores only stable public story IDs for a short discovery session', () => {
    const key = discoverySnapshotKey(null, '', 'my private search phrase')
    expect(key).not.toContain('my private search phrase')
    writeDiscoverySnapshot(key, ['story-a', 'story-b', 'story-a'], true, 2)
    expect(readDiscoverySnapshot(key)?.ids).toEqual(['story-a', 'story-b'])
    expect(readDiscoverySnapshot(key)?.nextBatch).toBe(2)
    expect(
      readDiscoverySnapshot(key, Date.now() + 4 * 60 * 60 * 1000 + 1),
    ).toBe(null)
  })
})
