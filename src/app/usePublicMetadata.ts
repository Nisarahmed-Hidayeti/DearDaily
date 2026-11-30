import { useEffect } from 'react'

const publicHost = 'https://deardailyy.netlify.app'

export function usePublicMetadata(page: {
  title: string
  description: string
  path?: string
  noindex?: boolean
}) {
  const { title, description, path, noindex } = page
  useEffect(() => {
    const previousTitle = document.title
    document.title = title
    const tags: HTMLElement[] = []
    const updates = [
      ['meta[name="description"]', description],
      ['meta[property="og:title"]', title],
      ['meta[property="og:description"]', description],
    ].map(([selector, value]) => {
      const tag = document.querySelector(selector)
      const previous = tag?.getAttribute('content')
      tag?.setAttribute('content', value)
      return { tag, previous }
    })
    if (path) {
      const canonical = document.createElement('link')
      canonical.rel = 'canonical'
      canonical.href = new URL(path, publicHost).href
      document.head.append(canonical)
      tags.push(canonical)
    }
    if (noindex) {
      const robots = document.createElement('meta')
      robots.name = 'robots'
      robots.content = 'noindex'
      document.head.append(robots)
      tags.push(robots)
    }
    return () => {
      document.title = previousTitle
      for (const { tag, previous } of updates)
        if (previous != null) tag?.setAttribute('content', previous)
      tags.forEach((tag) => tag.remove())
    }
  }, [title, description, path, noindex])
}
