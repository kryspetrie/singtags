import { describe, expect, it } from 'vitest'
import {
  catalogHasPostedAt,
  choosePostedSectionGrain,
  isValidPostedAt,
  isPostedAfter,
  normalizeTagPostedAt,
  parsePostedAt,
  postedSectionKey,
  postedYearKey,
  postedMonthKey,
  utcTodayDateString,
} from './postedAt'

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
    expect(postedMonthKey('2019')).toBe('Unknown')
  })

  it('year keys and grain pick year vs month from the result span', () => {
    expect(postedYearKey('2025-05-15')).toBe('2025')
    expect(postedSectionKey('2025-05-15', 'year')).toBe('2025')
    expect(postedSectionKey('2025-05-15', 'month')).toBe('2025-05')
    const narrow = [
      { postedAt: '2026-01-01' },
      { postedAt: '2026-03-01' },
      { postedAt: '2026-11-02' },
    ]
    expect(choosePostedSectionGrain(narrow)).toBe('month')
    const wide = Array.from({ length: 24 }, (_, i) => {
      const y = 2010 + Math.floor(i / 2)
      const m = String((i % 12) + 1).padStart(2, '0')
      return { postedAt: `${y}-${m}-15` }
    })
    expect(choosePostedSectionGrain(wide)).toBe('year')
  })

  it('utc today shape', () => {
    expect(utcTodayDateString(new Date('2025-12-02T12:00:00Z'))).toBe('2025-12-02')
  })

  it('requires ISO day for valid postedAt', () => {
    expect(isValidPostedAt('2026-11-02')).toBe(true)
    expect(isValidPostedAt('2019')).toBe(false)
    expect(isValidPostedAt(null)).toBe(false)
    expect(catalogHasPostedAt([{ postedAt: null }, { postedAt: '2019' }])).toBe(false)
    expect(catalogHasPostedAt([{ postedAt: '2026-11-02' }])).toBe(true)
    expect(normalizeTagPostedAt({ id: 1, postedAt: '2019' as string }).postedAt).toBeNull()
  })
})
