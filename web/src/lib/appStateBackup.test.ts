/**
 * @vitest-environment happy-dom
 */
import { beforeEach, describe, expect, it } from 'vitest'
import {
  APP_STATE_LOCAL_KEYS,
  applyLocalStorageSnapshot,
  buildAppStateBackup,
  parseAppStateBackup,
} from './appStateBackup'
import type { StarredTagRecord } from '../offline/favoritesDb'
import type { TagSummary } from '../types/tag'

function summary(id: number): TagSummary {
  return {
    id,
    title: `Tag ${id}`,
    arranger: null,
    key: null,
    rating: null,
    type: null,
    collection: null,
    hasSheet: true,
    audioParts: [],
    sheet: null,
  }
}

function rec(id: number): StarredTagRecord {
  return {
    tagId: id,
    starredAt: '2024-01-01T00:00:00.000Z',
    summary: summary(id),
    detail: null,
    offlineMedia: false,
  }
}

describe('appStateBackup', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('captures known localStorage keys and favorites', () => {
    localStorage.setItem('singtags.manualOffline', '1')
    localStorage.setItem('unrelated.key', 'nope')
    const file = buildAppStateBackup(
      {
        records: [rec(3)],
        collections: [
          {
            id: 'u1',
            name: 'Warmups',
            tagIds: [3],
            createdAt: '2024-01-01T00:00:00.000Z',
            updatedAt: '2024-01-01T00:00:00.000Z',
          },
        ],
        practice: { order: [3], autoAdvance: true },
      },
      false,
    )
    expect(file.kind).toBe('singtags.app-state')
    expect(file.includeCache).toBe(false)
    expect(file.localStorage['singtags.manualOffline']).toBe('1')
    expect(file.localStorage['unrelated.key']).toBeUndefined()
    expect(file.favorites.collections[0]?.name).toBe('Warmups')
    const round = parseAppStateBackup(file)
    expect(round.favorites.starred.tags).toHaveLength(1)
  })

  it('applies snapshot only for allowlisted keys', () => {
    applyLocalStorageSnapshot({
      'singtags.manualOffline': '1',
      'evil.key': 'x',
    })
    expect(localStorage.getItem('singtags.manualOffline')).toBe('1')
    expect(localStorage.getItem('evil.key')).toBeNull()
    expect(APP_STATE_LOCAL_KEYS).toContain('singtags.manualOffline')
  })

  it('keeps song-cache prefs device-local (not in app-state sync)', () => {
    expect(APP_STATE_LOCAL_KEYS).not.toContain('singtags.drive.cache.sheets.enabled.v1')
    expect(APP_STATE_LOCAL_KEYS).not.toContain('singtags.drive.cache.audio.enabled.v1')
    localStorage.setItem('singtags.drive.cache.sheets.enabled.v1', '0')
    applyLocalStorageSnapshot({
      'singtags.drive.cache.sheets.enabled.v1': '1',
      'singtags.drive.cache.audio.enabled.v1': '1',
    })
    // Stale cloud keys must not flip this device’s cache choice.
    expect(localStorage.getItem('singtags.drive.cache.sheets.enabled.v1')).toBe('0')
    expect(localStorage.getItem('singtags.drive.cache.audio.enabled.v1')).toBeNull()
  })

  it('backs up the Chords-dock / Chord Walk prefs', () => {
    for (const key of [
      'singtags.labs.tagRoll.chordWalkHear.v1',
      'singtags.labs.tagRoll.chordWalkDockCollapsed.v1',
      'singtags.labs.tagRoll.chordWalkAutoAdvance.v1',
      'singtags.labs.tagRoll.voicingRangeFilter.v1',
    ]) {
      expect(APP_STATE_LOCAL_KEYS).toContain(key)
    }
    applyLocalStorageSnapshot({ 'singtags.labs.tagRoll.chordWalkHear.v1': '0' })
    expect(localStorage.getItem('singtags.labs.tagRoll.chordWalkHear.v1')).toBe('0')
  })

  it('every Tag Studio pref key declared in preferences/storage.ts is backed up', async () => {
    const src = (await import('../stores/preferences/storage.ts?raw')).default as string
    const declared = [...src.matchAll(/'(singtags\.labs\.tagRoll\.[^']+)'/g)].map((m) => m[1]!)
    expect(declared.length).toBeGreaterThan(10)
    const missing = declared.filter((k) => !APP_STATE_LOCAL_KEYS.includes(k as never))
    expect(missing).toEqual([])
  })
})
