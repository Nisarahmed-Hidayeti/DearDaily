import type { Draft } from './journalApi'

export type Recovery = { draft: Draft; version: number | null }

const recoveryPrefix = (userId: string) => `deardaily.recovery.v1.${userId}.`

export function recoveryStorageKey(userId: string, entryId: string) {
  return recoveryPrefix(userId) + entryId
}

function accountKeys(userId: string) {
  const prefix = recoveryPrefix(userId)
  return Array.from({ length: localStorage.length }, (_, index) =>
    localStorage.key(index),
  ).filter((key): key is string => !!key?.startsWith(prefix))
}

export function listAccountRecovery(userId: string) {
  return accountKeys(userId).flatMap((key) => {
    try {
      const value = JSON.parse(
        localStorage.getItem(key) ?? 'null',
      ) as Recovery | null
      if (!value?.draft || typeof value.draft.body !== 'string') return []
      return [
        {
          entry_id: key.slice(recoveryPrefix(userId).length),
          draft: value.draft,
          version: value.version,
        },
      ]
    } catch {
      return []
    }
  })
}

export function hasAccountRecovery(userId: string) {
  return accountKeys(userId).length > 0
}

export function clearAccountRecovery(userId: string) {
  for (const key of accountKeys(userId)) localStorage.removeItem(key)
}
