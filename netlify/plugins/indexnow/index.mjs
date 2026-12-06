/* global URL, fetch, process */
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'

const PUBLIC_PATHS = new Map([
  ['index.html', '/'],
  ['public/online-journal.html', '/online-journal'],
  ['public/journal-prompts.html', '/journal-prompts'],
  ['public/journal-entry-examples.html', '/journal-entry-examples'],
  ['public/guides/journaling-for-students.html', '/guides/journaling-for-students'],
  ['public/guides/gratitude-journaling.html', '/guides/gratitude-journaling'],
  ['public/guides/travel-journal.html', '/guides/travel-journal'],
  ['public/journal-guide.html', '/journal-guide.html'],
  ['public/about.html', '/about.html'],
])
const INDEXNOW_KEY = '72c2c1639547f56bd8ff3904172066e7'

export function publicUrlsForChangedFiles(files, host = 'https://deardaily.blog') {
  return [...new Set(files.map((file) => PUBLIC_PATHS.get(file)).filter(Boolean))].map((path) => new URL(path, host).href)
}

export function createIndexNowRequest(urls, key) {
  if (!urls.length) return null
  return {
    host: 'deardaily.blog',
    key,
    keyLocation: `https://deardaily.blog/${key}.txt`,
    urlList: urls,
  }
}

export default {
  name: 'deardaily-indexnow',
  onSuccess: async ({ utils, constants }) => {
    if (process.env.CONTEXT !== 'production') return
    let changed = []
    try {
      changed = execFileSync('git', ['diff', '--name-only', `${process.env.CACHED_COMMIT_REF || 'HEAD^'}..${process.env.COMMIT_REF || 'HEAD'}`], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean)
    } catch (error) {
      process.stderr.write(`IndexNow diff unavailable; submitting current public sitemap: ${error.message}\n`)
    }
    const changedUrls = publicUrlsForChangedFiles(changed)
    const sitemap = await readFile(`${constants.PUBLISH_DIR}/sitemap.xml`, 'utf8')
    const currentUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url)
    const urls = changedUrls.length ? changedUrls : currentUrls
    if (!urls.length) return
    const response = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify(createIndexNowRequest(urls, INDEXNOW_KEY)),
    })
    if (!response.ok && response.status !== 202) {
      process.stderr.write(`IndexNow submission returned HTTP ${response.status}; deploy remains successful.\n`)
      return
    }
    utils.build?.neutral?.(`Submitted ${urls.length} allowlisted public URL(s) to IndexNow.`)
  },
}
