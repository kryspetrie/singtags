/**
 * Origin posting date helpers (`date_posted` → ISO `YYYY-MM-DD` for browse).
 */

/** Parse origin Posted strings / ISO dates to `YYYY-MM-DD`, or null. */
export function parsePostedAt(raw: unknown): string | null {
  if (raw == null || raw === '') return null
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Treat bare years as unknown for week/day filters.
    if (raw >= 1000 && raw <= 2100) return null
  }
  const s = String(raw).trim()
  if (!s) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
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
  if (!postedAt || !sinceDate) return false
  return postedAt > sinceDate
}

/** Month section key `YYYY-MM` for browse grouping. */
export function postedMonthKey(postedAt: string | null | undefined): string {
  if (!postedAt || postedAt.length < 7) return 'Unknown'
  return postedAt.slice(0, 7)
}
