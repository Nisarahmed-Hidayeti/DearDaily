import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'
const deployRevision =
  process.env.NETLIFY === 'true' ? process.env.COMMIT_REF : undefined

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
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
})
