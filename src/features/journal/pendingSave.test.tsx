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
