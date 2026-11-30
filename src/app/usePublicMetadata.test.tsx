import { render } from '@testing-library/react'
import { expect, it } from 'vitest'
import { usePublicMetadata } from './usePublicMetadata'

function Metadata(props: Parameters<typeof usePublicMetadata>[0]) {
  usePublicMetadata(props)
  return null
}

it('removes a published story canonical and title when the story becomes unavailable', () => {
  const view = render(
    <Metadata
      title="Synthetic public story"
      description="Public copy"
      path="/explore/published/example"
    />,
  )
  expect(document.title).toBe('Synthetic public story')
  expect(document.querySelector('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://deardailyy.netlify.app/explore/published/example',
  )
  view.rerender(
    <Metadata
      title="Public story | DearDaily"
      description="Unavailable"
      noindex
    />,
  )
  expect(document.title).toBe('Public story | DearDaily')
  expect(document.querySelector('link[rel="canonical"]')).toBeNull()
  expect(document.querySelector('meta[name="robots"]')).toHaveAttribute(
    'content',
    'noindex',
  )
  view.unmount()
  expect(document.querySelector('meta[name="robots"]')).toBeNull()
})
