import { additionalCovers } from './additionalCovers'
export const photographicCovers = [
  {
    id: 'met-oxbow',
    name: 'View from Mount Holyoke, Northampton, Massachusetts, after a Thunderstorm—The Oxbow',
    collection: 'Museum art',
    src: '/covers/met-oxbow.jpg',
    thumbnail: '/covers/met-oxbow-thumb.jpg',
    credit: 'Thomas Cole',
    source: 'https://www.metmuseum.org/art/collection/search/10497',
  },
  {
    id: 'met-lake-george',
    name: 'Lake George',
    collection: 'Museum art',
    src: '/covers/met-lake-george.jpg',
    thumbnail: '/covers/met-lake-george-thumb.jpg',
    credit: 'John Frederick Kensett',
    source: 'https://www.metmuseum.org/art/collection/search/11311',
  },
  {
    id: 'met-landers-peak',
    name: "The Rocky Mountains, Lander's Peak",
    collection: 'Museum art',
    src: '/covers/met-landers-peak.jpg',
    thumbnail: '/covers/met-landers-peak-thumb.jpg',
    credit: 'Albert Bierstadt',
    source: 'https://www.metmuseum.org/art/collection/search/10154',
  },
  {
    id: 'met-heart-andes',
    name: 'Heart of the Andes',
    collection: 'Museum art',
    src: '/covers/met-heart-andes.jpg',
    thumbnail: '/covers/met-heart-andes-thumb.jpg',
    credit: 'Frederic Edwin Church',
    source: 'https://www.metmuseum.org/art/collection/search/10481',
  },
  {
    id: 'met-lake-george-new-york',
    name: 'Lake George, New York',
    collection: 'Museum art',
    src: '/covers/met-lake-george-new-york.jpg',
    thumbnail: '/covers/met-lake-george-new-york-thumb.jpg',
    credit: 'John Frederick Kensett',
    source: 'https://www.metmuseum.org/art/collection/search/11315',
  },
  {
    id: 'met-beeches',
    name: 'Study of Beeches',
    collection: 'Museum art',
    src: '/covers/met-beeches.jpg',
    thumbnail: '/covers/met-beeches-thumb.jpg',
    credit: 'John Frederick Kensett',
    source: 'https://www.metmuseum.org/art/collection/search/11322',
  },
  {
    id: 'forest-light',
    name: 'Light through the trees',
    collection: 'Nature & seasons',
    src: '/covers/forest-light.jpg',
    thumbnail: '/covers/forest-light-thumb.jpg',
    credit: 'ClickerHappy',
    source: 'https://www.pexels.com/photo/forest-240040/',
  },
  {
    id: 'pacific-dusk',
    name: 'Pacific, after the rain',
    collection: 'Nature & seasons',
    src: '/covers/pacific-dusk.jpg',
    thumbnail: '/covers/pacific-dusk-thumb.jpg',
    credit: 'Julian Bracero',
    source: 'https://www.pexels.com/photo/photo-of-ocean-waves-12491774/',
  },
  {
    id: 'cafe-memory',
    name: 'Write it down',
    collection: 'Daily life & nightfall',
    src: '/covers/cafe-memory.jpg',
    thumbnail: '/covers/cafe-memory-thumb.jpg',
    credit: 'Unsplash',
    source: 'https://unsplash.com/photos/photo-1455390582262-044cdead277a',
  },
  {
    id: 'quiet-lake',
    name: 'Still water, open sky',
    collection: 'Nature & seasons',
    src: '/covers/quiet-lake.jpg',
    thumbnail: '/covers/quiet-lake-thumb.jpg',
    credit: 'Quentin Martinez',
    source:
      'https://www.pexels.com/photo/scenic-reflection-of-mountains-on-a-calm-lake-30127830/',
  },
  {
    id: 'golden-hour',
    name: 'Fields of gold',
    collection: 'Nature & seasons',
    src: '/covers/golden-hour.jpg',
    thumbnail: '/covers/golden-hour-thumb.jpg',
    credit: 'Meriç Tuna',
    source:
      'https://www.pexels.com/photo/golden-wheat-field-at-sunset-30556704/',
  },
  {
    id: 'soft-blossoms',
    name: 'A softer spring',
    collection: 'Nature & seasons',
    src: '/covers/soft-blossoms.jpg',
    thumbnail: '/covers/soft-blossoms-thumb.jpg',
    credit: 'Elina Volkova',
    source:
      'https://www.pexels.com/photo/close-up-of-a-cherry-tree-blossom-12056606/',
  },
  {
    id: 'city-after-dark',
    name: 'A morning to begin',
    collection: 'Daily life & nightfall',
    src: '/covers/city-after-dark.jpg',
    thumbnail: '/covers/city-after-dark-thumb.jpg',
    credit: 'Unsplash',
    source: 'https://unsplash.com/photos/photo-1499750310107-5fef28a66643',
  },
  {
    id: 'star-road',
    name: 'Make something today',
    collection: 'Daily life & nightfall',
    src: '/covers/star-road.jpg',
    thumbnail: '/covers/star-road-thumb.jpg',
    credit: 'Unsplash',
    source: 'https://unsplash.com/photos/photo-1517842645767-c639042777db',
  },
  {
    id: 'misty-reflection',
    name: 'Between mist and water',
    collection: 'Nature & seasons',
    src: '/covers/misty-reflection.jpg',
    thumbnail: '/covers/misty-reflection-thumb.jpg',
    credit: 'Ray Bilcliff',
    source:
      'https://www.pexels.com/photo/mountains-reflection-in-lake-5748392/',
  },
  ...additionalCovers,
] as const
export type PhotoCoverId = (typeof photographicCovers)[number]['id']
export function isPhotoCover(value: unknown): value is PhotoCoverId {
  return photographicCovers.some((c) => c.id === value)
}

