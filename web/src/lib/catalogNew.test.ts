import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  countNewPostedTags,
  ensureCatalogNewState,
  getCatalogNewClearedDate,
  markCatalogNewCleared,
} from './catalogNew'
import type { TagSummary } from '../types/tag'

function tag(id: number, postedAt: string | null): TagSummary {
  return {
    id,
    title: `T${id}`,
    arranger: null,
    key: null,
    rating: null,
    type: null,
    collection: null,
    hasSheet: true,
    audioParts: [],
    sheet: null,
    postedAt,
  }
}

describe('catalogNew', () => {
  const store = new Map<string, string>()

  beforeEach(() => {
    store.clear()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => {
        store.set(k, String(v))
      },
      removeItem: (k: string) => {
        store.delete(k)
      },
      clear: () => store.clear(),
    })
  })

  it('baselines first access to today with zero new tags', () => {
    const now = new Date('2025-12-02T18:00:00Z')
    const state = ensureCatalogNewState(now)
    expect(state.firstAccessDate).toBe('2025-12-02')
    expect(state.clearedDate).toBe('2025-12-02')
    expect(
      countNewPostedTags(
        [tag(1, '2025-12-01'), tag(2, '2025-12-02'), tag(3, '2025-12-03')],
        getCatalogNewClearedDate(now),
      ),
    ).toBe(1)
  })

  it('clears the badge through today', () => {
    ensureCatalogNewState(new Date('2025-12-01T12:00:00Z'))
    markCatalogNewCleared(new Date('2025-12-05T12:00:00Z'))
    expect(getCatalogNewClearedDate()).toBe('2025-12-05')
    expect(countNewPostedTags([tag(1, '2025-12-05'), tag(2, '2025-12-06')])).toBe(1)
  })
})
