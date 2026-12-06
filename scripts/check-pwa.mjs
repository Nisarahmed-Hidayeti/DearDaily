import console from 'node:console'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const manifest = JSON.parse(await readFile('dist/manifest.webmanifest', 'utf8'))
assert.equal(manifest.display, 'standalone')
assert.equal(manifest.start_url, '/')
assert(manifest.icons.some((icon) => icon.purpose === 'maskable'))
for (const icon of manifest.icons) {
  const pixels = Number(icon.sizes.split('x')[0])
  const png = await readFile('dist' + icon.src)
  assert.equal(png.readUInt32BE(16), pixels)
  assert.equal(png.readUInt32BE(20), pixels)
}
for (const pixels of [16, 32, 48, 64, 96, 180, 192, 256, 512, 1024, 2048]) {
  const png = await readFile(`dist/brand/deardaily-${pixels}.png`)
  assert.equal(png.readUInt32BE(16), pixels)
  assert.equal(png.readUInt32BE(20), pixels)
}
const ico = await readFile('dist/favicon.ico')
assert.equal(ico.readUInt16LE(0), 0)
assert(ico.readUInt16LE(4) >= 3)
assert.match(await readFile('dist/index.html', 'utf8'), /rel="manifest"/)
await readFile('dist/offline.html')
await readFile('dist/sw.js')
const homepage = await readFile('dist/index.html', 'utf8')
const jsonLd = homepage.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1]
assert(jsonLd, 'Homepage contains structured data')
const schemaTypes = JSON.parse(jsonLd)['@graph'].map((entity) => entity['@type'])
assert.deepEqual(schemaTypes, ['Organization', 'WebSite', 'WebApplication'])
assert.match(homepage, /rel="icon" href="\/favicon\.ico"/)
await readFile('dist/favicon.svg')
const social = await readFile('dist/social/deardaily-social-1200x630.png')
assert.equal(social.readUInt32BE(16), 1200)
assert.equal(social.readUInt32BE(20), 630)
const worker = await readFile('dist/sw.js', 'utf8')
if (homepage.includes('name="deardaily-offline-shell"')) {
  assert.match(worker, /\/brand\/deardaily-64\.png/)
  assert.match(worker, /\/brand\/deardaily-96\.png/)
} else {
  assert.match(worker, /offlineAssets = \['\/offline\.html', '\/icons\/icon-192\.png'\]/)
}
console.log('PWA manifest, icons and offline assets verified')
