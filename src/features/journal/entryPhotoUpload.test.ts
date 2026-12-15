import { beforeEach, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { uploadEntryPhoto } from './entryPhotoUpload'
import { prepareCoverPhoto, uploadPhoto, uploadPreparedPhoto } from '../media/mediaApi'
import type { JournalEntry } from './journalApi'
vi.mock('../media/mediaApi', () => ({
  mediaEnabled: true,
  uploadPhoto: vi.fn(),
  prepareCoverPhoto: vi.fn(),
  uploadPreparedPhoto: vi.fn(),
}))
const client = {} as SupabaseClient
function file(valid = true) {
  const header = valid
    ? [255, 216, 255, 224, 0, 0, 0, 0, 0, 0, 0, 0]
    : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  return {
    name: 'synthetic.jpg',
    type: 'image/jpeg',
    size: 12,
    slice: () => ({ arrayBuffer: async () => new Uint8Array(header).buffer }),
  } as unknown as File
}
beforeEach(() => {
  vi.mocked(uploadPhoto).mockReset()
  vi.mocked(prepareCoverPhoto).mockReset()
  vi.mocked(uploadPreparedPhoto).mockReset()
})
it('creates one confirmed private entry before uploading from a new page', async () => {
  const save = vi.fn(async () => ({ id: 'private-fixture' }) as JournalEntry)
  vi.mocked(uploadPhoto).mockImplementation(async (_c, id) => {
    expect(save).toHaveBeenCalledOnce()
    expect(id).toBe('private-fixture')
    return 'asset'
  })
  expect(await uploadEntryPhoto(client, file(), 0, null, save)).toBe('asset')
})
it('does not create a row for an unsafe file and never uploads after an unconfirmed save', async () => {
  const save = vi.fn(async () => undefined)
  await expect(
    uploadEntryPhoto(client, file(false), 0, null, save),
  ).rejects.toThrow()
  expect(save).not.toHaveBeenCalled()
  await expect(uploadEntryPhoto(client, file(), 0, null, save)).rejects.toThrow(
    'Private entry creation was not confirmed.',
  )
  expect(uploadPhoto).not.toHaveBeenCalled()
})
it('reuses the existing private entry without creating another row', async () => {
  const save = vi.fn(),
    row = { id: 'existing-private' } as JournalEntry
  vi.mocked(uploadPhoto).mockResolvedValue('asset')
  await uploadEntryPhoto(client, file(), 1, row, save)
  expect(save).not.toHaveBeenCalled()
  expect(uploadPhoto).toHaveBeenCalledWith(
    client,
    'existing-private',
    expect.anything(),
    1,
  )
})
it('waits for the shared initial save before uploading while autosave is pending', async () => {
  let confirm!: (row: JournalEntry) => void
  const pending = new Promise<JournalEntry>((resolve) => {
    confirm = resolve
  })
  const save = vi.fn(() => pending)
  vi.mocked(uploadPhoto).mockResolvedValue('asset')
  const upload = uploadEntryPhoto(client, file(), 0, null, save)
  await Promise.resolve()
  await Promise.resolve()
  expect(uploadPhoto).not.toHaveBeenCalled()
  confirm({ id: 'pending-entry' } as JournalEntry)
  await expect(upload).resolves.toBe('asset')
  expect(uploadPhoto).toHaveBeenCalledWith(
    client,
    'pending-entry',
    expect.anything(),
    0,
  )
})

it('prepares a cover locally before saving and uploads only the prepared payload', async () => {
  const prepared = new Blob(['prepared fixture'], { type: 'image/webp' })
  const save = vi.fn(async () => ({ id: 'cover-entry' }) as JournalEntry)
  vi.mocked(prepareCoverPhoto).mockImplementation(async () => {
    expect(save).not.toHaveBeenCalled()
    return prepared
  })
  vi.mocked(uploadPreparedPhoto).mockResolvedValue('cover-asset')
  expect(await uploadEntryPhoto(client, file(), 0, null, save, 'cover')).toBe('cover-asset')
  expect(uploadPreparedPhoto).toHaveBeenCalledWith(client, 'cover-entry', prepared)
  expect(uploadPhoto).not.toHaveBeenCalled()
})
it('does not save or upload when cover preparation fails', async () => {
  const save = vi.fn()
  vi.mocked(prepareCoverPhoto).mockRejectedValue(Error('Cannot decode photo'))
  await expect(uploadEntryPhoto(client, file(), 0, null, save, 'cover')).rejects.toThrow('Cannot decode photo')
  expect(save).not.toHaveBeenCalled()
  expect(uploadPreparedPhoto).not.toHaveBeenCalled()
})
