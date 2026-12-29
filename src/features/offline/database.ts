import {
  decrypt,
  encrypt,
  decryptRecord,
  encryptRecord,
  type Encrypted,
  type WrappedKey,
} from './crypto'
import type { Draft, JournalEntry } from '../journal/journalApi'
import { createUuid } from '../../lib/uuid'

export interface Vault {
  account: string
  id: string
  key: WrappedKey
  complete: boolean
}

export interface PendingSave {
  id: string
  expectedVersion: number | null
  draft: Draft
}

export interface EntryCopy {
  draft: Draft
  version: number | null
  pinnedAt?: string | null
  dirty: boolean
  pending: PendingSave | null
  conflict?: { server: JournalEntry | null; device?: true }
}

interface StoredEntry {
  account: string
  id: string
  stamp: string
  encrypted: Encrypted
}

export class DeviceEntryChanged extends Error {}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('deardaily-offline-journal', 2)
    request.onupgradeneeded = (event) => {
      const db = request.result
      if (event.oldVersion < 1) {
        db.createObjectStore('vaults', { keyPath: 'account' })
        db.createObjectStore('entries', {
          keyPath: ['account', 'id'],
        }).createIndex('account', 'account')
      }
      db.createObjectStore('media', { keyPath: ['account', 'id'] }).createIndex(
        'account',
        'account',
      )
      if (event.oldVersion === 1 && request.transaction) {
        const cursor = request.transaction.objectStore('vaults').openCursor()
        cursor.onsuccess = () => {
          const row = cursor.result
          if (!row) return
          if (!row.value.id)
            row.update({ ...row.value, id: createUuid() })
          row.continue()
        }
      }
    }
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () =>
      reject(new Error('Close other DearDaily tabs and try again.'))
  })
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function transaction<T>(
  stores: string | string[],
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction) => T | Promise<T>,
): Promise<T> {
  const db = await openDatabase()
  try {
    const tx = db.transaction(stores, mode)
    const complete = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () =>
        reject(tx.error ?? new Error('Device storage transaction failed.'))
    })
    return (
      await Promise.all([Promise.resolve().then(() => run(tx)), complete])
    )[0]
  } finally {
    db.close()
  }
}

export function listVaults(): Promise<Vault[]> {
  return transaction('vaults', 'readonly', (tx) =>
    result(tx.objectStore('vaults').getAll()),
  )
}

export function addVault(vault: Vault) {
  return transaction('vaults', 'readwrite', async (tx) => {
    const store = tx.objectStore('vaults')
    if (await result(store.count())) {
      throw new Error(
        'This browser already has a downloaded journal. Remove it before enabling another account.',
      )
    }
    return result(store.add(vault))
  })
}

export function markDownloadComplete(account: string, vaultId: string) {
  return transaction('vaults', 'readwrite', async (tx) => {
    const vaults = tx.objectStore('vaults')
    const vault: Vault | undefined = await result(vaults.get(account))
    if (!vault || vault.id !== vaultId) throw new DeviceEntryChanged()
    await result(vaults.put({ ...vault, complete: true }))
  })
}

export class OfflineJournal {
  readonly account: string
  readonly vaultId: string
  private readonly key: CryptoKey
  constructor(vault: Vault, key: CryptoKey) {
    this.account = vault.account
    this.vaultId = vault.id
    this.key = key
  }

  private async decode(row: StoredEntry) {
    const copy = await decryptRecord<EntryCopy>(
      this.key,
      this.account,
      row.id,
      row.encrypted,
    )
    return { id: row.id, stamp: row.stamp, copy }
  }

  async read(id: string) {
    const row: StoredEntry | undefined = await transaction(
      'entries',
      'readonly',
      (tx) => result(tx.objectStore('entries').get([this.account, id])),
    )
    return row ? this.decode(row) : undefined
  }

  async list() {
    const rows: StoredEntry[] = await transaction('entries', 'readonly', (tx) =>
      result(tx.objectStore('entries').index('account').getAll(this.account)),
    )
    return Promise.all(rows.map((row) => this.decode(row)))
  }

