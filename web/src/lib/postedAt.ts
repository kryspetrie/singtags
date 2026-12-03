/**
 * Origin posting date helpers (`date_posted` → ISO `YYYY-MM-DD` for browse).
 */

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

/** True when value is an origin post day `YYYY-MM-DD`. */
export function isValidPostedAt(postedAt: string | null | undefined): postedAt is string {
  return typeof postedAt === 'string' && ISO_DAY.test(postedAt)
}

/** Parse origin Posted strings / ISO dates to `YYYY-MM-DD`, or null. */
export function parsePostedAt(raw: unknown): string | null {
  if (raw == null || raw === '') return null
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Treat bare years as unknown for week/day filters.
    if (raw >= 1000 && raw <= 2100) return null
  }
  const s = String(raw).trim()
  if (!s) return null
  if (ISO_DAY.test(s)) return s
  // Bare year is arrangement-ish, not a posting day.
  if (/^\d{4}$/.test(s)) return null
  const ms = Date.parse(s)
  if (!Number.isFinite(ms)) return null
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return null
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  // Date.parse of "Tue, 2 Aug 2022" is UTC midnight for that civil date in practice
  // for RFC 1123 without TZ — prefer local Y-M-D when the string has no zone.
  if (/[+-]\d{2}:?\d{2}$|Z$/i.test(s) || /gmt|utc/i.test(s)) {
    return `${y}-${m}-${day}`
  }
  const ly = d.getFullYear()
  const lm = String(d.getMonth() + 1).padStart(2, '0')
  const ld = String(d.getDate()).padStart(2, '0')
  return `${ly}-${lm}-${ld}`
}

/** UTC today as `YYYY-MM-DD`. */
export function utcTodayDateString(now = new Date()): string {
  const y = now.getUTCFullYear()
  const m = String(now.getUTCMonth() + 1).padStart(2, '0')
  const d = String(now.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** True when postedAt is strictly after sinceDate (`YYYY-MM-DD`). */
export function isPostedAfter(postedAt: string | null | undefined, sinceDate: string): boolean {
  if (!isValidPostedAt(postedAt) || !sinceDate) return false
  return postedAt > sinceDate
}

/** Month section key `YYYY-MM` for browse grouping. */
export function postedMonthKey(postedAt: string | null | undefined): string {
  if (!isValidPostedAt(postedAt)) return 'Unknown'
  return postedAt.slice(0, 7)
}

/** Year section key `YYYY` for coarse Posted browse / scrub. */
export function postedYearKey(postedAt: string | null | undefined): string {
  if (!isValidPostedAt(postedAt)) return 'Unknown'
  return postedAt.slice(0, 4)
}

/** Posted list / jump / scrub bucket size. */
export type PostedSectionGrain = 'year' | 'month'

/**
 * Prefer months when the visible set is small enough for a usable rail;
 * otherwise bucket by year (full catalog spans ~200 months).
 */
export function choosePostedSectionGrain(
  tags: ReadonlyArray<{ postedAt?: string | null }>,
  opts?: { maxMonthBuckets?: number },
): PostedSectionGrain {
  const maxMonths = opts?.maxMonthBuckets ?? 16
  const months = new Set<string>()
  const years = new Set<string>()
  if (!tags) return 'month'
  for (const t of tags) {
    const p = t.postedAt
    if (!isValidPostedAt(p)) continue
    months.add(p.slice(0, 7))
    years.add(p.slice(0, 4))
    // Early exit once we already know the rail needs years.
    if (months.size > maxMonths && years.size > 1) return 'year'
  }
  if (months.size === 0) return 'month'
  if (years.size <= 1) return 'month'
  return months.size <= maxMonths ? 'month' : 'year'
}

/** Section key for Posted browse at the chosen grain. */
export function postedSectionKey(
  postedAt: string | null | undefined,
  grain: PostedSectionGrain = 'month',
): string {
  return grain === 'year' ? postedYearKey(postedAt) : postedMonthKey(postedAt)
}

/** True when at least one tag carries a valid origin post date (index is migrated). */
export function catalogHasPostedAt(
  tags: ReadonlyArray<{ postedAt?: string | null }>,
): boolean {
  return tags.some((t) => isValidPostedAt(t.postedAt))
}

/** Normalize a tag's postedAt to ISO day or null (drops junk / bare years). */
export function normalizeTagPostedAt<T extends { postedAt?: string | null }>(tag: T): T {
  const postedAt = parsePostedAt(tag.postedAt)
  if (postedAt === (tag.postedAt ?? null)) return tag
  return { ...tag, postedAt }
}

export function normalizeTagsPostedAt<T extends { postedAt?: string | null }>(tags: T[]): T[] {
  let changed = false
  const out = tags.map((t) => {
    const n = normalizeTagPostedAt(t)
    if (n !== t) changed = true
    return n
  })
  return changed ? out : tags
}
