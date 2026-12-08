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
} from '../lib/tagRoll/sheetMarkLayoutApi'

type MarkStore = {
  beginFormatGesture: () => void
  endFormatGesture: () => void
  nudgeSheetMark: (sel: SheetMarkSel, delta: { dx?: number; dy?: number }) => void
  clearSheetMark: (sel: SheetMarkSel) => void
}

export function useSheetMarkInteraction(opts: {
  store: MarkStore
  scrollerZoom: Ref<number>
  /** Cancel sheet pan when a mark drag engages. */
  onCancelPan?: () => void
}) {
  const markSelection = ref<SheetMarkSel | null>(null)
  let pointerState: SheetMarkPointerState = createSheetMarkPointerState()

  function applyEffects(
    effects: ReturnType<typeof reduceSheetMarkPointer>['effects'],
  ): void {
    const sel = markSelection.value
    for (const eff of effects) {
      if (eff.type === 'beginGesture') opts.store.beginFormatGesture()
      else if (eff.type === 'endGesture') opts.store.endFormatGesture()
      else if (eff.type === 'nudge' && sel) {
        opts.store.nudgeSheetMark(sel, { dx: eff.dx, dy: eff.dy })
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
    dispatch({
      type: 'down',
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      shift: e.shiftKey,
    })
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
    opts.store.nudgeSheetMark(sel, { dx, dy })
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
    onChordDblClick,
    onExprDblClick,
    isMarkDragging,
    dispose,
  }
}