  async write(id: string, copy: EntryCopy, expectedStamp: string | undefined) {
    const row = {
      account: this.account,
      id,
      stamp: createUuid(),
      encrypted: await encryptRecord(this.key, this.account, id, copy),
    }
    await transaction(['vaults', 'entries'], 'readwrite', async (tx) => {
      await this.checkVault(tx)
      const entries = tx.objectStore('entries')
      const current: StoredEntry | undefined = await result(
        entries.get([this.account, id]),
      )
      if (current?.stamp !== expectedStamp) throw new DeviceEntryChanged()
      await result(entries.put(row))
    })
    return row.stamp
  }

  async removeEntry(id: string, expectedStamp: string) {
    await transaction(['vaults', 'entries'], 'readwrite', async (tx) => {
      await this.checkVault(tx)
      const entries = tx.objectStore('entries')
      const current: StoredEntry | undefined = await result(
        entries.get([this.account, id]),
      )
      if (current?.stamp !== expectedStamp) throw new DeviceEntryChanged()
      await result(entries.delete([this.account, id]))
    })
  }

  private async checkVault(tx: IDBTransaction) {
    const vault: Vault | undefined = await result(
      tx.objectStore('vaults').get(this.account),
    )
    if (!vault || vault.id !== this.vaultId) throw new DeviceEntryChanged()
  }

  async readMedia(id: string) {
    const row: StoredEntry | undefined = await transaction(
      'media',
      'readonly',
      (tx) => result(tx.objectStore('media').get([this.account, id])),
    )
    if (!row) return undefined
    const bytes = new Uint8Array(
      await decrypt(this.key, this.account, 'media/' + id, row.encrypted),
    )
    const newline = bytes.indexOf(10)
    const type = new TextDecoder().decode(bytes.subarray(0, newline))
    return new Blob([bytes.subarray(newline + 1)], { type })
  }

  async listMediaIds() {
    const keys: IDBValidKey[] = await transaction('media', 'readonly', (tx) =>
      result(tx.objectStore('media').index('account').getAllKeys(this.account)),
    )
    return keys.map((key) => (key as IDBValidKey[])[1] as string)
  }

  async removeMedia(id: string) {
    await transaction(['vaults', 'media'], 'readwrite', async (tx) => {
      await this.checkVault(tx)
      await result(tx.objectStore('media').delete([this.account, id]))
    })
  }

  async storeMedia(id: string, blob: Blob) {
    const contents = await new Blob([blob.type + '\n', blob]).arrayBuffer()
    const encrypted = await encrypt(
      this.key,
      this.account,
      'media/' + id,
      contents,
    )
    await transaction(['vaults', 'media'], 'readwrite', async (tx) => {
      await this.checkVault(tx)
      const media = tx.objectStore('media')
      const rows: StoredEntry[] = await result(
        media.index('account').getAll(this.account),
      )
      const bytes = rows.reduce(
        (total, row) =>
          total + (row.id === id ? 0 : row.encrypted.ciphertext.byteLength),
        encrypted.ciphertext.byteLength,
      )
      if (bytes > 32 * 1024 * 1024)
        throw new Error(
          'Offline photos and recordings reached the 32 MiB device limit.',
        )
      await result(media.put({ account: this.account, id, encrypted }))
    })
  }

  async removeFromDevice() {
    const entries = await this.list()
    if (entries.some(({ copy }) => copy.dirty || copy.pending || copy.conflict))
      throw new Error(
        'Sync or resolve offline changes before removing the journal.',
      )
    const stamps = new Map(entries.map(({ id, stamp }) => [id, stamp]))
    await transaction(
      ['vaults', 'entries', 'media'],
      'readwrite',
      async (tx) => {
        await this.checkVault(tx)
        const store = tx.objectStore('entries')
        const current: StoredEntry[] = await result(
          store.index('account').getAll(this.account),
        )
        if (
          current.length !== stamps.size ||
          current.some(({ id, stamp }) => stamps.get(id) !== stamp)
        )
          throw new DeviceEntryChanged()
        for (const { id } of current) store.delete([this.account, id])
        const media = tx.objectStore('media')
        for (const key of await result(
          media.index('account').getAllKeys(this.account),
        ))
          media.delete(key)
        await result(tx.objectStore('vaults').delete(this.account))
      },
    )
  }
}
