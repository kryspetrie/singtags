/**
 * Tag Studio project + entity ids — thin wrappers over shared shortId helpers.
 */
import {
  isLegacyUuidLocalId,
  newPrefixedShortId,
  newShortId,
  SHORT_ID_LENGTH,
} from '../shortId'

/** @deprecated Prefer SHORT_ID_LENGTH — kept for existing Tag Studio imports/tests. */
export const TAG_ROLL_PROJECT_ID_LENGTH = SHORT_ID_LENGTH

export function newTagRollProjectId(): string {
  return newShortId()
}

/**
 * Prefixed opaque id for notes / parts / tempo / expressions.
 * Pure — no IndexedDB / offline imports.
 */
export function allocatePrefixedId(prefix: string): string {
  return newPrefixedShortId(prefix)
}

/**
 * Legacy keys from `newLocalId('tr')` → `tr_<uuid>`, or a bare UUID.
 * (`isLegacyUuidLocalId(_, 'tr')` also treats bare UUIDs as legacy.)
 */
export function isLegacyTagRollProjectId(id: string): boolean {
  return isLegacyUuidLocalId(id, 'tr')
}
