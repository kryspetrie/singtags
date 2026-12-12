/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest'
import {
  catalogImportResultMessage,
  tagSummariesToCatalogDrafts,
  tagSummaryToCatalogDraft,
} from './catalogImport'

describe('catalogImport', () => {
  it('maps a catalog summary to a draft with isTag fields', () => {
    const draft = tagSummaryToCatalogDraft({
      id: 42,
      title: ' Sweet Adeline ',
      altTitle: 'Adeline',
      arranger: 'Connett',
      key: 'Bb Major',
      writKey: null,
      type: 'TTBB',
    })
    expect(draft).toEqual({
      tagId: 42,
      title: 'Sweet Adeline',
      arranger: 'Connett',
      key: 'Bb Major',
      altTitles: ['Adeline'],
      voicing: 'TTBB',
      parts: {},
    })
  })

  it('returns null for untitled tags', () => {
    expect(
      tagSummaryToCatalogDraft({
        id: 1,
        title: '  ',
        arranger: null,
        key: null,
        type: null,
      }),
    ).toBeNull()
  })

  it('batch-maps summaries and formats import messages', () => {
    const drafts = tagSummariesToCatalogDrafts([
      {
        id: 1,
        title: 'One',
        arranger: null,
        key: null,
        type: null,
      },
      {
        id: 2,
        title: null,
        arranger: null,
        key: null,
        type: null,
      },
    ])
    expect(drafts).toHaveLength(1)
    expect(drafts[0]!.tagId).toBe(1)
    expect(catalogImportResultMessage({ added: 2, skipped: 0, duplicates: 1 })).toBe(
      'Added 2 tags to Sing Together · 1 already in repertoire',
    )
    expect(catalogImportResultMessage({ added: 0, skipped: 0, duplicates: 0 })).toBe(
      'No tags to add',
    )
  })
})
