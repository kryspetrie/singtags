/**
 * "New tags" baseline: first website access, cleared when the user opens New.
 * Counts tags with origin postedAt strictly after the cleared date.
 */

import { isPostedAfter, utcTodayDateString } from './postedAt'
import type { TagSummary } from '../types/tag'

const STORAGE_KEY = 'singtags.catalogNew.v1'

export type CatalogNewState = {
  /** First time this browser opened the site (YYYY-MM-DD). */
  firstAccessDate: string
  /** Last time the user opened the New view (YYYY-MM-DD). */
  clearedDate: string
}

function readRaw(): CatalogNewState | null {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<CatalogNewState>
    if (
      typeof parsed.firstAccessDate === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(parsed.firstAccessDate) &&
      typeof parsed.clearedDate === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(parsed.clearedDate)
    ) {
      return {
        firstAccessDate: parsed.firstAccessDate,
        clearedDate: parsed.clearedDate,
      }
    }
  } catch {
    /* ignore */
  }
  return null
}

function write(state: CatalogNewState): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    /* ignore */
  }
}

/** Ensure first-access baseline exists; returns current state. */
export function ensureCatalogNewState(now = new Date()): CatalogNewState {
  const existing = readRaw()
  if (existing) return existing
  const today = utcTodayDateString(now)
  const fresh: CatalogNewState = { firstAccessDate: today, clearedDate: today }
  write(fresh)
  return fresh
}

export function getCatalogNewClearedDate(now = new Date()): string {
  return ensureCatalogNewState(now).clearedDate
}

/** Mark New as seen through today (UTC). */
export function markCatalogNewCleared(now = new Date()): CatalogNewState {
  const cur = ensureCatalogNewState(now)
  const today = utcTodayDateString(now)
  const next: CatalogNewState = { ...cur, clearedDate: today }
  write(next)
  return next
}

/** Tags posted strictly after the user's cleared date. */
export function countNewPostedTags(tags: TagSummary[], sinceDate?: string): number {
  const since = sinceDate ?? getCatalogNewClearedDate()
  let n = 0
  for (const t of tags) {
    if (isPostedAfter(t.postedAt, since)) n++
  }
  return n
}

export function filterNewPostedTags(tags: TagSummary[], sinceDate?: string): TagSummary[] {
  const since = sinceDate ?? getCatalogNewClearedDate()
  return tags.filter((t) => isPostedAfter(t.postedAt, since))
}
