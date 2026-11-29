// @vitest-environment node
import {
  BlobReader,
  TextWriter,
  Uint8ArrayWriter,
  ZipReader,
} from '@zip.js/zip.js'
import { describe, expect, it, vi } from 'vitest'
import { encodeWav } from '../audio/audio'
import { writePortableBackup } from './portableBackup'

const id = '82000000-0000-4000-8000-000000000001'
const audioId = '82000000-0000-4000-8000-000000000002'
const photoId = '82000000-0000-4000-8000-000000000003'
const exported_at = '2026-11-29T00:00:00Z'
const entry = {
  id,
  title: '旅 🌿',
  body: 'Walking',
  writing_document: {
    version: 1 as const,
    page: { cover: 'upload' as const, assetId: photoId, position: 50 },
    content: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Yürüyüş', marks: [{ type: 'bold' }] },
          ],
        },
      ],
    },
  },
  entry_date: '2026-11-28',
  voice_notes: [{ id: audioId, title: 'One', start: 0, end: 1, share: false }],
}
const snapshot = { entries: [entry], published_stories: [], exported_at }
const options = () => ({
  signal: new AbortController().signal,
  progress: vi.fn(),
})

describe('portable journal backup', () => {
  it('extracts Markdown, metadata and independently readable media', async () => {
    const wav = encodeWav(new Float32Array(16000))
    const photo = Uint8Array.of(82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80)
    const archive = await writePortableBackup(
      snapshot,
      async ({ kind }) =>
        kind === 'audio' ? wav : new Blob([photo], { type: 'image/webp' }),
      options(),
    )
    const zip = new ZipReader(new BlobReader(archive!))
    try {
      const files = await zip.getEntries()
      const get = (path: string) => {
        const file = files.find(({ filename }) => filename === path)
        if (!file || file.directory) throw Error('Missing file')
        return file
      }
      const markdown = await get(`private/${id}.md`).getData(new TextWriter())
      expect(markdown).toContain('旅 🌿')
      expect(markdown).toContain('**Yürüyüş**')
      expect(markdown).toContain(`../media/private/${audioId}.wav`)
      const json = await get('account.json').getData(new TextWriter())
      expect(JSON.parse(json)).toEqual(snapshot)
      const audio = await get(`media/private/${audioId}.wav`).getData(
        new Uint8ArrayWriter(),
      )
      expect(audio).toEqual(new Uint8Array(await wav.arrayBuffer()))
      expect(
        await get(`media/private/${photoId}.webp`).getData(
          new Uint8ArrayWriter(),
        ),
      ).toEqual(photo)
    } finally {
      await zip.close()
    }
  })

  it('writes an empty account and reports progress', async () => {
    const settings = options()
    const fetchMedia = vi.fn()
    const blob = await writePortableBackup(
      { ...snapshot, entries: [] },
      fetchMedia,
      settings,
    )
    expect(blob?.size).toBeGreaterThan(0)
    expect(fetchMedia).not.toHaveBeenCalled()
    expect(settings.progress).toHaveBeenLastCalledWith(2, 2)
  })

  it('streams a large synthetic journal directly to a destination', async () => {
    const size = 1000
    const entries = Array.from({ length: size }, (_, index) => ({
      id: `82000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      title: 'Synthetic',
      body: 'A disposable journal entry.',
    }))
    const chunks: Uint8Array<ArrayBuffer>[] = []
    const destination = new WritableStream<Uint8Array>({
      write(chunk) {
        chunks.push(new Uint8Array(chunk))
      },
    })
    const settings = options()
    const result = await writePortableBackup(
      { ...snapshot, entries },
      vi.fn(),
      {
        ...settings,
        destination,
      },
    )
    expect(result).toBeUndefined()
    expect(settings.progress).toHaveBeenLastCalledWith(size + 2, size + 2)
    const zip = new ZipReader(new BlobReader(new Blob(chunks)))
    try {
      expect(await zip.getEntries()).toHaveLength(size + 2)
    } finally {
      await zip.close()
    }
  })

  it('fails when media is unavailable', async () => {
    await expect(
      writePortableBackup(
        snapshot,
        async () => {
          throw Error('Unavailable')
        },
        options(),
      ),
    ).rejects.toThrow('Unavailable')
  })

  it('stops after cancellation during a media download', async () => {
    const controller = new AbortController()
    const read = vi.fn(async () => {
      controller.abort()
      return new Blob(['image'])
    })
    await expect(
      writePortableBackup(snapshot, read, {
        ...options(),
        signal: controller.signal,
      }),
    ).rejects.toHaveProperty('name', 'AbortError')
    expect(read).toHaveBeenCalledTimes(1)
  })
})
