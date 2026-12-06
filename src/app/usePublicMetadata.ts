import { useEffect } from 'react'

const publicHost = 'https://deardaily.blog'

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
    const canonical = document.querySelector<HTMLLinkElement>(
      'link[rel="canonical"]',
    )
    const previousCanonicalHref = canonical?.getAttribute('href')
    const updates = [
      ['meta[name="description"]', description],
      ['meta[property="og:title"]', title],
      ['meta[property="og:description"]', description],
      ...(path ? [['meta[property="og:url"]', new URL(path, publicHost).href]] : []),
      ['meta[name="twitter:title"]', title],
      ['meta[name="twitter:description"]', description],
    ].map(([selector, value]) => {
      const tag = document.querySelector(selector)
      const previous = tag?.getAttribute('content')
      tag?.setAttribute('content', value)
      return { tag, previous }
    })
    if (path) {
      if (canonical) canonical.href = new URL(path, publicHost).href
      else {
        const created = document.createElement('link')
        created.rel = 'canonical'
        created.href = new URL(path, publicHost).href
        document.head.append(created)
        tags.push(created)
      }
    } else if (noindex) {
      canonical?.remove()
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
      if (canonical && previousCanonicalHref != null) {
        canonical.href = previousCanonicalHref
        if (!canonical.isConnected) document.head.append(canonical)
      }
      tags.forEach((tag) => tag.remove())
    }
  }, [title, description, path, noindex])
}
