import { expect, it } from 'vitest'
import { calculateWritingStreak, isFrozenDay, shiftDay, streakStatus } from './writingStreak'

const today = '2026-12-31'
const day = (offset: number) => shiftDay(today, offset)

it('counts distinct saved writing days while leaving an unfinished today open', () => {
  expect(calculateWritingStreak([], today)).toBe(0)
  expect(calculateWritingStreak([day(-1), day(-2), day(-3)], today)).toBe(3)
  expect(calculateWritingStreak([today, day(-1), day(-2)], today)).toBe(3)
})

it('bridges one missed day, but resets after two missed days', () => {
  expect(calculateWritingStreak([day(-2), day(-3)], today)).toBe(2)
  expect(calculateWritingStreak([day(-3)], today)).toBe(0)
  expect(calculateWritingStreak([today, day(-2), day(-4)], today)).toBe(3)
})

it('marks only the single missed day between saved days as protected', () => {
  const protectedDates = new Set([day(-2)])
  expect(isFrozenDay(protectedDates, day(-1), today)).toBe(true)
  expect(streakStatus(protectedDates, today)).toBe('frozen')
  expect(isFrozenDay(protectedDates, today, today)).toBe(false)
  expect(isFrozenDay(new Set([day(-3)]), day(-1), today)).toBe(false)
  expect(streakStatus(new Set([today, day(-2)]), today)).toBe('resumed')
})
