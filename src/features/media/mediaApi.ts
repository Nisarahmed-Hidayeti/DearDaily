import type { SupabaseClient } from '@supabase/supabase-js'
import {
  detectImage,
  imageLimits,
  validateCoverImageInput,
  validateImageInput,
  validateImageDimensions,
  type ImageKind,
} from './imageSafety'
export const mediaEnabled = import.meta.env.VITE_ENABLE_MEDIA === 'true'
export const isMediaId = (v: unknown): v is string =>
  typeof v === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v)
export function documentAssetIds(document: unknown) {
  const ids = new Set<string>()
  const walk = (v: unknown) => {
    if (!v || typeof v !== 'object') return
    const n = v as {
      type?: string
      attrs?: { assetId?: unknown }
      content?: unknown[]
    }
    if (n.type === 'journalImage' && isMediaId(n.attrs?.assetId))
      ids.add(n.attrs.assetId)
    n.content?.forEach(walk)
  }
  const d = document as {
    content?: unknown
    page?: { assetId?: unknown }
  } | null
  walk(d?.content)
  if (isMediaId(d?.page?.assetId)) ids.add(d.page.assetId)
  return [...ids]
}
async function decodeCover(file: File, kind: ImageKind) {
  // Normalize only after signature/extension validation. A typed Blob also
  // lets browsers decode files whose gallery supplied no MIME metadata.
  const input = file.type === kind ? file : file.slice(0, file.size, kind)
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(input, {
        imageOrientation: 'from-image',
      })
      return {
        source: bitmap as CanvasImageSource,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      }
    } catch {
      // Some mobile browsers cannot decode a supported photo with this API.
      // Fall back to the browser's image decoder, never the original upload.
    }
  }
  const url = URL.createObjectURL(input)
  const image = new Image()
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(Error('Could not decode this cover photo. Try exporting it as JPEG.'))
      image.src = url
    })
    return {
      source: image as CanvasImageSource,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}
export async function prepareCoverPhoto(file: File, count: number) {
  const kind = validateCoverImageInput(
    file,
    new Uint8Array(await file.slice(0, 16).arrayBuffer()),
    count,
  )
  // Reject excessive dimensions before the phone allocates a full bitmap.
  // Recheck the decoded dimensions in encodePhoto; never trust headers alone.
  const { imageSize } = await import('image-size')
  const header = new Uint8Array(await file.slice(0, 1024 * 1024).arrayBuffer())
  let dimensions
  try {
    dimensions = imageSize(header)
  } catch {
    throw Error('Could not read the cover dimensions. Try exporting a JPEG copy.')
  }
  validateImageDimensions(dimensions.width, dimensions.height)
  const decoded = await decodeCover(file, kind)
  try {
    return await encodePhoto(decoded.source, decoded.width, decoded.height)
  } finally {
    decoded.release()
  }
}
async function encodePhoto(source: CanvasImageSource, width: number, height: number) {
  validateImageDimensions(width, height)
  const scale = Math.min(1, 1600 / Math.max(width, height)),
    canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  try {
    const context = canvas.getContext('2d')
    if (!context) throw Error('Photo preparation unavailable')
    context.drawImage(source, 0, 0, canvas.width, canvas.height)
    const encode = (type: string) =>
      new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(Error('Could not prepare photo'))),
          type,
          0.85,
        ),
      )
    let blob = await encode('image/webp')
    if (blob.type === 'image/png' && blob.size > imageLimits.bytes)
      blob = await encode('image/jpeg')
    // Safari can return PNG if WebP encoding is unavailable. The gateway
    // independently decodes supported formats and re-encodes to WebP.
    if (!blob.size || blob.size > imageLimits.bytes)
      throw Error('Prepared photo is too large')
    const kind = detectImage(new Uint8Array(await blob.slice(0, 16).arrayBuffer()))
    if (!kind || kind !== blob.type) throw Error('Could not prepare photo')
    return blob
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}
export async function uploadPreparedPhoto(
  client: SupabaseClient,
  entry: string,
  blob: Blob,
) {
  if (!mediaEnabled) throw Error('Private photo storage is not enabled yet')
  if (!blob.size || blob.size > imageLimits.bytes)
    throw Error('Prepared photo is too large')
  const kind = detectImage(new Uint8Array(await blob.slice(0, 16).arrayBuffer()))
  if (!kind || kind !== blob.type) throw Error('Could not prepare photo')
  const { data, error } = await client.functions.invoke('media-gateway', {
    body: blob,
    headers: {
      'Content-Type': kind,
      'x-action': 'upload',
      'x-entry-id': entry,
    },
  })
  if (error || !isMediaId(data?.id))
    throw Error('Photo upload not confirmed. Check your connection and available photo quota, then retry.')
  return data.id as string
}
export async function uploadPhoto(
  client: SupabaseClient,
  entry: string,
  file: File,
  count: number,
) {
  if (!mediaEnabled) throw Error('Private photo storage is not enabled yet')
  validateImageInput(
    file,
    new Uint8Array(await file.slice(0, 16).arrayBuffer()),
    count,
  )
  const bitmap = await createImageBitmap(file)
  try {
    const blob = await encodePhoto(bitmap, bitmap.width, bitmap.height)
    return await uploadPreparedPhoto(client, entry, blob)
  } finally {
    bitmap.close()
  }
}
export async function privatePhotoUrl(client: SupabaseClient, id: string) {
  if (!mediaEnabled || !isMediaId(id)) throw Error('Photo unavailable')
  const { data, error } = await client.functions.invoke('media-gateway', {
    body: { action: 'read', id },
  })
  if (error || typeof data?.url !== 'string') throw Error('Photo unavailable')
  const url = new URL(data.url)
  if (
    url.protocol !== 'https:' &&
    !['localhost', '127.0.0.1'].includes(url.hostname)
  )
    throw Error('Invalid photo response')
  return data.url as string
}
export async function preparePublicPhotos(
  client: SupabaseClient,
  entry: string,
  version: number,
) {
  if (!mediaEnabled) throw Error('Public photo preparation is not enabled')
  const { data, error } = await client.functions.invoke('media-gateway', {
    body: { action: 'prepare', entry, version },
  })
  if (error || !data?.document)
    throw Error(
      'Public photos could not be prepared. Existing public story is unchanged.',
    )
  return data.document as unknown
}
export async function cleanQueuedPhotos(client: SupabaseClient, prune = false) {
  if (!mediaEnabled) return
  const { error } = await client.functions.invoke('media-gateway', {
    body: { action: 'cleanup', prune },
  })
  if (error && prune) throw Error('Cleanup not confirmed')
}
