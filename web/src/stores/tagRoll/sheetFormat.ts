/** Sheet layout, engraving, and page-format actions for Tag Studio. */

import { lazyFn, type StoreDeps } from './deps'

import type {
  TagRollSheetLayout,
  TagRollViewPrefs,
} from '../../lib/tagRoll/types'

import { defaultSheetFormat } from '../../lib/tagRoll/sheetFormat'

import { projectMeasureCount } from '../../lib/tagRoll/sheetDirtyMeasures'

import { ref, type Ref } from 'vue'

import {
  effectiveSheetFormatDefault,
  sheetFormatViewKey,
  snapshotSheetFormat,
} from '../../lib/tagRoll/sheetFormatDefaults'

import { createSheetFormatEngravingActions } from './sheetFormatEngraving'
import { createSheetFormatMarksActions } from './sheetFormatMarks'
import { createSheetFormatMeasureLayoutActions } from './sheetFormatMeasureLayout'

export function createTagRollSheetFormatActions(deps: StoreDeps) {
  const current = deps.current
  const patchViewRaw = lazyFn(() => deps.patchView)
  const pushFormatHistory = lazyFn(() => deps.pushFormatHistory)
  const beginFormatGesture = lazyFn(() => deps.beginFormatGesture)
  const endFormatGesture = lazyFn(() => deps.endFormatGesture)
  const withoutHistory = lazyFn(() => deps.withoutHistory)

  /** Engraving mutations — one undo step (coalesced during format gestures). */
  function patchEngraving(patch: Partial<TagRollViewPrefs>): void {
    pushFormatHistory()
    patchViewRaw(patch)
  }

  /** Ephemeral: measures touched by note/lyric/chord/mark edits since last autofix. */
  const sheetDirtyMeasureIndices: Ref<number[]> =
    (deps.sheetDirtyMeasureIndices as Ref<number[]> | undefined) ??
    ref<number[]>([])
  deps.sheetDirtyMeasureIndices = sheetDirtyMeasureIndices

  /** Ephemeral: measures last written by autofix (NLE “auto” badge). */
  const lastAutoFixMeasureIndices: Ref<number[]> =
    (deps.lastAutoFixMeasureIndices as Ref<number[]> | undefined) ??
    ref<number[]>([])
  deps.lastAutoFixMeasureIndices = lastAutoFixMeasureIndices

  const engraving = createSheetFormatEngravingActions({
    current,
    patchEngraving,
    patchViewRaw,
  })

  const marks = createSheetFormatMarksActions({
    current,
    deps,
    patchEngraving,
    patchViewRaw,
    pushFormatHistory,
    withoutHistory,
  })

  const measureLayout = createSheetFormatMeasureLayoutActions({
    current,
    deps,
    patchEngraving,
    patchViewRaw,
    pushFormatHistory,
    withoutHistory,
    sheetDirtyMeasureIndices,
    lastAutoFixMeasureIndices,
  })

  function setSheetLayout(sheetLayout: TagRollSheetLayout): void {
    const p = current.value
    if (!p) return
    const next = sheetLayout === 'page' ? 'page' : 'continuous'
    const from = sheetFormatViewKey(p.view.sheetLayout)
    const to = sheetFormatViewKey(next)
    if (from === to) {
      patchEngraving({ sheetLayout: next })
      return
    }
    // Keep Continuous and Page Format settings independent — one undo step.
    // Chord visibility is document-level (same marks in Continuous, Page, Print).
    const chordVisibility = {
      sheetShowSketchChords: p.view.sheetShowSketchChords === true,
      sheetShowDetectedChords: p.view.sheetShowDetectedChords === true,
      sheetChordMarkStyle: p.view.sheetChordMarkStyle,
      sheetChordLabelMode: p.view.sheetChordLabelMode,
    }
    beginFormatGesture()
    try {
      const byLayout = {
        continuous: p.view.sheetFormatByLayout?.continuous,
        page: p.view.sheetFormatByLayout?.page,
        [from]: { ...snapshotSheetFormat(p.view) },
      }
      const stashed = byLayout[to]
      const incoming = stashed
        ? snapshotSheetFormat({
            ...defaultSheetFormat(),
            ...stashed,
          } as typeof p.view)
        : effectiveSheetFormatDefault(to)
      // Already checkpointed by beginFormatGesture; apply without a second push.
      withoutHistory(() => {
        patchViewRaw({
          sheetLayout: next,
          sheetFormatByLayout: byLayout,
          ...incoming,
          ...chordVisibility,
        })
      })
      // New layout → re-scope autofix over the whole chart when auto is on.
      if (p.view.sheetAutoFixOverlaps) {
        const n = projectMeasureCount(current.value ?? p)
        measureLayout.markSheetMeasuresDirty(
          Array.from({ length: n }, (_, i) => i),
        )
      }
    } finally {
      endFormatGesture()
    }
  }

  const actions = {
    ...engraving,
    ...marks,
    ...measureLayout,
    setSheetLayout,
    lastAutoFixMeasureIndices,
  }
  Object.assign(deps, actions)

  function bindWatches(): void {}

  return { actions, bindWatches }
}
