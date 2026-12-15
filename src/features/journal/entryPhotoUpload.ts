import type { SupabaseClient } from '@supabase/supabase-js'
import {
  mediaEnabled,
  prepareCoverPhoto,
  uploadPhoto,
  uploadPreparedPhoto,
} from '../media/mediaApi'
import { validateImageInput } from '../media/imageSafety'
import type { JournalEntry } from './journalApi'
/** An intentional upload may create a private entry, but only after file validation.
 * Never upload without a backend-confirmed owner row; preserve the stable entry ID. */
export async function uploadEntryPhoto(
  client: SupabaseClient,
  file: File,
  count: number,
  entry: JournalEntry | null,
  save: () => Promise<JournalEntry | undefined>,
  purpose: 'inline' | 'cover' = 'inline',
) {
  if (!mediaEnabled) throw Error('Private photo storage is not enabled yet')
  // Prepare covers before creating a new private row. Only the bounded,
  // re-encoded payload can leave the device.
  const prepared = purpose === 'cover' ? await prepareCoverPhoto(file, count) : null
  if (!prepared)
    validateImageInput(
      file,
      new Uint8Array(await file.slice(0, 16).arrayBuffer()),
      count,
    )
  const confirmed = entry ?? (await save())
  if (!confirmed)
    throw Error(
      'Private entry creation was not confirmed. No photo was uploaded. Reconnect and try again.',
    )
  return prepared
    ? uploadPreparedPhoto(client, confirmed.id, prepared)
    : uploadPhoto(client, confirmed.id, file, count)
}
