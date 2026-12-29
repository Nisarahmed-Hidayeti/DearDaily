import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { LockKeyhole, Search, SlidersHorizontal } from 'lucide-react'
import { Scene } from '../../components/Shared'
import { entries, stories } from '../../data/demo'
export default function Explore() {
  const [filter, setFilter] = useState('All stories')
  const [search, setSearch] = useState('')
  const [sortOldest, setSortOldest] = useState(false)
  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return stories
      .filter((story) => filter === 'All stories' || story.category === filter)
      .filter(
        (story) =>
          !query ||
          [story.title, story.body, story.category, story.author.name]
            .join(' ')
            .toLocaleLowerCase()
            .includes(query),
      )
      .slice()
      .sort((a, b) =>
        sortOldest ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date),
      )
  }, [filter, search, sortOldest])
  return (
    <div className="page explore">
      <header className="explore-intro">
        <div className="explore-heading-row">
          <h1>Explore</h1>
          <div className="explore-filter-row">
            <button
              type="button"
              className="explore-filter-trigger"
              aria-label={`Sort sample stories ${sortOldest ? 'newest first' : 'oldest first'}`}
              title={`Sort ${sortOldest ? 'newest first' : 'oldest first'}`}
              onClick={() => setSortOldest((oldest) => !oldest)}
            >
              <SlidersHorizontal size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
        <label className="explore-search" role="search">
          <Search size={20} aria-hidden="true" />
          <span className="sr-only">Search sample stories, topics, and people</span>
          <input
            type="search"
            maxLength={80}
            placeholder="Stories, topics, people"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
      </header>
      <div className="explore-controls" aria-label="Explore topics">
        <div className="explore-topics" role="group" aria-label="Story topics">
          {['All stories', 'Personal growth', 'Everyday life', 'Reflections'].map(
            (category) => (
              <button
                type="button"
                aria-pressed={filter === category}
                className={filter === category ? 'is-active' : ''}
                onClick={() => setFilter(category)}
                key={category}
              >
                {category}
              </button>
            ),
          )}
        </div>
      </div>
      <div className="story-grid editorial-story-grid">
        {filtered.map((story) => (
          <article
            className="story-card profile-pinned-card editorial-story-card"
            data-art="cover"
            key={story.id}
          >
            <Link
              to={`/explore/samples/${story.id}`}
              className="story-art"
              aria-label={`Read ${story.title}`}
            >
              <Scene kind={story.scene} />
            </Link>
            <div className="story-content">
              <h2>
                <Link to={`/explore/samples/${story.id}`}>{story.title}</Link>
              </h2>
              <p className="story-excerpt">
                {story.body.replace(/\s+/g, ' ').slice(0, 190)}…
              </p>
              <div className="story-metadata">
                <span className="public-author">
                  <span className="author-symbol" aria-hidden="true">
                    {story.author.initials}
                  </span>
                  <span>{story.author.name}</span>
                </span>
                <span>{story.category}</span>
                <time>{story.date}</time>
              </div>
            </div>
          </article>
        ))}
      </div>
      {filtered.length === 0 && (
        <p className="panel explore-empty">No sample stories match that search.</p>
      )}
    </div>
  )
}
export function StoryDetail({ personal = false }: { personal?: boolean }) {
  const { id } = useParams()
  const story = stories.find((s) => s.id === id)
  const entry = personal ? entries.find((e) => e.id === id) : story
  if (!entry)
    return (
      <div className="page">
        <h1>That page is missing.</h1>
        <Link to={personal ? '/app' : '/explore'}>Go back</Link>
      </div>
    )
  return (
    <div className="page detail">
      <Link className="text-link" to={personal ? '/app' : '/explore'}>
        Back to {personal ? 'your overview' : 'stories'}
      </Link>
      <div className="story-cover-byline">
        <p className="eyebrow">
          {personal ? 'Private page' : story?.category ?? 'Sample story'}
          {story && ` · ${story.minutes} min read`} · {entry.date}
        </p>
        {!personal && story && (
          <span className="public-author">
            <span className="author-symbol" aria-hidden="true">
              {story.author.initials}
            </span>
            <span>{story.author.name}</span>
          </span>
        )}
        {personal && (
          <span className="badge">
            <LockKeyhole size={12} />
            {entry.visibility} · Demo only
          </span>
        )}
      </div>
      <Scene kind={story?.scene} />
      <div className="story-title-row">
        <h1>{entry.title}</h1>
      </div>
      <article>
        {entry.body.split('\n\n').map((paragraph, i) => (
          <p key={i}>{paragraph}</p>
        ))}
      </article>
    </div>
  )
}
