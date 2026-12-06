import console from 'node:console'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const source = 'brand-source/deardaily-attached-reference.png'
const crop = 'brand-source/deardaily-logo-crop.png'
const background = '#080712'

execFileSync('magick', [source, '-fuzz', '4%', '-trim', '+repage', crop])
const [width, height] = execFileSync('magick', [
  'identify', '-format', '%w %h', crop,
], { encoding: 'utf8' }).trim().split(/\s+/).map(Number)
const edge = Math.max(width, height)
execFileSync('magick', [
  crop, '-background', 'none', '-gravity', 'center', '-extent', `${edge}x${edge}`,
  '-strip', '-define', 'png:compression-level=9', crop,
])

const exactPicture = `data:image/png;base64,${(await readFile(crop)).toString('base64')}`
const imageSvg = (width, height, body) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">\n${body}\n</svg>\n`
const mark = `<image href="${exactPicture}" width="${edge}" height="${edge}" preserveAspectRatio="xMidYMid meet"/>`
const appSvg = imageSvg(edge, edge, mark)
await mkdir('public/brand', { recursive: true })
await mkdir('public/social', { recursive: true })
await writeFile('brand-source/deardaily-mark.svg', appSvg)
await writeFile('public/favicon.svg', imageSvg(edge, edge,
  `<image href="/brand/deardaily-96.png" width="${edge}" height="${edge}" preserveAspectRatio="xMidYMid meet"/>`))

for (const size of [16, 32, 48, 64, 96, 180, 192, 256, 512, 1024, 2048]) {
  execFileSync('rsvg-convert', [
    '-w', String(size), '-h', String(size), 'brand-source/deardaily-mark.svg',
    '-o', `public/brand/deardaily-${size}.png`,
  ])
}
for (const size of [192, 512])
  execFileSync('rsvg-convert', [
    '-w', String(size), '-h', String(size), 'brand-source/deardaily-mark.svg',
    '-o', `public/icons/icon-${size}.png`,
  ])

const maskableSvg = imageSvg(512, 512,
  `<rect width="512" height="512" fill="${background}"/>\n<image href="${exactPicture}" x="64" y="64" width="384" height="384" preserveAspectRatio="xMidYMid meet"/>`)
await writeFile('brand-source/deardaily-maskable.svg', maskableSvg)
execFileSync('rsvg-convert', [
  '-w', '512', '-h', '512', 'brand-source/deardaily-maskable.svg',
  '-o', 'public/brand/deardaily-maskable-512.png',
])
execFileSync('magick', [
  'public/brand/deardaily-16.png', 'public/brand/deardaily-32.png',
  'public/brand/deardaily-48.png', 'public/favicon.ico',
])

const social = imageSvg(1200, 630, `
  <rect width="1200" height="630" fill="${background}"/>
  <svg x="110" y="145" width="340" height="340" viewBox="0 0 ${edge} ${edge}">${mark}</svg>
  <text x="540" y="290" fill="#f3edf9" font-family="Georgia,serif" font-size="76">DearDaily</text>
  <text x="544" y="356" fill="#c6b8dd" font-family="Arial,sans-serif" font-size="30">Life happens once.</text>
  <text x="544" y="403" fill="#c6b8dd" font-family="Arial,sans-serif" font-size="30">Remember it forever.</text>`)
await writeFile('brand-source/deardaily-social.svg', social)
execFileSync('rsvg-convert', [
  '-w', '1200', '-h', '630', 'brand-source/deardaily-social.svg',
  '-o', 'public/social/deardaily-social-1200x630.png',
])
console.log('Generated DearDaily assets from the attached logo image.')
