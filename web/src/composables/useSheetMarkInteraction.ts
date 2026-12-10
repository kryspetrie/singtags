/**
 * Sheet mark select / drag / dblclick via pointer FSM + store facade.
 */
import { onUnmounted, ref, type Ref } from 'vue'
import {
  createSheetMarkPointerState,
  reduceSheetMarkPointer,
  type SheetMarkPointerState,
} from '../lib/tagRoll/sheetMarkPointerFsm'
import { screenDeltaToLayoutDelta } from '../lib/tagRoll/sheetMarkDrag'
import type { SheetMarkSel } from '../lib/tagRoll/sheetMarkLayoutApi'
import {
  sheetMarkSelFromChord,
  sheetMarkSelFromExpr,
  sheetMarkSelFromLyric,
  sheetMarkSelFromRest,
} from '../lib/tagRoll/sheetMarkLayoutApi'
import { paintDyToRestDegreeDelta } from '../lib/tagRoll/sheetRestMarks'

type MarkStore = {
  beginFormatGesture: () => void
  endFormatGesture: () => void
  nudgeSheetMark: (
    sel: SheetMarkSel,
    delta: { dx?: number; dy?: number; degreeDelta?: number },
  ) => void
  clearSheetMark: (sel: SheetMarkSel) => void
}

