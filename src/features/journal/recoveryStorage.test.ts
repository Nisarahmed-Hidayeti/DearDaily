import { expect, it } from 'vitest'
import {
  clearAccountRecovery,
  hasAccountRecovery,
  listAccountRecovery,
  recoveryStorageKey,
} from './recoveryStorage'

it('lists and clears exactly one account’s recovery keys while preserving other users and guest drafts', () => {
  const a = recoveryStorageKey('synthetic-a', 'new')
  const b = recoveryStorageKey('synthetic-b', 'new')
  const guest = 'deardaily.device-drafts.v1'
  const draft = { draft: { body: 'Disposable words' }, version: null }
  localStorage.setItem(a, JSON.stringify(draft))
  localStorage.setItem(b, JSON.stringify(draft))
  localStorage.setItem(guest, '[]')
  expect(hasAccountRecovery('synthetic-a')).toBe(true)
  expect(hasAccountRecovery('synthetic-b')).toBe(true)
  expect(listAccountRecovery('synthetic-a')).toEqual([
    { entry_id: 'new', ...draft },
  ])
  clearAccountRecovery('synthetic-a')
  expect(hasAccountRecovery('synthetic-a')).toBe(false)
  expect(listAccountRecovery('synthetic-a')).toEqual([])
  expect(localStorage.getItem(b)).not.toBeNull()
  expect(localStorage.getItem(guest)).toBe('[]')
})
