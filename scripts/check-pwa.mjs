import console from 'node:console'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'

const manifest = JSON.parse(await readFile('dist/manifest.webmanifest', 'utf8'))
assert.equal(manifest.display, 'standalone')
assert.equal(manifest.start_url, '/')
assert(manifest.icons.some((icon) => icon.purpose === 'maskable'))
const homepage = await readFile('dist/index.html', 'utf8')
const assets = await readdir('dist/assets')
assert(
  !assets.some((asset) =>
    /^(?:CommunityPreview|CommunitySecurityCheck|EditorPreview|JournalSecurityCheck|ProfilePhotoWorkshop|RegistrationSecurityCheck|RichWritingSecurityCheck|SecurityCheck|VoiceSecurityCheck)-.+\.js$/.test(
      asset,
    ),
  ),
  'Development-only harness chunks are excluded from the production build',
)
const homepageTheme = homepage.match(/<meta\s+name="theme-color"\s+content="([^"]+)"/)?.[1]
assert(homepageTheme, 'Homepage declares its browser theme color')
assert.equal(manifest.theme_color, homepageTheme, 'Installed PWA uses the homepage palette')
assert.equal(manifest.background_color, homepageTheme, 'PWA launch background uses the homepage palette')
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
assert.match(homepage, /rel="manifest"/)
const offline = await readFile('dist/offline.html', 'utf8')
assert(offline.includes(`<meta name="theme-color" content="${homepageTheme}" />`), 'Offline page uses the homepage theme')
assert(offline.includes(`background: ${homepageTheme};`), 'Offline page uses the homepage background')
await readFile('dist/sw.js')
const jsonLd = homepage.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1]
assert(jsonLd, 'Homepage contains structured data')
const schemaTypes = JSON.parse(jsonLd)['@graph'].map((entity) => entity['@type'])
assert.deepEqual(schemaTypes, ['Organization', 'WebSite', 'WebApplication'])
assert.ok(homepage.includes('rel="icon" href="/favicon.ico?v=dd-logo-20261227-1"'), 'Homepage uses the refreshed favicon URL')
const favicon = await readFile('dist/favicon.svg', 'utf8')
assert.ok(favicon.includes('data:image/png;base64,iVBORw0KGgo'), 'SVG favicon embeds its PNG')
assert.ok(
  !favicon.includes('href="/') && !favicon.includes('href="http://') && !favicon.includes('href="https://'),
  'SVG favicon has no external image dependency',
)
const social = await readFile('dist/social/deardaily-social-1200x630.png')
assert.equal(social.readUInt32BE(16), 1200)
assert.equal(social.readUInt32BE(20), 630)
const security = await readFile('dist/.well-known/security.txt', 'utf8')
assert.match(security, /^Contact: https:\/\/github\.com\/Nisarahmed-Hidayeti\/DearDaily\/security\/advisories\/new$/m)
assert.match(security, /^Policy: https:\/\/github\.com\/Nisarahmed-Hidayeti\/DearDaily\/blob\/main\/SECURITY\.md$/m)
assert.match(security, /^Canonical: https:\/\/deardaily\.blog\/.well-known\/security\.txt$/m)
const expires = security.match(/^Expires: (.+)$/m)?.[1]
assert(expires && Number.isFinite(Date.parse(expires)) && Date.parse(expires) > Date.now(), 'security.txt has a future Expires date')
const worker = await readFile('dist/sw.js', 'utf8')
if (homepage.includes('name="deardaily-offline-shell"')) {
  assert.match(worker, /\/brand\/deardaily-64\.png/)
  assert.match(worker, /\/brand\/deardaily-96\.png/)
} else {
  assert.match(worker, /offlineAssets = \['\/offline\.html', '\/icons\/icon-192\.png'\]/)
}
console.log('PWA manifest, icons and offline assets verified')