export function useSheetMarkInteraction(opts: {
  store: MarkStore
  scrollerZoom: Ref<number>
  /** Paint-space sizeScale — rest drag snaps by staff degree. */
  sizeScale?: Ref<number>
  /** Cancel sheet pan when a mark drag engages. */
  onCancelPan?: () => void
}) {
  const markSelection = ref<SheetMarkSel | null>(null)
  let pointerState: SheetMarkPointerState = createSheetMarkPointerState()
  /** Fractional remainder while converting rest drag dy → degree steps. */
  let restDragAcc = { rem: 0 }

  function applyEffects(
    effects: ReturnType<typeof reduceSheetMarkPointer>['effects'],
  ): void {
    const sel = markSelection.value
    for (const eff of effects) {
      if (eff.type === 'beginGesture') {
        restDragAcc = { rem: 0 }
        opts.store.beginFormatGesture()
      } else if (eff.type === 'endGesture') {
        restDragAcc = { rem: 0 }
        opts.store.endFormatGesture()
      } else if (eff.type === 'nudge' && sel) {
        if (sel.kind === 'rest') {
          // Y-only; snap paint dy to whole staff degrees.
          const scale = opts.sizeScale?.value ?? 1
          const steps = paintDyToRestDegreeDelta(eff.dy, scale, restDragAcc)
          if (steps) {
            opts.store.nudgeSheetMark(sel, { degreeDelta: steps })
            markSelection.value = { ...sel, degree: sel.degree + steps }
          }
        } else {
          opts.store.nudgeSheetMark(sel, { dx: eff.dx, dy: eff.dy })
        }
      } else if (eff.type === 'reset' && sel) {
        opts.store.clearSheetMark(sel)
      }
    }
  }

  function dispatch(
    event: Parameters<typeof reduceSheetMarkPointer>[1],
  ): void {
    const result = reduceSheetMarkPointer(pointerState, event, {
      screenToLayout: (dx, dy) =>
        screenDeltaToLayoutDelta(dx, dy, opts.scrollerZoom.value || 1),
    })
    pointerState = result.state
    applyEffects(result.effects)
  }

  function endListeners(): void {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
  }

  function onMove(e: PointerEvent): void {
    dispatch({ type: 'move', pointerId: e.pointerId, x: e.clientX, y: e.clientY })
  }

  function onUp(e: PointerEvent): void {
    dispatch({ type: 'up', pointerId: e.pointerId })
    endListeners()
  }

  function beginPending(e: PointerEvent, sel: SheetMarkSel): void {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    opts.onCancelPan?.()
    markSelection.value = sel
    restDragAcc = { rem: 0 }
    dispatch({
      type: 'down',
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      // Rests always lock to Y (degree steps).
      shift: sel.kind === 'rest' ? true : e.shiftKey,
    })
    // Force Y axis lock for rests via a synthetic pending→move path: seed axisLock
    // by faking shift on down; first move past slop will set axis from dy.
    if (sel.kind === 'rest') {
      // Nudge FSM axis preference: treat as already Y-locked once dragging.
      pointerState = { ...pointerState, axisLock: 'y', shift: true }
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  function onChordPointerDown(
    box: { id: string; spanId?: string; fallbackKey?: string },
    e: PointerEvent,
  ): void {
    beginPending(e, sheetMarkSelFromChord(box))
  }

  function onExprPointerDown(
    m: { id: string; source: string },
    e: PointerEvent,
  ): void {
    beginPending(e, sheetMarkSelFromExpr(m))
  }

  function onChordDblClick(
    box: { id: string; spanId?: string; fallbackKey?: string },
    e: MouseEvent,
  ): void {
    e.stopPropagation()
    markSelection.value = sheetMarkSelFromChord(box)
    dispatch({ type: 'dblclick' })
    endListeners()
  }

  function onExprDblClick(m: { id: string; source: string }, e: MouseEvent): void {
    e.stopPropagation()
    markSelection.value = sheetMarkSelFromExpr(m)
    dispatch({ type: 'dblclick' })
    endListeners()
  }

  function onLyricPointerDown(
    box: { id: string; noteId: string; fallbackKey: string },
    e: PointerEvent,
  ): void {
    beginPending(e, sheetMarkSelFromLyric(box))
  }

  function onLyricDblClick(
    box: { id: string; noteId: string; fallbackKey: string },
    e: MouseEvent,
  ): void {
    e.stopPropagation()
    markSelection.value = sheetMarkSelFromLyric(box)
    dispatch({ type: 'dblclick' })
    endListeners()
  }

  function onRestPointerDown(
    box: { id: string; restKey: string; degree: number },
    e: PointerEvent,
  ): void {
    beginPending(e, sheetMarkSelFromRest(box))
  }

  function onRestDblClick(
    box: { id: string; restKey: string; degree: number },
    e: MouseEvent,
  ): void {
    e.stopPropagation()
    markSelection.value = sheetMarkSelFromRest(box)
    dispatch({ type: 'dblclick' })
    endListeners()
  }

  function clearMarkSelection(): void {
    markSelection.value = null
  }

  /** Coalesce arrow-key nudges into one format undo step. */
  let nudgeGestureOpen = false
  let nudgeEndTimer: ReturnType<typeof setTimeout> | null = null

  function endNudgeGesture(): void {
    if (nudgeEndTimer) {
      clearTimeout(nudgeEndTimer)
      nudgeEndTimer = null
    }
    if (nudgeGestureOpen) {
      opts.store.endFormatGesture()
      nudgeGestureOpen = false
    }
  }

  function nudgeSelected(dx: number, dy: number): void {
    const sel = markSelection.value
    if (!sel) return
    if (!nudgeGestureOpen) {
      opts.store.beginFormatGesture()
      nudgeGestureOpen = true
    }
    if (sel.kind === 'rest') {
      // Arrows: up/down → ±1 degree; left/right ignored.
      if (!dy) {
        /* no-op */
      } else {
        const steps = dy < 0 ? 1 : -1
        opts.store.nudgeSheetMark(sel, { degreeDelta: steps })
        // Keep selection degree in sync for subsequent nudges within the gesture.
        markSelection.value = { ...sel, degree: sel.degree + steps }
      }
    } else {
      opts.store.nudgeSheetMark(sel, { dx, dy })
    }
    if (nudgeEndTimer) clearTimeout(nudgeEndTimer)
    nudgeEndTimer = setTimeout(() => {
      nudgeEndTimer = null
      endNudgeGesture()
    }, 420)
  }

  function isMarkDragging(): boolean {
    return pointerState.phase === 'dragging' || pointerState.phase === 'pending'
  }

  function dispose(): void {
    endListeners()
    endNudgeGesture()
    if (pointerState.gestureStarted) opts.store.endFormatGesture()
    pointerState = createSheetMarkPointerState()
  }

  onUnmounted(dispose)

  return {
    markSelection,
    clearMarkSelection,
    nudgeSelected,
    onChordPointerDown,
    onExprPointerDown,
    onLyricPointerDown,
    onRestPointerDown,
    onChordDblClick,
    onExprDblClick,
    onLyricDblClick,
    onRestDblClick,
    isMarkDragging,
    dispose,
  }
}
