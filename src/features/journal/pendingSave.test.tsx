import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useJournalEntry } from './useJournalEntry'
import { saveEntry, type JournalEntry } from './journalApi'
const client = {}
afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ client, session: { user: { id: 'synthetic' } } }),
}))
vi.mock('./journalApi', async (original) => ({
  ...(await original<typeof import('./journalApi')>()),
  saveEntry: vi.fn(),
}))
it('shares one in-flight save with an upload instead of reporting an unconfirmed draft', async () => {
  let confirm!: (row: JournalEntry) => void
  vi.mocked(saveEntry).mockImplementation(
    () =>
      new Promise((resolve) => {
        confirm = resolve
      }),
  )
  const { result } = renderHook(() => useJournalEntry())
  act(() => {
    result.current.setDraft((draft) => ({
      ...draft,
      body: 'Writing before attaching an upload',
    }))
  })
  let first!: Promise<JournalEntry | undefined>,
    second!: Promise<JournalEntry | undefined>
  act(() => {
    first = result.current.save()
    second = result.current.save()
  })
  expect(first).toBe(second)
  expect(saveEntry).toHaveBeenCalledOnce()
  await act(async () => {
    confirm({
      ...result.current.draft,
      id: result.current.id,
      user_id: 'synthetic',
      version: 1,
      created_at: 'now',
      updated_at: 'now',
    })
    await first
  })
  expect(result.current.row?.id).toBe(result.current.id)
})

it('keeps offline changes local and resumes cloud saving on reconnect', async () => {
  let online = false
  vi.spyOn(window.navigator, 'onLine', 'get').mockImplementation(() => online)
  vi.mocked(saveEntry)
    .mockClear()
    .mockImplementation(async (_client, userId, id, draft) => ({
      ...draft,
      id,
      user_id: userId,
      version: 1,
      created_at: 'now',
      updated_at: 'now',
    }))
  const { result } = renderHook(() => useJournalEntry())
  await act(async () => {
    result.current.setDraft((draft) => ({
      ...draft,
      title: 'Synthetic offline writing',
    }))
  })
  expect(result.current.savedLocally).toBe(true)
  expect(saveEntry).not.toHaveBeenCalled()
  online = true
  await act(async () => {
    window.dispatchEvent(new Event('online'))
  })
  expect(saveEntry).toHaveBeenCalledOnce()
  expect(result.current.row?.title).toBe('Synthetic offline writing')
  expect(result.current.row?.status).toBe('saved')
  expect(result.current.dirty).toBe(false)
})

it('restores a private local checkpoint when reopening before cloud sync', async () => {
  vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false)
  const first = renderHook(() => useJournalEntry())
  act(() =>
    first.result.current.setDraft((draft) => ({
      ...draft,
      body: 'Synthetic writing before close',
    })),
  )
  first.unmount()
  const reopened = renderHook(() => useJournalEntry())
  await act(async () => {})
  expect(reopened.result.current.draft.body).toBe(
    'Synthetic writing before close',
  )
  expect(reopened.result.current.recovery).toBeNull()
  expect(reopened.result.current.published).toBe(false)
})

it('preserves the newer local checkpoint if storage rejects the first entry handoff', async () => {
  let confirm!: (row: JournalEntry) => void
  const { result } = renderHook(() => useJournalEntry())
  vi.mocked(saveEntry).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        confirm = resolve
      }),
  )
  act(() =>
    result.current.setDraft((draft) => ({ ...draft, body: 'First revision' })),
  )
  act(() => {
    void result.current.save()
  })
  const submitted = result.current.draft
  act(() =>
    result.current.setDraft((draft) => ({
      ...draft,
      body: 'Newer private revision',
    })),
  )
  const write = Storage.prototype.setItem
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    key,
    value,
  ) {
    if (key.includes(result.current.id))
      throw new DOMException('Full', 'QuotaExceededError')
    write.call(this, key, value)
  })
  await act(async () => {
    confirm({
      ...submitted,
      id: result.current.id,
      user_id: 'synthetic',
      version: 1,
      created_at: 'now',
      updated_at: 'now',
    })
  })
  expect(result.current.savedLocally).toBe(false)
  expect(result.current.draft.body).toBe('Newer private revision')
  expect(Object.values(localStorage)).toContainEqual(
    expect.stringContaining('Newer private revision'),
  )
})

it('keeps another tab’s recovery copy when the clean editor loads or edits offline', async () => {
  vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false)
  const first = renderHook(() => useJournalEntry())
  const second = renderHook(() => useJournalEntry())
  await act(async () => {
    first.result.current.setDraft((draft) => ({
      ...draft,
      body: 'First tab’s unsynced writing',
    }))
  })
  await act(async () => {
    second.result.current.setDraft((draft) => ({
      ...draft,
      body: 'Second tab’s unsynced writing',
    }))
  })
  expect(first.result.current.savedLocally).toBe(true)
  expect(second.result.current.savedLocally).toBe(false)
  expect(second.result.current.draft.body).toBe('Second tab’s unsynced writing')
  expect(Object.values(localStorage)).toContainEqual(
    expect.stringContaining('First tab’s unsynced writing'),
  )
})
