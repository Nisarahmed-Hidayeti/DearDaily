import { BlobReader, BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js'
import type { SupabaseClient } from '@supabase/supabase-js'
import { authConfig } from '../../lib/supabase/client'
import { voiceUrl } from '../audio/audioApi'
import { entryTitle, type PublicStory } from '../journal/journalApi'
import { photographicCovers } from '../rich-editor/covers'
import { markdownBridge } from '../rich-editor/markdownBridge'
import { isMediaId, privatePhotoUrl } from '../media/mediaApi'
import type { VoiceNote } from '../audio/audio'

type ArchiveEntry = Pick<
  PublicStory,
  'id' | 'title' | 'body' | 'writing_document'
> & {
  voice_notes?: VoiceNote[]
  entry_date?: string
  published_at?: string
}
type Snapshot = {
  entries: ArchiveEntry[]
  published_stories: ArchiveEntry[]
  exported_at: string
  comments?: unknown
}
type Asset = {
  id: string
  visibility: 'private' | 'public'
  kind: 'photo' | 'audio' | 'cover'
  source?: string
  credit?: string
  path: string
}
const memoryLimit = 64 * 1024 * 1024
const fileLimit = 8 * 1024 * 1024

export async function readBackupMedia(
  client: SupabaseClient,
  asset: Asset,
  signal: AbortSignal,
) {
  const gateway = asset.kind === 'audio' ? 'voice-gateway' : 'media-gateway'
  const url =
    asset.source ??
    (asset.visibility === 'public'
      ? new URL(`${authConfig?.url}/functions/v1/${gateway}?public=${asset.id}`)
          .href
      : await (asset.kind === 'audio' ? voiceUrl : privatePhotoUrl)(
          client,
          asset.id,
        ))
  const response = await fetch(url, {
    signal,
    cache: 'no-store',
    credentials: 'omit',
  })
  const type = response.headers.get('content-type')?.split(';')[0] ?? ''
  if (
    !response.ok ||
    !response.body ||
    !(asset.kind === 'audio'
      ? /^audio\/(wav|wave|x-wav)$/.test(type)
      : asset.kind === 'cover'
        ? /^image\/(jpeg|webp|png|avif)$/.test(type)
        : type === 'image/webp')
  )
    throw Error('Required media is unavailable')
  const reader = response.body.getReader()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > fileLimit)
        throw Error('A media file exceeds the backup size limit')
      chunks.push(new Uint8Array(value))
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
  if (!size) throw Error('Required media is empty')
  return new Blob(chunks, { type })
}

function entryAssets(entry: ArchiveEntry, visibility: Asset['visibility']) {
  const field = visibility === 'private' ? 'assetId' : 'publicId'
  const photos: unknown[] = [entry.writing_document?.page?.[field]]
  function visit(node: unknown) {
    if (!node || typeof node !== 'object') return
    const { type, attrs, content } = node as {
      type?: string
      attrs?: Record<string, unknown>
      content?: unknown[]
    }
    if (type === 'journalImage') photos.push(attrs?.[field])
    if (Array.isArray(content)) content.forEach(visit)
  }
  visit(entry.writing_document?.content)
  const asset = (id: unknown, kind: Asset['kind']): Asset => {
    if (!isMediaId(id)) throw Error('Invalid backup media reference')
    return {
      id,
      kind,
      visibility,
      path: `media/${visibility}/${id}.${kind === 'audio' ? 'wav' : 'webp'}`,
    }
  }
  const cover = photographicCovers.find(
    ({ id }) => id === entry.writing_document?.page?.cover,
  )
  const catalogAssets: Asset[] = cover
    ? [
        {
          id: cover.id,
          kind: 'cover',
          visibility,
          source: cover.src,
          credit: cover.credit,
          path: `media/covers/${cover.src.split('/').pop()}`,
        },
      ]
    : []
  return [
    ...catalogAssets,
    ...[...new Set(photos.filter((id) => id != null))].map((id) =>
      asset(id, 'photo'),
    ),
    ...(entry.voice_notes ?? []).map(({ id }) => asset(id, 'audio')),
  ]
}

export async function writePortableBackup(
  snapshot: Snapshot,
  readMedia: (asset: Asset, signal: AbortSignal) => Promise<Blob>,
  options: {
    signal: AbortSignal
    progress: (done: number, total: number) => void
    destination?: WritableStream<Uint8Array>
    allowMissingMedia?: boolean
  },
) {
  const { signal, progress, destination } = options
  const records = (['private', 'public'] as const).flatMap((visibility) =>
    (visibility === 'private'
      ? snapshot.entries
      : snapshot.published_stories
    ).map((entry) => {
      if (!isMediaId(entry.id)) throw Error('Invalid backup entry reference')
      return {
        entry,
        path: `${visibility}/${entry.id}.md`,
        assets: entryAssets(entry, visibility),
      }
    }),
  )
  const assets = new Map(
    records.flatMap(({ assets }) =>
      assets.map((asset) => [asset.path, asset] as const),
    ),
  )
  const blobWriter = new BlobWriter('application/zip')
  const zip = new ZipWriter(destination ?? blobWriter, { useWebWorkers: false })
  const total = records.length + assets.size + 2
  let done = 0
  let bytes = 0
  const add = async (path: string, contents: string | Blob) => {
    signal.throwIfAborted()
    if (!destination) {
      bytes +=
        typeof contents === 'string' ? new Blob([contents]).size : contents.size
      if (bytes > memoryLimit)
        throw Error('Backup exceeds the browser download size limit')
    }
    await zip.add(
      path,
      typeof contents === 'string'
        ? new TextReader(contents)
        : new BlobReader(contents),
      { signal, level: 0 },
    )
    progress(++done, total)
  }
  progress(0, total)
  const markdown = records.some(({ entry }) => entry.writing_document)
    ? await markdownBridge()
    : undefined
  for (const { entry, path, assets } of records) {
    const date = entry.entry_date ?? entry.published_at?.slice(0, 10) ?? ''
    const links = assets
      .map(({ kind, path }) => `- [${kind}](../${path})`)
      .join('\n')
    const content =
      entry.writing_document && markdown
        ? markdown.serialize(entry.writing_document.content) || entry.body
        : entry.body
    await add(
      path,
      `# ${entryTitle(entry.title, date).replace(/[\r\n]+/g, ' ')}\n\n${date}\n\n${content}\n\n${links}\n`,
    )
  }
  const missing: string[] = []
  for (const asset of assets.values()) {
    signal.throwIfAborted()
    let blob: Blob
    try {
      blob = await readMedia(asset, signal)
    } catch (error) {
      signal.throwIfAborted()
      if (!options.allowMissingMedia) throw error
      missing.push(asset.path)
      progress(++done, total)
      continue
    }
    await add(asset.path, blob)
  }
  await add('account.json', JSON.stringify(snapshot, null, 2))
  await add(
    'manifest.json',
    JSON.stringify(
      {
        version: 1,
        exported_at: snapshot.exported_at,
        account: 'account.json',
        ...(options.allowMissingMedia ? { missing_media: missing } : {}),
        documents: records.map(({ entry, path, assets }) => ({
          id: entry.id,
          path,
          media: assets,
        })),
      },
      null,
      2,
    ),
  )
  signal.throwIfAborted()
  await zip.close()
  return destination ? undefined : blobWriter.getData()
}
