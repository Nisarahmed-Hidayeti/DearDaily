export interface Encrypted {
  nonce: Uint8Array<ArrayBuffer>
  ciphertext: ArrayBuffer
}

export interface WrappedKey {
  format: 1
  salt: Uint8Array<ArrayBuffer>
  wrapped: Encrypted
}

const encoder = new TextEncoder()

function associatedData(account: string, record: string) {
  return encoder.encode(
    JSON.stringify(['deardaily-offline', 1, account, record]),
  )
}

async function passphraseKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
) {
  const material = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600_000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function encrypt(
  key: CryptoKey,
  account: string,
  record: string,
  value: BufferSource,
): Promise<Encrypted> {
  const nonce = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: nonce,
      additionalData: associatedData(account, record),
    },
    key,
    value,
  )
  return { nonce, ciphertext }
}

export function decrypt(
  key: CryptoKey,
  account: string,
  record: string,
  value: Encrypted,
) {
  return crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: value.nonce,
      additionalData: associatedData(account, record),
    },
    key,
    value.ciphertext,
  )
}

export async function createJournalKey(
  account: string,
  passphrase: string,
): Promise<WrappedKey> {
  if ([...passphrase.trim()].length < 16)
    throw new Error(
      'Use a separate offline passphrase with at least 16 characters.',
    )
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const wrappingKey = await passphraseKey(passphrase, salt)
  const raw = crypto.getRandomValues(new Uint8Array(32))
  try {
    return {
      format: 1,
      salt,
      wrapped: await encrypt(wrappingKey, account, 'key', raw),
    }
  } finally {
    raw.fill(0)
  }
}

export async function unlockJournalKey(
  account: string,
  passphrase: string,
  metadata: WrappedKey,
) {
  if (metadata.format !== 1)
    throw new Error('This offline journal requires a newer app.')
  const wrappingKey = await passphraseKey(passphrase, metadata.salt)
  const raw = new Uint8Array(
    await decrypt(wrappingKey, account, 'key', metadata.wrapped),
  )
  try {
    return await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ])
  } finally {
    raw.fill(0)
  }
}

export function encryptRecord(
  key: CryptoKey,
  account: string,
  record: string,
  value: unknown,
) {
  return encrypt(key, account, record, encoder.encode(JSON.stringify(value)))
}

export async function decryptRecord<T>(
  key: CryptoKey,
  account: string,
  record: string,
  value: Encrypted,
): Promise<T> {
  return JSON.parse(
    new TextDecoder().decode(await decrypt(key, account, record, value)),
  ) as T
}
