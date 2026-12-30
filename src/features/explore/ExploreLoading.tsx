import { Search, SlidersHorizontal } from 'lucide-react'
import { Logo } from '../../components/Shared'

/** The Explore route fallback mirrors the story placeholders used by its feed. */
export function ExploreLoading() {
  return (
    <div className="page explore explore-loading-shell" aria-busy="true">
      <span className="sr-only" role="status">
        Loading public stories…
      </span>
      <header className="explore-intro">
        <div className="explore-heading-row">
          <h1>Explore</h1>
          <div className="explore-mobile-brand">
            <Logo />
          </div>
          <div className="explore-filter-row explore-filter-row-heading">
            <button
              className="explore-filter-trigger explore-filter-trigger-desktop"
              type="button"
              tabIndex={-1}
              aria-hidden="true"
            >
              <SlidersHorizontal size={18} />
            </button>
          </div>
        </div>
        <div className="explore-search-toolbar">
          <div className="explore-search" aria-hidden="true">
            <Search size={20} />
            <span>Stories, topics, people</span>
          </div>
          <button
            className="explore-filter-trigger explore-filter-trigger-mobile"
            type="button"
            tabIndex={-1}
            aria-hidden="true"
          >
            <SlidersHorizontal size={18} />
          </button>
        </div>
      </header>
      <div className="explore-controls" aria-hidden="true">
        <div className="explore-topics">
          {['All stories', 'Uncategorized', 'Personal', 'Gratitude'].map(
            (topic, index) => (
              <button
                className={index === 0 ? 'is-active' : ''}
                key={topic}
                type="button"
                tabIndex={-1}
              >
                {topic}
              </button>
            ),
          )}
        </div>
      </div>
      <div className="story-grid editorial-story-grid" aria-hidden="true">
        {[0, 1, 2].map((id) => (
          <div key={id} className="story-skeleton">
            <div />
            <span />
            <span />
          </div>
        ))}
      </div>
    </div>
  )
}