// Profile banners retain their existing hosted allowlist; this gallery expansion is for documents.
export const profileCovers = photographicCovers.filter((c) =>
  ['forest-light', 'pacific-dusk', 'cafe-memory'].includes(c.id),
)

const coverGroupOrder = [
  'Love & connection',
  'Nature & seasons',
  'Space & cosmos',
  'Art & museums',
  'Flowers & botanicals',
  'City & architecture',
  'Japanese art & prints',
  'Daily life & nightfall',
]
const coverGroupLabels: Record<string, string> = {
  'Museum art': 'Art & museums',
  'Japanese Prints · Rijksmuseum & The Met': 'Japanese art & prints',
  'Black holes': 'Space & cosmos',
  'Space & beyond': 'Space & cosmos',
  'NASA Archive': 'Space & cosmos',
  'Reflection & wonder': 'Space & cosmos',
  'Love & closeness': 'Love & connection',
  'Walking together': 'Love & connection',
  'Quiet companionship': 'Love & connection',
  'A tender pause': 'Love & connection',
  'An embrace in nature': 'Love & connection',
  'Love in motion': 'Love & connection',
  'Held close': 'Love & connection',
  'Love and difference': 'Love & connection',
  'A world entwined': 'Love & connection',
}
const loveCoverIds = new Set([
  'met-two-men-moon',
  'met-art-436106',
  'met-art-436483',
  'met-love-stolen-kiss',
  'met-love-letter',
  'met-curiosity',
  'met-marriage-cupid-psyche',
  'met-greek-lovers',
  'met-kiss-meissen',
  'met-venus-adonis',
  'met-head-young-woman',
  'met-goya-weeping',
  'met-disillusioned-medea',
  'met-radha-pining',
  'met-lamentation',
])
const groupedCovers = (() => {
  const groups = new Map<string, typeof photographicCovers[number][]>()
  for (const cover of photographicCovers) {
    const group = loveCoverIds.has(cover.id)
      ? 'Love & connection'
      : (coverGroupLabels[cover.collection] ?? cover.collection)
    const covers = groups.get(group) ?? []
    covers.push(cover)
    groups.set(group, covers)
  }
  const collator = new Intl.Collator(undefined, { sensitivity: 'base' })
  return coverGroupOrder
    .filter((group) => groups.has(group))
    .map((group) => ({
      group,
      covers: groups.get(group)!.sort((a, b) =>
        collator.compare(a.name, b.name),
      ),
    }))
})()
export { groupedCovers as coverCollections }

export function coverThumbnail(cover: (typeof photographicCovers)[number]) {
  return cover.thumbnail
}
