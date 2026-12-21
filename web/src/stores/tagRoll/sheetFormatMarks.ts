/** Per-mark nudge/clear/reset actions for sheet format. */

import type { TagRollViewPrefs } from '../../lib/tagRoll/types'

import {
  normalizeSheetMarkLayoutOffset,
  patchChordMarkLayoutMap,
  patchLyricMarkLayoutMap,
  type SheetMarkLayoutOffset,
} from '../../lib/tagRoll/sheetMarkLayout'

import type { SheetMarkSel } from '../../lib/tagRoll/sheetMarkLayoutApi'
import {
  nudgeRestLayoutDegree,
  patchRestLayoutDegree,
} from '../../lib/tagRoll/sheetRestMarks'

import type { StoreDeps } from './deps'

export type SheetFormatMarksCtx = {
  current: StoreDeps['current']
  deps: StoreDeps
  patchEngraving: (patch: Partial<TagRollViewPrefs>) => void
  patchViewRaw: (patch: Partial<TagRollViewPrefs>) => void
  pushFormatHistory: () => void
  withoutHistory: (fn: () => void) => void
}

export function createSheetFormatMarksActions(ctx: SheetFormatMarksCtx) {
  const { current, deps, patchEngraving, patchViewRaw, pushFormatHistory, withoutHistory } = ctx

  function nudgeSheetChordMarkLayout(
    id: string,
    fallbackKey: string,
    delta: SheetMarkLayoutOffset,
  ): void {
    const p = current.value
    if (!p) return
    patchEngraving({
      sheetChordMarkLayout: patchChordMarkLayoutMap(
        p.view.sheetChordMarkLayout,
        id,
        fallbackKey,
        delta,
      ),
    })
  }
  
  function nudgeSheetLyricMarkLayout(
    noteId: string,
    fallbackKey: string,
    delta: SheetMarkLayoutOffset,
  ): void {
    const p = current.value
    if (!p) return
    patchEngraving({
      sheetLyricMarkLayout: patchLyricMarkLayoutMap(
        p.view.sheetLyricMarkLayout,
        noteId,
        fallbackKey,
        delta,
      ),
    })
  }
  
  function clearSheetLyricMarkLayout(noteId: string, fallbackKey: string): void {
    const p = current.value
    if (!p) return
    const next = { ...(p.view.sheetLyricMarkLayout ?? {}) }
    delete next[noteId]
    if (fallbackKey !== noteId) delete next[fallbackKey]
    patchEngraving({ sheetLyricMarkLayout: next })
  }
  
  function nudgeSheetRestLayout(
    restKey: string,
    baseDegree: number,
    degreeDelta: number,
  ): void {
    const p = current.value
    if (!p || !degreeDelta) return
    patchEngraving({
      sheetRestLayout: nudgeRestLayoutDegree(
        p.view.sheetRestLayout,
        restKey,
        baseDegree,
        degreeDelta,
      ),
    })
  }
  
  function clearSheetRestLayout(restKey: string): void {
    const p = current.value
    if (!p) return
    patchEngraving({
      sheetRestLayout: patchRestLayoutDegree(p.view.sheetRestLayout, restKey, null),
    })
  }
  
  function nudgeSheetExprMarkLayout(
    kind: 'expr' | 'tempo',
    id: string,
    delta: SheetMarkLayoutOffset,
  ): void {
    const p = current.value
    if (!p) return
    pushFormatHistory()
    if (kind === 'tempo') {
      const m = p.tempoMarkers.find((x: { id: string }) => x.id === id)
      if (!m) return
      const layout = normalizeSheetMarkLayoutOffset({
        dx: (m.layout?.dx ?? 0) + (delta.dx ?? 0),
        dy: (m.layout?.dy ?? 0) + (delta.dy ?? 0),
      })
      withoutHistory(() => {
        deps.updateTempoMarker?.(id, { layout }, { history: false })
      })
      return
    }
    const ex = p.expressions.find((x: { id: string }) => x.id === id)
    if (!ex) return
    const layout = normalizeSheetMarkLayoutOffset({
      dx: (ex.layout?.dx ?? 0) + (delta.dx ?? 0),
      dy: (ex.layout?.dy ?? 0) + (delta.dy ?? 0),
    })
    withoutHistory(() => {
      deps.updateExpression?.(id, { layout }, { history: false })
    })
  }
  
  function clearTempoAndExprLayouts(): void {
    const p = current.value
    if (!p || !deps.patchProject) return
    deps.patchProject({
      tempoMarkers: p.tempoMarkers.map((m: { layout?: unknown }) => {
        const { layout: _l, ...rest } = m as { layout?: unknown }
        return rest
      }),
      expressions: p.expressions.map((e: { layout?: unknown }) => {
        const { layout: _l, ...rest } = e as { layout?: unknown }
        return rest
      }),
    })
  }
  
  function resetSheetMarkOffsets(): void {
    const p = current.value
    if (!p) return
    pushFormatHistory()
    withoutHistory(() => {
      patchViewRaw({
        sheetChordOffsetY: 0,
        sheetExprOffsetY: 0,
        sheetChordGap: 1,
        sheetRampBandScale: 1,
        sheetChordMarkLayout: {},
        sheetLyricMarkLayout: {},
        sheetRestLayout: {},
      })
      clearTempoAndExprLayouts()
    })
  }
  
  /**
   * Clear all mark + measure-section layout overrides (global band lifts,
   * per-mark dx/dy, lyric syllable nudges, rest degrees, and sheetMeasureLayout).
   * Does not touch per-part lyric lane offsets or Format engraving defaults.
   */
  function resetSheetLayoutOverrides(): void {
    const p = current.value
    if (!p) return
    pushFormatHistory()
    withoutHistory(() => {
      patchViewRaw({
        sheetChordOffsetY: 0,
        sheetExprOffsetY: 0,
        sheetChordGap: 1,
        sheetRampBandScale: 1,
        sheetChordMarkLayout: {},
        sheetLyricMarkLayout: {},
        sheetRestLayout: {},
        sheetMeasureLayout: {},
      })
      clearTempoAndExprLayouts()
    })
  }

  function resetSheetChordMarkOffsets(): void {
    const p = current.value
    if (!p) return
    patchEngraving({ sheetChordMarkLayout: {} })
  }

  function resetSheetLyricMarkOffsets(): void {
    const p = current.value
    if (!p) return
    patchEngraving({ sheetLyricMarkLayout: {} })
  }

  function resetSheetRestLayouts(): void {
    const p = current.value
    if (!p) return
    patchEngraving({ sheetRestLayout: {} })
  }

  function resetSheetExprMarkLayouts(): void {
    const p = current.value
    if (!p) return
    pushFormatHistory()
    withoutHistory(() => clearTempoAndExprLayouts())
  }
  
  /** Clear one chord mark’s dx/dy overrides (span id + fallback key). */
  function clearSheetChordMarkLayout(id: string, fallbackKey: string): void {
    const p = current.value
    if (!p) return
    const next = { ...(p.view.sheetChordMarkLayout ?? {}) }
    delete next[id]
    if (fallbackKey !== id) delete next[fallbackKey]
    patchEngraving({ sheetChordMarkLayout: next })
  }
  
  /** Clear tempo/expression overlay layout. */
  function clearSheetExprMarkLayout(kind: 'expr' | 'tempo', id: string): void {
    const p = current.value
    if (!p) return
    pushFormatHistory()
    withoutHistory(() => {
      if (kind === 'tempo') {
        const markers = p.tempoMarkers.map((m: { id: string; layout?: unknown }) => {
          if (m.id !== id) return m
          const { layout: _l, ...rest } = m
          return rest
        })
        deps.patchProject?.({ tempoMarkers: markers })
        return
      }
      const expressions = p.expressions.map((e: { id: string; layout?: unknown }) => {
        if (e.id !== id) return e
        const { layout: _l, ...rest } = e
        return rest
      })
      deps.patchProject?.({ expressions })
    })
  }
  
  /** Facade: nudge any selected sheet mark (chord, lyric, rest, or expr/tempo). */
  function nudgeSheetMark(
    sel: SheetMarkSel,
    delta: SheetMarkLayoutOffset & { degreeDelta?: number },
  ): void {
    if (sel.kind === 'chord') {
      nudgeSheetChordMarkLayout(sel.spanId, sel.fallbackKey, delta)
      return
    }
    if (sel.kind === 'lyric') {
      nudgeSheetLyricMarkLayout(sel.noteId, sel.fallbackKey, delta)
      return
    }
    if (sel.kind === 'rest') {
      const steps =
        delta.degreeDelta ??
        (delta.dy !== undefined && delta.dy !== 0
          ? delta.dy < 0
            ? 1
            : -1
          : 0)
      if (!steps) return
      nudgeSheetRestLayout(sel.restKey, sel.degree, steps)
      return
    }
    nudgeSheetExprMarkLayout(sel.kind, sel.id, delta)
  }
  
  /** Facade: clear any selected sheet mark offset. */
  function clearSheetMark(sel: SheetMarkSel): void {
    if (sel.kind === 'chord') {
      clearSheetChordMarkLayout(sel.spanId, sel.fallbackKey)
      return
    }
    if (sel.kind === 'lyric') {
      clearSheetLyricMarkLayout(sel.noteId, sel.fallbackKey)
      return
    }
    if (sel.kind === 'rest') {
      clearSheetRestLayout(sel.restKey)
      return
    }
    clearSheetExprMarkLayout(sel.kind, sel.id)
  }

  return {
    nudgeSheetChordMarkLayout,
    nudgeSheetLyricMarkLayout,
    clearSheetLyricMarkLayout,
    nudgeSheetRestLayout,
    clearSheetRestLayout,
    nudgeSheetExprMarkLayout,
    resetSheetMarkOffsets,
    resetSheetLayoutOverrides,
    resetSheetChordMarkOffsets,
    resetSheetLyricMarkOffsets,
    resetSheetRestLayouts,
    resetSheetExprMarkLayouts,
    clearSheetChordMarkLayout,
    clearSheetExprMarkLayout,
    nudgeSheetMark,
    clearSheetMark,
  }
}
