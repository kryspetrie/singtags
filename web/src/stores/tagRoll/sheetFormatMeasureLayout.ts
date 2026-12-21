/** Measure-layout, dirty-tracking, and autofix actions for sheet format. */

import type { TagRollViewPrefs } from '../../lib/tagRoll/types'
import { TAG_ROLL_PPQ } from '../../lib/tagRoll/types'

import {
  autoSpaceSheetMarks as runAutoSpaceSheetMarks,
  averageProposedMeasureLiftPx,
  promoteUniformMeasureLiftsToGlobal,
  proposeSheetGlobalBaselineFromPressure,
  proposeSheetMeasureOverlapFixes,
  sheetMeasureFixPatchesChanged,
  type SheetOverlapBox,
} from '../../lib/tagRoll/sheetAutoSpace'

import {
  measureIndicesForTickRange,
  mergeMeasureIndexSets,
  projectMeasureCount,
  sheetAutoFixScope,
} from '../../lib/tagRoll/sheetDirtyMeasures'

import {
  alignSheetMeasureLayoutField,
  matchSheetMeasureLayoutToFirst,
  normalizeSheetMeasureLayout,
  type SheetMeasureLayoutPatch,
} from '../../lib/tagRoll/sheetMarkLayout'

import { clearSheetCustomizationsInMeasures as clearCustomizationsInMeasures } from '../../lib/tagRoll/sheetMeasureCustomizations'
import { collectSheetChordMarkSpans } from '../../lib/tagRoll/sheetChordMarks'
import type { SheetChordDetectSegment } from '../../lib/tagRoll/sheetChordMarks'
import { measureTicks } from '../../lib/tagRoll/tempoMap'

import type { Ref } from 'vue'
import type { StoreDeps } from './deps'

export type SheetFormatMeasureLayoutCtx = {
  current: StoreDeps['current']
  deps: StoreDeps
  patchEngraving: (patch: Partial<TagRollViewPrefs>) => void
  patchViewRaw: (patch: Partial<TagRollViewPrefs>) => void
  pushFormatHistory: () => void
  withoutHistory: (fn: () => void) => void
  sheetDirtyMeasureIndices: Ref<number[]>
  lastAutoFixMeasureIndices: Ref<number[]>
}

