import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { defaultTheme, themes } from './themes'
import { themeBackgrounds } from '../appearance/appearance'

it('renders every palette on the document root and defaults to Midnight Purple', () => {
  const style = document.createElement('style')
  style.textContent = readFileSync('src/styles/palettes.css', 'utf8')
  document.head.append(style)
  const root = document.documentElement
  const matchingBackgrounds = () =>
    Array.from(style.sheet!.cssRules)
      .filter((rule): rule is CSSStyleRule => 'selectorText' in rule)
      .filter((rule) => root.matches(rule.selectorText))
      .map((rule) => rule.style.getPropertyValue('--bg').trim())
      .filter(Boolean)
  try {
    expect(defaultTheme).toBe('midnight-purple')
    expect(matchingBackgrounds()).toEqual([themeBackgrounds[defaultTheme]])
    for (const theme of themes) {
      root.dataset.theme = theme.id
      expect(matchingBackgrounds(), theme.name).toEqual([
        themeBackgrounds[theme.id],
      ])
    }
  } finally {
    delete root.dataset.theme
    style.remove()
  }
})
