import { describe, expect, it } from 'vitest'
import {
  filterPublicStories,
  isValidDateRange,
  emptyExploreFilters,
} from './filters'
import type { CommunityStory } from '../community/communityApi'

const story = (
  id: string,
  published_at: string,
  extras: Partial<CommunityStory> = {},
): CommunityStory => ({
  id,
  title: id,
  body: 'Story',
  published_at,
  public_username: null,
  public_category: 'Personal',
  public_tags: [],
  ...extras,
})

describe('Explore filters', () => {
  it('uses publication time and inclusive custom local date boundaries', () => {
    const localStamp = (
      day: number,
      hour: number,
      minute = 0,
      second = 0,
      ms = 0,
    ) => new Date(2026, 3, day, hour, minute, second, ms).toISOString()
    const stories = [
      story('before', localStamp(2, 23, 59, 59, 999)),
      story('start', localStamp(3, 0)),
      story('end', localStamp(4, 23, 59, 59, 999)),
      story('after', localStamp(5, 0)),
    ]
    expect(
      filterPublicStories(
        stories,
        {
          ...emptyExploreFilters,
          date: 'custom',
          from: '2026-04-03',
          through: '2026-04-04',
        },
        [],
        new Date('2026-04-10T12:00:00Z'),
      ).map(({ id }) => id),
    ).toEqual(['start', 'end'])
  })

  it('excludes seen stories without confusing other stories with impressions', () => {
    const stories = [
      story('seen', '2026-04-04T12:00:00Z'),
      story('unseen', '2026-04-04T12:00:00Z'),
    ]
    expect(
      filterPublicStories(stories, { ...emptyExploreFilters, unseen: true }, [
        'seen',
      ]).map(({ id }) => id),
    ).toEqual(['unseen'])
  })

  it('uses only public voice and photo metadata and ORs selected story types', () => {
    const stories = [
      story('voice', '2026-04-04T12:00:00Z', {
        voice_notes: [
          { id: 'v', start: 0, end: 1, share: true, title: 'Voice' },
        ],
      }),
      story('private-voice', '2026-04-04T12:00:00Z', {
        voice_notes: [
          { id: 'p', start: 0, end: 1, share: false, title: 'Voice' },
        ],
      }),
      story('photo', '2026-04-04T12:00:00Z', {
        writing_document: { page: { media: ['public-id'] } } as never,
      }),
      story('text', '2026-04-04T12:00:00Z'),
    ]
    expect(
      filterPublicStories(
        stories,
        { ...emptyExploreFilters, types: ['voice', 'photo'] },
        [],
      ).map(({ id }) => id),
    ).toEqual(['voice', 'photo'])
    expect(
      filterPublicStories(
        stories,
        { ...emptyExploreFilters, types: ['text'] },
        [],
      ).map(({ id }) => id),
    ).toEqual(['private-voice', 'text'])
  })

  it('requires explicitly public mood metadata and validates custom ranges', () => {
    const rows = [story('no-mood', '2026-04-04T12:00:00Z')]
    expect(
      filterPublicStories(
        rows,
        { ...emptyExploreFilters, moods: ['Calm'] },
        [],
      ),
    ).toEqual([])
    const shared = story('shared-mood', '2026-04-04T12:00:00Z', {
      public_mood: 'Calm',
    })
    expect(
      filterPublicStories(
        [shared, ...rows],
        { ...emptyExploreFilters, moods: ['Calm'] },
        [],
      ).map(({ id }) => id),
    ).toEqual(['shared-mood'])
    expect(isValidDateRange('2026-04-03', '2026-04-04')).toBe(true)
    expect(isValidDateRange('2026-04-05', '2026-04-04')).toBe(false)
    expect(isValidDateRange('2026-02-29', '2026-03-01')).toBe(false)
    expect(isValidDateRange('2024-02-29', '2024-03-01')).toBe(true)
    expect(isValidDateRange('2026-13-01', '2026-13-02')).toBe(false)
    expect(isValidDateRange('', '2026-04-04')).toBe(false)
    expect(isValidDateRange('0001-01-01', '0001-01-02')).toBe(true)
    expect(
      filterPublicStories(
        rows,
        {
          ...emptyExploreFilters,
          date: 'custom',
          from: '2026-02-29',
          through: '2026-03-01',
        },
        [],
      ),
    ).toEqual([])
  })

  it('combines filter sections with AND, selections within a section with OR, and excludes future publications', () => {
    const stories = [
      story('match-happy-voice', '2026-04-07T11:59:00Z', {
        public_mood: 'Happy',
        voice_notes: [
          { id: 'voice', start: 0, end: 1, share: true, title: 'Public' },
        ],
      }),
      story('match-calm-photo', '2026-04-07T11:59:00Z', {
        public_mood: 'Calm',
        writing_document: { page: { media: ['photo'] } } as never,
      }),
      story('wrong-mood', '2026-04-07T11:59:00Z', {
        public_mood: 'Tired',
        voice_notes: [
          { id: 'voice', start: 0, end: 1, share: true, title: 'Public' },
        ],
      }),
      story('wrong-type', '2026-04-07T11:59:00Z', {
        public_mood: 'Calm',
      }),
      story('future', '2026-04-08T12:01:00Z', {
        public_mood: 'Calm',
        writing_document: { page: { media: ['photo'] } } as never,
      }),
    ]
    const matches = filterPublicStories(
      stories,
      {
        ...emptyExploreFilters,
        unseen: true,
        moods: ['Calm', 'Happy'],
        date: '7d',
        types: ['voice', 'photo'],
      },
      ['wrong-type'],
      new Date('2026-04-08T12:00:00Z'),
    )
    expect(matches.map(({ id }) => id)).toEqual([
      'match-happy-voice',
      'match-calm-photo',
    ])
    expect(
      filterPublicStories(
        [story('future-this-year', '2026-12-31T23:59:59Z')],
        { ...emptyExploreFilters, date: 'year' },
        [],
        new Date('2026-06-01T12:00:00Z'),
      ),
    ).toEqual([])
  })

  it('deduplicates public story identifiers before matching', () => {
    const duplicate = story('same', '2026-04-07T11:59:00Z')
    expect(
      filterPublicStories(
        [duplicate, { ...duplicate }],
        emptyExploreFilters,
        [],
      ).map(({ id }) => id),
    ).toEqual(['same'])
  })
})
