import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'
const deployRevision =
  process.env.NETLIFY === 'true' ? process.env.COMMIT_REF : undefined

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'deardaily-page-shells',
      apply: 'build',
      async closeBundle() {
        const homepage = await readFile('dist/index.html', 'utf8')
        const appShell = homepage
          .replace(/<!-- homepage-preview -->[\s\S]*?<!-- \/homepage-preview -->/, '')
          .replace(/<!-- homepage-canonical --><link [^>]+>/, '')
          .replace(/<title>[^<]*<\/title>/, '<title>Your private space | DearDaily</title>')
        await writeFile('dist/app-shell.html', appShell)
        await writeFile('dist/private-app-shell.html', appShell)
        if (loadEnv(mode, process.cwd()).VITE_ENABLE_OFFLINE_JOURNAL === 'true')
          await buildOfflineShell(appShell)
      },
    },
    {
      name: 'deardaily-deploy-revision',
      transformIndexHtml() {
        if (!deployRevision || !/^[a-f0-9]{40}$/.test(deployRevision)) return
        return [
          {
            tag: 'meta',
            attrs: { name: 'deardaily-revision', content: deployRevision },
            injectTo: 'head',
          },
        ]
      },
    },
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'supabase', test: /node_modules\/@supabase\// }],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
    css: false,
    maxWorkers: 4,
  },
}))

async function buildOfflineShell(index: string) {
  const shell = index.replace(
    '</head>',
    '<meta name="deardaily-offline-shell" content="true"></head>',
  )
  const assets = (await readdir('dist/assets')).filter((name) =>
    /\.(?:js|css|woff2?)$/.test(name),
  )
  const thumbnails = (await readdir('dist/covers')).filter((name) =>
    name.endsWith('-thumb.jpg'),
  )
  const fonts = (await readdir('dist/fonts')).filter((name) =>
    name.endsWith('.woff2'),
  )
  const manifest = [
    '/offline-app.html',
    '/offline.html',
    '/icons/icon-192.png',
    '/icons/icon-512.png',
    '/brand/deardaily-maskable-512.png',
    '/brand/deardaily-64.png',
    '/brand/deardaily-96.png',
    '/favicon.svg',
    '/favicon.ico',
    ...assets.sort().map((name) => '/assets/' + name),
    ...fonts.sort().map((name) => '/fonts/' + name),
    ...thumbnails.sort().map((name) => '/covers/' + name),
  ]
  const integrity = Object.fromEntries(
    await Promise.all(
      manifest.map(async (path) => {
        const content =
          path === '/offline-app.html' ? shell : await readFile('dist' + path)
        const digest = createHash('sha256').update(content).digest('base64')
        return [path, 'sha256-' + digest]
      }),
    ),
  )
  const version = createHash('sha256')
    .update(JSON.stringify(integrity))
    .digest('hex')
    .slice(0, 24)
  const worker = await readFile('dist/sw.js', 'utf8')
  await writeFile('dist/offline-app.html', shell)
  await writeFile(
    'dist/sw.js',
    worker.replace(
      'const shellRelease = null',
      'const shellRelease = ' +
        JSON.stringify({ version, assets: manifest, integrity }),
    ),
  )
}
