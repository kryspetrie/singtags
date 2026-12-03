/**
 * Shared local short ids (nanoid) for URL documents + prefixed entity keys.
 * Local-only — length favors typability over global uniqueness.
 */
import { customAlphabet } from 'nanoid'

/** Alphanumeric only — easier to type/read in `/tag-studio/:id`, `/recorder/:id`, etc. */
const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'

/** ~10 chars ≈ 60 bits — fine for a handful of local documents. */
export const SHORT_ID_LENGTH = 10

const gen = customAlphabet(alphabet, SHORT_ID_LENGTH)

/** Bare nanoid for URL-facing documents (projects, sessions, library entries). */
export function newShortId(): string {
  return gen()
}

/** Prefixed opaque id for typed entities (takes, assets, notes, …). */
export function newPrefixedShortId(prefix: string): string {
  const p = prefix.trim() || 'id'
  return `${p}_${gen()}`
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Legacy keys from older `newLocalId` / UUID generators:
 * bare UUID, or `prefix_<uuid>`.
 */
export function isLegacyUuidLocalId(id: string, prefix?: string): boolean {
  const s = id.trim()
  if (!s) return false
  if (UUID_RE.test(s)) return true
  if (prefix) {
    const head = `${prefix}_`
    return s.startsWith(head) && UUID_RE.test(s.slice(head.length))
  }
  const us = s.indexOf('_')
  if (us <= 0) return false
  return UUID_RE.test(s.slice(us + 1))
}
