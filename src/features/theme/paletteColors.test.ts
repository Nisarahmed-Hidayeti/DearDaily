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
    expect(themeAccents[defaultTheme]).toBe('#d85fff')
    expect(rule!.style.getPropertyValue('--button-start').trim()).toBe(
      '#cb97ff',
    )
    expect(rule!.style.getPropertyValue('--button-end').trim()).toBe(
      themeAccents[defaultTheme],
    )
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

it('uses each theme accent on its buttons and keeps both accent roles readable', () => {
  const style = document.createElement('style')
  style.textContent = readFileSync('src/styles/palettes.css', 'utf8')
  document.head.append(style)
  const root = document.documentElement
  const previousTheme = root.getAttribute('data-theme')
  try {
    const rules = Array.from(style.sheet!.cssRules).filter(
      (item): item is CSSStyleRule => 'selectorText' in item,
    )
    for (const theme of themes) {
      root.dataset.theme = theme.id
      const rule = rules.find((item) =>
        item.selectorText.includes(`[data-theme='${theme.id}']`),
      )
      expect(rule, theme.name).toBeDefined()
      const color = (token: string) =>
        rule!.style.getPropertyValue(token).trim()
      const accent = color('--accent')
      const emphasis = color('--emphasis')
      const buttonText = color('--on-accent')
      expect(accent, theme.name).toBe(themeAccents[theme.id])
      expect(color('--button-end'), theme.name).toBe(accent)
      for (const token of ['--bg', '--elevated', '--surface', '--sidebar']) {
        const surface = color(token)
        expect(
          contrast(surface, accent),
          `${theme.name} accent against ${token}`,
        ).toBeGreaterThanOrEqual(4.5)
        expect(
          contrast(surface, emphasis),
          `${theme.name} emphasis against ${token}`,
        ).toBeGreaterThanOrEqual(4.5)
      }
      for (const token of ['--button-start', '--button-end'])
        expect(
          contrast(color(token), buttonText),
          `${theme.name} button label against ${token}`,
        ).toBeGreaterThanOrEqual(4.5)
    }
  } finally {
    if (previousTheme === null) delete root.dataset.theme
    else root.dataset.theme = previousTheme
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
      'obsidian-black',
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
    ).toBe(true)
  } finally {
    style.remove()
  }
})