export function createSheetFormatMeasureLayoutActions(ctx: SheetFormatMeasureLayoutCtx) {
  const {
    current,
    deps,
    patchEngraving,
    patchViewRaw,
    pushFormatHistory,
    withoutHistory,
    sheetDirtyMeasureIndices,
    lastAutoFixMeasureIndices,
  } = ctx

  function peekSheetDirtyMeasures(): number[] {
    return [...sheetDirtyMeasureIndices.value]
  }
  
  function peekLastAutoFixMeasures(): number[] {
    return [...lastAutoFixMeasureIndices.value]
  }
  
  function clearSheetDirtyMeasures(): void {
    sheetDirtyMeasureIndices.value = []
  }
  
  function markSheetMeasuresDirty(indices: readonly number[]): void {
    if (!indices.length) return
    sheetDirtyMeasureIndices.value = mergeMeasureIndexSets(
      sheetDirtyMeasureIndices.value,
      indices,
    )
  }
  
  function markSheetMeasuresDirtyFromTickRange(
    startTick: number,
    endTick: number,
  ): void {
    const p = current.value
    if (!p) return
    markSheetMeasuresDirty(
      measureIndicesForTickRange(
        startTick,
        endTick,
        p.timeSignature,
        p.ppq ?? TAG_ROLL_PPQ,
        {
          neighborPad: 1,
          measureCount: projectMeasureCount(p),
        },
      ),
    )
  }
  
  function autoSpaceSheetMarks(): void {
    const p = current.value
    if (!p) return
    const next = runAutoSpaceSheetMarks(p.view)
    patchEngraving(next)
  }
  
  function forgetAutoFixBadge(indices: readonly number[]): void {
    if (!indices.length || !lastAutoFixMeasureIndices.value.length) return
    const drop = new Set(indices)
    lastAutoFixMeasureIndices.value = lastAutoFixMeasureIndices.value.filter(
      (i) => !drop.has(i),
    )
  }
  
  function setSheetMeasureLayout(
    measureIndex: number,
    patch: SheetMeasureLayoutPatch | null,
  ): void {
    const p = current.value
    if (!p) return
    const next = { ...(p.view.sheetMeasureLayout ?? {}) }
    if (!patch || !Object.keys(patch).length) {
      delete next[measureIndex]
    } else {
      next[measureIndex] = {
        ...(next[measureIndex] ?? {}),
        ...patch,
      }
      const cleaned = normalizeSheetMeasureLayout({ [measureIndex]: next[measureIndex] })
      if (cleaned[measureIndex]) next[measureIndex] = cleaned[measureIndex]!
      else delete next[measureIndex]
    }
    forgetAutoFixBadge([measureIndex])
    patchEngraving({ sheetMeasureLayout: next })
  }
  
  function clearSheetMeasureLayout(measureIndex: number): void {
    setSheetMeasureLayout(measureIndex, null)
  }
  
  /** Measure 0 only — pickup / anacrusis (start engraving at first sounding note). */
  function setSheetFirstMeasurePickup(on: boolean): void {
    const p = current.value
    if (!p) return
    const next = { ...(p.view.sheetMeasureLayout ?? {}) }
    const prev = { ...(next[0] ?? {}) }
    if (on) prev.pickup = true
    else delete prev.pickup
    const cleaned = normalizeSheetMeasureLayout({ 0: prev })
    if (cleaned[0]) next[0] = cleaned[0]!
    else delete next[0]
    forgetAutoFixBadge([0])
    patchEngraving({ sheetMeasureLayout: next })
  }
  
  function setSheetMeasureLayoutMany(
    indices: readonly number[],
    patch: SheetMeasureLayoutPatch,
  ): void {
    const p = current.value
    if (!p || !indices.length) return
    const next = { ...(p.view.sheetMeasureLayout ?? {}) }
    for (const measureIndex of indices) {
      if (!Number.isInteger(measureIndex) || measureIndex < 0) continue
      next[measureIndex] = {
        ...(next[measureIndex] ?? {}),
        ...patch,
      }
      const cleaned = normalizeSheetMeasureLayout({
        [measureIndex]: next[measureIndex],
      })
      if (cleaned[measureIndex]) next[measureIndex] = cleaned[measureIndex]!
      else delete next[measureIndex]
    }
    forgetAutoFixBadge(indices)
    patchEngraving({ sheetMeasureLayout: next })
  }
  
  function clearSheetMeasureLayoutMany(indices: readonly number[]): void {
    const p = current.value
    if (!p || !indices.length) return
    const next = { ...(p.view.sheetMeasureLayout ?? {}) }
    for (const measureIndex of indices) {
      delete next[measureIndex]
    }
    forgetAutoFixBadge(indices)
    patchEngraving({ sheetMeasureLayout: next })
  }
  
  /**
   * Clear measure-layout patches and mark/lyric/rest/expr overrides whose
   * home measure is in `indices` (Layout lane delete / Clear section).
   */
  function clearSheetCustomizationsInMeasures(
    indices: readonly number[],
    opts?: { detectSegments?: readonly SheetChordDetectSegment[] },
  ): void {
    const p = current.value
    if (!p || !indices.length) return
    const mLen = measureTicks(p.timeSignature, p.ppq)
    const chordSpans = collectSheetChordMarkSpans(p, opts?.detectSegments, {
      forceInclude: true,
    }).map((s) => ({ id: s.id, startTick: s.startTick, variant: s.variant }))
    const cleared = clearCustomizationsInMeasures(
      {
        measureLen: mLen,
        view: p.view,
        chordSpans,
        notes: p.notes,
        tempoMarkers: p.tempoMarkers,
        expressions: p.expressions,
      },
      indices,
    )
    forgetAutoFixBadge(indices)
    pushFormatHistory()
    withoutHistory(() => {
      patchViewRaw({
        sheetMeasureLayout: cleared.sheetMeasureLayout,
        sheetChordMarkLayout: cleared.sheetChordMarkLayout,
        sheetLyricMarkLayout: cleared.sheetLyricMarkLayout,
        sheetRestLayout: cleared.sheetRestLayout,
      })
      deps.patchProject?.({
        tempoMarkers: cleared.tempoMarkers,
        expressions: cleared.expressions,
      })
    })
  }
  
  function resetSheetMeasureLayoutAll(): void {
    const p = current.value
    if (!p) return
    lastAutoFixMeasureIndices.value = []
    patchEngraving({ sheetMeasureLayout: {} })
  }
  
  /** Replace the full per-measure layout map (stretch / move / block paste). */
  function replaceSheetMeasureLayout(
    map: Record<number, SheetMeasureLayoutPatch>,
  ): void {
    const p = current.value
    if (!p) return
    lastAutoFixMeasureIndices.value = []
    patchEngraving({ sheetMeasureLayout: normalizeSheetMeasureLayout(map) })
  }
  
  function alignSheetMeasureLayoutY(
    indices: readonly number[],
    field: 'chordOffsetY' | 'exprOffsetY',
    mode: 'first' | 'median' = 'first',
  ): void {
    const p = current.value
    if (!p || !indices.length) return
    patchEngraving({
      sheetMeasureLayout: alignSheetMeasureLayoutField(
        p.view.sheetMeasureLayout,
        indices,
        field,
        mode,
      ),
    })
  }
  
  function matchSheetMeasureLayoutSelection(indices: readonly number[]): void {
    const p = current.value
    if (!p || indices.length < 2) return
    patchEngraving({
      sheetMeasureLayout: matchSheetMeasureLayoutToFirst(
        p.view.sheetMeasureLayout,
        indices,
      ),
    })
  }
  
  function setSheetAutoFixOverlaps(on: boolean): void {
    if (!on) clearSheetDirtyMeasures()
    patchEngraving({ sheetAutoFixOverlaps: !!on })
  }
  
  /**
   * One geometric pass: optional mild global baseline, then Chord/Expr Y lifts
   * scoped to dirty ∪ trouble (or explicit onlyMeasures).
   */
  function autoFixSheetMeasureOverlaps(
    boxes: readonly SheetOverlapBox[],
    opts?: {
      onlyMeasures?: readonly number[]
      troubleMeasures?: readonly number[]
      /** Default true. Applies mild nudge toward recommended spacing under pressure. */
      allowGlobalBaseline?: boolean
      /**
       * When true (auto episode), skip per-call history pushes — caller wraps
       * beginFormatGesture / endFormatGesture once for the whole episode.
       */
      deferHistory?: boolean
    },
  ): {
    changed: boolean
    globalApplied: boolean
    measurePatchCount: number
    measureIndices: number[]
  } {
    const empty = {
      changed: false,
      globalApplied: false,
      measurePatchCount: 0,
      measureIndices: [] as number[],
    }
    const p = current.value
    if (!p || !boxes.length) {
      clearSheetDirtyMeasures()
      return empty
    }
  
    const dirty = peekSheetDirtyMeasures()
    const trouble = opts?.troubleMeasures ?? []
    const scope = sheetAutoFixScope({
      dirty,
      trouble,
      onlyMeasures: opts?.onlyMeasures,
    })
  
    const proposed = proposeSheetMeasureOverlapFixes(
      boxes,
      p.view.sheetMeasureLayout,
      { onlyMeasures: scope.length ? scope : undefined },
    )
    const avgLift = averageProposedMeasureLiftPx(
      p.view.sheetMeasureLayout,
      proposed,
    )
    const measureCount = projectMeasureCount(p)
    const apply = (patch: Partial<TagRollViewPrefs>) => {
      if (opts?.deferHistory) {
        withoutHistory(() => patchViewRaw(patch))
      } else {
        patchEngraving(patch)
      }
    }
  
    // Prefer folding repeated per-bar lifts into globals before mild climb.
    if (opts?.allowGlobalBaseline !== false) {
      const promoted = promoteUniformMeasureLiftsToGlobal(
        p.view,
        proposed,
        p.view.sheetMeasureLayout,
      )
      if (promoted) {
        const patch: Partial<TagRollViewPrefs> = { ...promoted.global }
        if (Object.keys(promoted.remaining).length) {
          patch.sheetMeasureLayout = {
            ...(p.view.sheetMeasureLayout ?? {}),
            ...promoted.remaining,
          }
        } else if (Object.keys(proposed).length) {
          // Drop absorbed measure keys from the map.
          const next = { ...(p.view.sheetMeasureLayout ?? {}) }
          for (const mi of promoted.measureIndices) {
            if (!promoted.remaining[mi]) delete next[mi]
          }
          patch.sheetMeasureLayout = next
        }
        const indices = promoted.measureIndices
        lastAutoFixMeasureIndices.value = indices
        markSheetMeasuresDirty(scope.length ? scope : indices)
        apply(patch)
        return {
          changed: true,
          globalApplied: true,
          measurePatchCount: Object.keys(promoted.remaining).length,
          measureIndices: indices,
        }
      }
  
      const mild = proposeSheetGlobalBaselineFromPressure(p.view, {
        troubleCount: trouble.length || Object.keys(proposed).length,
        measureCount,
        averageLiftPx: avgLift,
      })
      if (mild) {
        // Keep scope dirty so a second pass can apply measure patches on fresh boxes.
        markSheetMeasuresDirty(scope.length ? scope : Object.keys(proposed).map(Number))
        apply(mild)
        return {
          changed: true,
          globalApplied: true,
          measurePatchCount: 0,
          measureIndices: scope.length ? scope : Object.keys(proposed).map(Number),
        }
      }
    }
  
    if (!sheetMeasureFixPatchesChanged(p.view.sheetMeasureLayout, proposed)) {
      clearSheetDirtyMeasures()
      return empty
    }
    const next = { ...(p.view.sheetMeasureLayout ?? {}) }
    const indices: number[] = []
    for (const [k, patch] of Object.entries(proposed)) {
      const mi = Number(k)
      next[mi] = patch
      indices.push(mi)
    }
    lastAutoFixMeasureIndices.value = indices
    apply({ sheetMeasureLayout: next })
    clearSheetDirtyMeasures()
    return {
      changed: true,
      globalApplied: false,
      measurePatchCount: indices.length,
      measureIndices: indices,
    }
  }

  return {
    peekSheetDirtyMeasures,
    peekLastAutoFixMeasures,
    clearSheetDirtyMeasures,
    markSheetMeasuresDirty,
    markSheetMeasuresDirtyFromTickRange,
    autoSpaceSheetMarks,
    forgetAutoFixBadge,
    setSheetMeasureLayout,
    clearSheetMeasureLayout,
    setSheetFirstMeasurePickup,
    setSheetMeasureLayoutMany,
    clearSheetMeasureLayoutMany,
    clearSheetCustomizationsInMeasures,
    resetSheetMeasureLayoutAll,
    replaceSheetMeasureLayout,
    alignSheetMeasureLayoutY,
    matchSheetMeasureLayoutSelection,
    setSheetAutoFixOverlaps,
    autoFixSheetMeasureOverlaps,
  }
}
