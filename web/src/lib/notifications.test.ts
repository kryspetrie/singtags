import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildAppNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  normalizeNotificationsFile,
  unreadNotificationCount,
} from './notifications'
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

describe('notifications', () => {
  const store = new Map<string, string>()

  beforeEach(() => {
    store.clear()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => store.set(k, String(v)),
      removeItem: (k: string) => store.delete(k),
      clear: () => store.clear(),
    })
  })

  it('normalizes changelog JSON', () => {
    const items = normalizeNotificationsFile({
      version: 1,
      items: [
        {
          id: 'a',
          kind: 'feature',
          title: 'Hello',
          body: 'World',
          publishedAt: '2025-12-02',
          href: '/?sort=posted',
        },
        { id: '', title: 'bad', body: 'x', publishedAt: 'nope' },
      ],
    })
    expect(items).toHaveLength(1)
    expect(items[0]!.id).toBe('a')
  })

  it('merges unread changelog with new tags', () => {
    const rows = buildAppNotifications({
      firstAccessDate: '2025-12-01',
      changelog: [
        {
          id: 'feat-1',
          kind: 'feature',
          title: 'Feature',
          body: 'Desc',
          publishedAt: '2025-12-02',
        },
        {
          id: 'old',
          kind: 'feature',
          title: 'Old',
          body: 'Before first visit',
          publishedAt: '2000-01-01',
        },
      ],
      tags: [tag(1, '2025-12-10')],
      tagsClearedDate: '2025-12-02',
    })
    expect(rows.some((r) => r.id === 'old')).toBe(false)
    expect(unreadNotificationCount(rows)).toBe(2)
    expect(rows.some((r) => r.kind === 'tags' && r.count === 1)).toBe(true)
  })

  it('marks changelog and tags read', () => {
    const feat = {
      id: 'feat-1',
      kind: 'feature' as const,
      title: 'Feature',
      body: 'Desc',
      publishedAt: '2025-12-02',
    }
    const rows = buildAppNotifications({
      firstAccessDate: '2025-12-01',
      changelog: [feat],
      tags: [tag(1, '2025-12-10')],
      tagsClearedDate: '2025-12-02',
    })
    const featRow = rows.find((r) => r.id === 'feat-1')
    expect(featRow).toBeTruthy()
    markNotificationRead(featRow!)
    const afterFeat = buildAppNotifications({
      firstAccessDate: '2025-12-01',
      changelog: [feat],
      tags: [tag(1, '2025-12-10')],
      tagsClearedDate: '2025-12-02',
    })
    expect(afterFeat.find((r) => r.id === 'feat-1')).toBeUndefined()
    expect(afterFeat.some((r) => r.kind === 'tags')).toBe(true)

    markAllNotificationsRead(afterFeat)
    const cleared = buildAppNotifications({
      firstAccessDate: '2025-12-01',
      changelog: [feat],
      tags: [tag(1, '2025-12-10')],
    })
    expect(cleared).toEqual([])
  })
})
