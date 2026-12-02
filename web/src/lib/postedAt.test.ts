import { describe, expect, it } from 'vitest'
import { isPostedAfter, parsePostedAt, postedMonthKey, utcTodayDateString } from './postedAt'

describe('parsePostedAt', () => {
  it('parses origin Posted strings', () => {
    expect(parsePostedAt('Thu, 15 May 2025')).toBe('2025-05-15')
    expect(parsePostedAt('Tue, 2 Aug 2022')).toBe('2022-08-02')
  })

  it('keeps ISO dates', () => {
    expect(parsePostedAt('2024-01-09')).toBe('2024-01-09')
  })

  it('rejects bare years', () => {
    expect(parsePostedAt('2019')).toBeNull()
  })
})

describe('posted helpers', () => {
  it('compares after dates', () => {
    expect(isPostedAfter('2025-05-16', '2025-05-15')).toBe(true)
    expect(isPostedAfter('2025-05-15', '2025-05-15')).toBe(false)
  })

  it('month keys', () => {
    expect(postedMonthKey('2025-05-15')).toBe('2025-05')
    expect(postedMonthKey(null)).toBe('Unknown')
  })

  it('utc today shape', () => {
    expect(utcTodayDateString(new Date('2025-12-02T12:00:00Z'))).toBe('2025-12-02')
  })
})
