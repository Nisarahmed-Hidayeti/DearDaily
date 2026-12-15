// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { prepareCoverPhoto } from './mediaApi'

it('rejects oversized dimensions before allocating a decoded cover bitmap', async () => {
  const decode = vi.fn()
  vi.stubGlobal('createImageBitmap', decode)
  try {
    // PNG IHDR for 6001 × 4000 pixels, just over the 24 MP limit.
    const file = new File(
      [new Uint8Array([
        137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
        0, 0, 23, 113, 0, 0, 15, 160,
      ])],
      'cover.png',
      { type: 'image/png' },
    )
    await expect(prepareCoverPhoto(file, 0)).rejects.toThrow('24-megapixel')
    expect(decode).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})
