import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { defaultTheme, themes } from './themes'
import {
  contrast,
  themeAccents,
  themeBackgrounds,
} from '../appearance/appearance'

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

it('uses the richer Midnight Purple palette and readable button colors', () => {
  const style = document.createElement('style')
  style.textContent = readFileSync('src/styles/palettes.css', 'utf8')
  document.head.append(style)
  try {
    const rule = Array.from(style.sheet!.cssRules).find(
      (item) =>
        item.type === CSSRule.STYLE_RULE &&
        (item as CSSStyleRule).selectorText.includes(
          "[data-theme='midnight-purple']",
        ),
    ) as CSSStyleRule | undefined
    expect(rule).toBeDefined()
    expect(rule!.style.getPropertyValue('--bg').trim()).toBe(
      themeBackgrounds[defaultTheme],
    )
    expect(themeBackgrounds[defaultTheme]).toBe('#0e061d')
    expect(rule!.style.getPropertyValue('--accent').trim()).toBe(
      themeAccents[defaultTheme],
    )
    expect(themeAccents[defaultTheme]).toBe('#c676ff')
    expect(rule!.style.getPropertyValue('--button-start').trim()).toBe(
      '#cb97ff',
    )
    expect(rule!.style.getPropertyValue('--button-end').trim()).toBe('#ad73f0')
    expect(
      contrast(
        rule!.style.getPropertyValue('--bg').trim(),
        rule!.style.getPropertyValue('--text').trim(),
      ),
    ).toBeGreaterThanOrEqual(4.5)
    const foreground = rule!.style.getPropertyValue('--on-accent').trim()
    for (const token of ['--button-start', '--button-end'])
      expect(
        contrast(rule!.style.getPropertyValue(token).trim(), foreground),
      ).toBeGreaterThanOrEqual(4.5)
  } finally {
    style.remove()
  }
})

it('keeps sRGB fallbacks and adds P3 accent tokens for wide-gamut displays', () => {
  const style = document.createElement('style')
  style.textContent = readFileSync('src/styles/palettes.css', 'utf8')
  document.head.append(style)
  try {
    const supportsRule = Array.from(style.sheet!.cssRules).find((rule) =>
      rule.cssText.startsWith('@supports'),
    ) as CSSSupportsRule | undefined
    expect(supportsRule).toBeDefined()

    const gamutRule = Array.from(supportsRule!.cssRules).find((rule) =>
      rule.cssText.startsWith('@media'),
    ) as CSSMediaRule | undefined
    expect(gamutRule?.conditionText).toContain('color-gamut: p3')

    const paletteRules = Array.from(gamutRule!.cssRules).filter(
      (rule): rule is CSSStyleRule => 'selectorText' in rule,
    )
    const p3ThemeNames = [
      'midnight-purple',
      'forest-green',
      'paper-white',
      'warm-sepia',
      'deep-ocean',
    ]

    for (const theme of p3ThemeNames) {
      const rule = paletteRules.find((item) =>
        item.selectorText.includes(`[data-theme='${theme}']`),
      )
      expect(rule, theme).toBeDefined()
      for (const token of [
        '--accent',
        '--emphasis',
        '--button-start',
        '--button-end',
        '--button-hover',
        '--focus',
      ])
        expect(
          rule!.style.getPropertyValue(token).trim(),
          `${theme} ${token}`,
        ).toMatch(/^color\(display-p3 /)
    }

    expect(
      paletteRules.some((rule) =>
        rule.selectorText.includes("[data-theme='obsidian-black']"),
      ),
    ).toBe(false)
  } finally {
    style.remove()
  }
})
