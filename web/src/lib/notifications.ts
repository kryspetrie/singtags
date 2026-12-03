/**
 * In-app notifications: deploy changelog (`/notifications.json`) + live “new tags”.
 */

import {
  countNewPostedTags,
  ensureCatalogNewState,
  getCatalogNewClearedDate,
  markCatalogNewCleared,
} from './catalogNew'
import type { TagSummary } from '../types/tag'

export type NotificationKind = 'feature' | 'fix' | 'note' | 'tags'

/** Static entry shipped in `public/notifications.json` (website deploys). */
export type ChangelogNotification = {
  id: string
  kind: Exclude<NotificationKind, 'tags'>
  title: string
  body: string
  /** ISO date `YYYY-MM-DD` (sort / display). */
  publishedAt: string
  /** Optional in-app path or absolute URL. */
  href?: string
}

export type NotificationsFile = {
  version: number
  items: ChangelogNotification[]
}

/** Unified row for the notifications panel. */
export type AppNotification = {
  id: string
  kind: NotificationKind
  title: string
  body: string
  publishedAt: string
  href?: string
  /** Live count for `kind: 'tags'`. */
  count?: number
  unread: boolean
}

const SEEN_KEY = 'singtags.notifications.seen.v1'
export const NEW_TAGS_NOTIFICATION_ID = 'new-tags'

type SeenState = {
  /** Changelog ids the user has opened/dismissed. */
  seenIds: string[]
}

function readSeen(): SeenState {
  if (typeof localStorage === 'undefined') return { seenIds: [] }
  try {
    const raw = localStorage.getItem(SEEN_KEY)
    if (!raw) return { seenIds: [] }
    const parsed = JSON.parse(raw) as Partial<SeenState>
    const ids = Array.isArray(parsed.seenIds)
      ? parsed.seenIds.filter((x): x is string => typeof x === 'string' && x.length > 0)
      : []
    return { seenIds: [...new Set(ids)] }
  } catch {
    return { seenIds: [] }
  }
}

function writeSeen(state: SeenState): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify({ seenIds: state.seenIds.slice(-200) }))
  } catch {
    /* ignore */
  }
}

export function isChangelogSeen(id: string): boolean {
  return readSeen().seenIds.includes(id)
}

export function markChangelogSeen(id: string): void {
  const cur = readSeen()
  if (cur.seenIds.includes(id)) return
  writeSeen({ seenIds: [...cur.seenIds, id] })
}

export function markAllChangelogSeen(ids: string[]): void {
  const cur = readSeen()
  const next = new Set(cur.seenIds)
  for (const id of ids) next.add(id)
  writeSeen({ seenIds: [...next] })
}

/** Normalize / validate notifications.json payload. */
export function normalizeNotificationsFile(raw: unknown): ChangelogNotification[] {
  if (!raw || typeof raw !== 'object') return []
  const items = (raw as NotificationsFile).items
  if (!Array.isArray(items)) return []
  const out: ChangelogNotification[] = []
  for (const row of items) {
    if (!row || typeof row !== 'object') continue
    const id = typeof row.id === 'string' ? row.id.trim() : ''
    const title = typeof row.title === 'string' ? row.title.trim() : ''
    const body = typeof row.body === 'string' ? row.body.trim() : ''
    const publishedAt = typeof row.publishedAt === 'string' ? row.publishedAt.trim() : ''
    if (!id || !title || !/^\d{4}-\d{2}-\d{2}$/.test(publishedAt)) continue
    const kindRaw = typeof row.kind === 'string' ? row.kind : 'feature'
    const kind: ChangelogNotification['kind'] =
      kindRaw === 'fix' || kindRaw === 'note' || kindRaw === 'feature' ? kindRaw : 'feature'
    const href = typeof row.href === 'string' && row.href.trim() ? row.href.trim() : undefined
    out.push({ id, kind, title, body, publishedAt, href })
  }
  return out
}

export async function fetchChangelogNotifications(
  signal?: AbortSignal,
): Promise<ChangelogNotification[]> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}notifications.json`, {
      signal,
      cache: 'no-cache',
    })
    if (!res.ok) return []
    return normalizeNotificationsFile(await res.json())
  } catch {
    return []
  }
}

/** Build inbox rows: unread changelog first, then new-tags when count > 0. */
export function buildAppNotifications(opts: {
  changelog: ChangelogNotification[]
  tags: TagSummary[]
  tagsClearedDate?: string
  /** Override first-visit floor (tests). */
  firstAccessDate?: string
}): AppNotification[] {
  const access = ensureCatalogNewState()
  const firstAccess = opts.firstAccessDate ?? access.firstAccessDate
  const cleared = opts.tagsClearedDate ?? getCatalogNewClearedDate()
  const newTagCount = countNewPostedTags(opts.tags, cleared)
  const seen = new Set(readSeen().seenIds)
  // Only surface changelog published on/after this browser's first visit.
  const changelog = opts.changelog.filter((c) => c.publishedAt >= firstAccess)

  // Inbox is unread-only: marking read / dismiss removes the row from the panel.
  const rows: AppNotification[] = changelog
    .filter((c) => !seen.has(c.id))
    .map((c) => ({
      id: c.id,
      kind: c.kind,
      title: c.title,
      body: c.body,
      publishedAt: c.publishedAt,
      href: c.href,
      unread: true,
    }))

  if (newTagCount > 0) {
    rows.push({
      id: NEW_TAGS_NOTIFICATION_ID,
      kind: 'tags',
      title: `${newTagCount} new tag${newTagCount === 1 ? '' : 's'}`,
      body: 'Posted on barbershoptags.com since you last checked.',
      publishedAt: cleared,
      href: `/?sort=posted&psince=${encodeURIComponent(cleared)}`,
      count: newTagCount,
      unread: true,
    })
  }

  rows.sort((a, b) => {
    if (a.unread !== b.unread) return a.unread ? -1 : 1
    return b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id)
  })
  return rows
}

export function unreadNotificationCount(rows: AppNotification[]): number {
  return rows.reduce((n, r) => n + (r.unread ? 1 : 0), 0)
}

/** Mark a row read; for tags, also advance the catalog-new cleared date. */
export function markNotificationRead(row: AppNotification): { tagsSince?: string } {
  if (row.kind === 'tags') {
    const since = getCatalogNewClearedDate()
    markCatalogNewCleared()
    return { tagsSince: since }
  }
  markChangelogSeen(row.id)
  return {}
}

export function markAllNotificationsRead(rows: AppNotification[]): void {
  const changelogIds = rows.filter((r) => r.kind !== 'tags').map((r) => r.id)
  markAllChangelogSeen(changelogIds)
  if (rows.some((r) => r.kind === 'tags' && r.unread)) {
    markCatalogNewCleared()
  }
}
