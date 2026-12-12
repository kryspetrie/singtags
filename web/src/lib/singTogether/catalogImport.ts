/**
 * Map SingTags catalog summaries into Sing Together repertoire drafts.
 */
import type { TagSummary } from '../../types/tag'
import { parseVoicing } from './normalize'
import {
  normalizeAltTitles,
  type Confidence,
  type Voicing,
} from './types'

/** One catalog tag drafted for import into Sing Together. */
export type CatalogImportDraft = {
  tagId: number
  title: string
  arranger: string
  key?: string
  altTitles?: string[]
  voicing?: Voicing
  parts: Record<string, Confidence>
}

/** Catalog fields used as source of truth while `tagId` is linked. */
export type CatalogSourceFields = {
  title: string
  arranger: string
  key?: string | null
  altTitle?: string | null
}

/**
 * Build an import draft from a catalog summary.
 * Returns null when the tag has no usable title.
 */
export function tagSummaryToCatalogDraft(
  tag: Pick<TagSummary, 'id' | 'title' | 'altTitle' | 'arranger' | 'key' | 'writKey' | 'type'>,
  parts: Record<string, Confidence> = {},
): CatalogImportDraft | null {
  const tagId = Math.floor(Number(tag.id))
  const title = typeof tag.title === 'string' ? tag.title.trim() : ''
  if (!(tagId > 0) || !title) return null
  const alt = typeof tag.altTitle === 'string' ? tag.altTitle.trim() : ''
  const keyRaw =
    (typeof tag.writKey === 'string' && tag.writKey.trim()) ||
    (typeof tag.key === 'string' && tag.key.trim()) ||
    ''
  return {
    tagId,
    title,
    arranger: typeof tag.arranger === 'string' ? tag.arranger.trim() : '',
    key: keyRaw || undefined,
    altTitles: normalizeAltTitles(alt || undefined),
    voicing: parseVoicing(tag.type),
    parts: { ...parts },
  }
}

/** Summaries → drafts (skips untitled / invalid ids). */
export function tagSummariesToCatalogDrafts(
  tags: readonly Pick<
    TagSummary,
    'id' | 'title' | 'altTitle' | 'arranger' | 'key' | 'writKey' | 'type'
  >[],
): CatalogImportDraft[] {
  const out: CatalogImportDraft[] = []
  for (const tag of tags) {
    const draft = tagSummaryToCatalogDraft(tag)
    if (draft) out.push(draft)
  }
  return out
}

/** Snackbar copy after `importFromCatalog`. */
export function catalogImportResultMessage(result: {
  added: number
  skipped: number
  duplicates: number
}): string {
  const parts: string[] = []
  if (result.added > 0) {
    parts.push(
      `Added ${result.added} tag${result.added === 1 ? '' : 's'} to Sing Together`,
    )
  }
  if (result.duplicates > 0) {
    parts.push(
      `${result.duplicates} already in repertoire`,
    )
  }
  if (result.skipped > 0) {
    parts.push(`${result.skipped} skipped`)
  }
  if (!parts.length) return 'No tags to add'
  return parts.join(' · ')
}
