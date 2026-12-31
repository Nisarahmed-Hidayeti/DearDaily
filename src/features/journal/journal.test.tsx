import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useJournalEntry } from './useJournalEntry'
import { journalStats } from './journalStats'
import {
  JournalSaveError,
  newDraft,
  removeEntry,
  saveEntry,
} from './journalApi'
import type { JournalEntry } from './journalApi'
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ client: {}, session: { user: { id: 'test-owner' } } }),
}))
vi.mock('./journalApi', async (original) => ({
  ...(await original<typeof import('./journalApi')>()),
  removeEntry: vi.fn(),
  saveEntry: vi.fn(),
  readStories: vi.fn().mockResolvedValue([]),
}))
afterEach(() => vi.useRealTimers())
function row(body = 'first', version = 1): JournalEntry {
  return {
    ...newDraft(),
    id: 'entry-id',
    user_id: 'test-owner',
    title: 'Title',
    body,
    version,
    created_at: '2026-10-28T10:00:00Z',
    updated_at: '2026-10-28T10:00:00Z',
  }
}
describe('journal save lifecycle', () => {
  it('debounces writes, preserves edits during a request and uses the confirmed version next', async () => {
    vi.useFakeTimers()
    let finish!: (entry: JournalEntry) => void
    vi.mocked(saveEntry)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve
          }),
      )
      .mockResolvedValueOnce(row('newer', 2))
    const { result } = renderHook(() => useJournalEntry())
    await act(async () => {
      result.current.setDraft({ ...newDraft(), title: 'Title', body: 'first' })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1199)
    })
    expect(saveEntry).not.toHaveBeenCalled()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(result.current.busy).toBe(true)
    await act(async () => {
      result.current.setDraft({ ...newDraft(), title: 'Title', body: 'newer' })
      finish({ ...row(), id: result.current.id })
    })
    expect(result.current.draft.body).toBe('newer')
    expect(result.current.dirty).toBe(true)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200)
    })
    expect(saveEntry).toHaveBeenLastCalledWith(
      {},
      'test-owner',
      result.current.id,
      expect.objectContaining({ body: 'newer' }),
      1,
    )
    expect(result.current.error).toBe('')
    expect(result.current.dirty).toBe(false)
  })
  it('never claims a failed save succeeded and stops automatic retries', async () => {
    vi.useFakeTimers()
    vi.mocked(saveEntry).mockRejectedValueOnce(new Error('network'))
    const { result } = renderHook(() => useJournalEntry())
    await act(async () => {
      result.current.setDraft({
        ...newDraft(),
        body: 'Keep these private words',
      })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200)
    })
    expect(result.current.draft.body).toBe('Keep these private words')
    expect(result.current.error).toContain('Cloud save not confirmed')
    expect(result.current.row).toBeNull()
    const calls = vi.mocked(saveEntry).mock.calls.length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000)
    })
    expect(saveEntry).toHaveBeenCalledTimes(calls)
  })
  it('retries transient failures with bounded backoff without claiming a save', async () => {
    vi.useFakeTimers()
    vi.mocked(saveEntry).mockRejectedValue(new JournalSaveError('retryable'))
    const { result } = renderHook(() => useJournalEntry())
    await act(async () => {
      result.current.setDraft({ ...newDraft(), body: 'Synthetic retry draft' })
    })
    for (const [index, delay] of [1200, 2000, 4000, 8000].entries()) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(delay)
      })
      expect(saveEntry).toHaveBeenCalledTimes(index + 1)
      expect(result.current.row).toBeNull()
    }
    expect(result.current.error).toContain('Cloud save not confirmed')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(16000)
    })
    expect(saveEntry).toHaveBeenCalledTimes(4)
    vi.mocked(saveEntry).mockReset()
  })
  it('does not overwrite after a conflict until the writer explicitly retries', async () => {
    vi.useFakeTimers()
    vi.mocked(saveEntry).mockRejectedValueOnce(new JournalSaveError('conflict'))
    const { result } = renderHook(() => useJournalEntry())
    await act(async () => {
      result.current.setDraft({ ...newDraft(), body: 'draft' })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200)
    })
    expect(result.current.dirty).toBe(true)
    expect(result.current.error).toContain('cloud entry may have changed')
  })
  it('removes a saved row when its content is cleared completely', async () => {
    vi.clearAllMocks()
    vi.mocked(saveEntry).mockImplementation(
      async (_client, userId, id, draft, version) => ({
        ...draft,
        id,
        user_id: userId,
        version: (version ?? 0) + 1,
        created_at: 'now',
        updated_at: 'now',
      }),
    )
    vi.mocked(removeEntry).mockResolvedValue()
    const { result } = renderHook(() => useJournalEntry())
    await act(async () => {
      result.current.setDraft({
        ...newDraft(),
        title: 'A saved page',
        body: 'Writing for today',
      })
    })
    await act(async () => {
      await result.current.save()
    })
    expect(result.current.row?.version).toBe(1)
    await act(async () => {
      result.current.setDraft(newDraft())
    })
    await act(async () => {
      await result.current.save()
    })
    expect(removeEntry).toHaveBeenCalledWith(
      {},
      'test-owner',
      result.current.id,
      1,
    )
    expect(saveEntry).toHaveBeenCalledOnce()
    expect(result.current.row).toBeNull()
    expect(result.current.dirty).toBe(false)
  })
})
describe('honest journal statistics', () => {
  it('counts legacy private entries and excludes future dates from the current streak', () => {
    const rows = [
      { ...row(), entry_date: '2026-10-28', status: 'saved' },
      { ...row(), entry_date: '2026-10-28', status: 'saved' },
      { ...row(), entry_date: '2026-10-27', status: 'saved' },
      { ...row(), entry_date: '2026-10-26', status: 'draft' },
      { ...row(), entry_date: '2026-11-01', status: 'saved' },
    ] as JournalEntry[]
    const stats = journalStats(rows, new Date(2026, 9, 28, 12))
    expect(stats.streak).toBe(3)
    expect(stats.activity.find((d) => d.date === '2026-10-26')?.minutes).toBe(1)
    expect(stats.activity.find((d) => d.date === '2026-10-28')?.minutes).toBe(2)
    expect(journalStats([], new Date(2026, 9, 28, 12)).streak).toBe(0)
  })
})

describe('public export privacy boundary', () => {
  it('escapes executable markup and includes no private metadata', async () => {
    const { publicStoryHtml } = await import('./publicExport')
    const html = publicStoryHtml(
      'A <title>',
      '<script>alert("x")</script>\nMy selected story',
    )
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain("default-src 'none'")
    expect(html).not.toContain('user_id')
    expect(html).not.toContain('entry_date')
  })
})
it('preserves metadata-only edits without creating an untouched blank page', async () => {
  const { result } = renderHook(() => useJournalEntry())
  expect(result.current.dirty).toBe(false)
  await act(async () =>
    result.current.setDraft({
      ...newDraft(),
      mood: 'Happy',
      tags: ['remember'],
    }),
  )
  expect(result.current.dirty).toBe(true)
  await act(async () => result.current.setDraft(newDraft()))
  expect(result.current.dirty).toBe(false)
})
