/**
 * Pointer state machine for sheet overlay marks.
 * Click = select only; drag past slop = move (one format gesture);
 * dblclick = reset (never starts a drag gesture).
 */
export const SHEET_MARK_DRAG_SLOP_PX = 4

export type SheetMarkPointerPhase = 'idle' | 'pending' | 'dragging'

export type SheetMarkPointerState = {
  phase: SheetMarkPointerPhase
  pointerId: number
  startX: number
  startY: number
  lastX: number
  lastY: number
  axisLock: 'x' | 'y' | null
  shift: boolean
  /** True once we crossed slop and began a format gesture. */
  gestureStarted: boolean
}

export type SheetMarkPointerEvent =
  | {
      type: 'down'
      pointerId: number
      x: number
      y: number
      shift: boolean
    }
  | { type: 'move'; pointerId: number; x: number; y: number }
  | { type: 'up'; pointerId: number }
  | { type: 'cancel' }
  | { type: 'dblclick' }

export type SheetMarkPointerEffect =
  | { type: 'beginGesture' }
  | { type: 'endGesture' }
  | { type: 'nudge'; dx: number; dy: number }
  | { type: 'reset' }
  | { type: 'noop' }

export function createSheetMarkPointerState(): SheetMarkPointerState {
  return {
    phase: 'idle',
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    axisLock: null,
    shift: false,
    gestureStarted: false,
  }
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay)
}

/**
 * Reduce pointer events. `screenToLayout` converts screen deltas → layout px
 * (zoom-aware). Returns next state + effects to apply.
 */
export function reduceSheetMarkPointer(
  state: SheetMarkPointerState,
  event: SheetMarkPointerEvent,
  opts: {
    slopPx?: number
    screenToLayout: (dx: number, dy: number) => { dx: number; dy: number }
  },
): { state: SheetMarkPointerState; effects: SheetMarkPointerEffect[] } {
  const slop = opts.slopPx ?? SHEET_MARK_DRAG_SLOP_PX
  const effects: SheetMarkPointerEffect[] = []

  if (event.type === 'dblclick') {
    const next = createSheetMarkPointerState()
    if (state.gestureStarted) effects.push({ type: 'endGesture' })
    effects.push({ type: 'reset' })
    return { state: next, effects }
  }

  if (event.type === 'cancel') {
    const next = createSheetMarkPointerState()
    if (state.gestureStarted) effects.push({ type: 'endGesture' })
    return { state: next, effects }
  }

  if (event.type === 'down') {
    return {
      state: {
        phase: 'pending',
        pointerId: event.pointerId,
        startX: event.x,
        startY: event.y,
        lastX: event.x,
        lastY: event.y,
        axisLock: null,
        shift: event.shift,
        gestureStarted: false,
      },
      effects: [],
    }
  }

  if (event.type === 'move') {
    if (state.phase === 'idle' || event.pointerId !== state.pointerId) {
      return { state, effects: [{ type: 'noop' }] }
    }
    let next = { ...state, lastX: event.x, lastY: event.y }
    if (state.phase === 'pending') {
      if (dist(state.startX, state.startY, event.x, event.y) < slop) {
        return { state: next, effects: [] }
      }
      next = { ...next, phase: 'dragging', gestureStarted: true }
      effects.push({ type: 'beginGesture' })
    }
    if (next.phase !== 'dragging') return { state: next, effects }

    let { dx, dy } = opts.screenToLayout(event.x - state.lastX, event.y - state.lastY)
    if (next.shift) {
      if (!next.axisLock) {
        next = {
          ...next,
          axisLock: Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y',
        }
      }
      if (next.axisLock === 'x') dy = 0
      else dx = 0
    }
    if (dx || dy) effects.push({ type: 'nudge', dx, dy })
    return { state: next, effects }
  }

  if (event.type === 'up') {
    if (state.phase === 'idle' || event.pointerId !== state.pointerId) {
      return { state, effects: [] }
    }
    const next = createSheetMarkPointerState()
    if (state.gestureStarted) effects.push({ type: 'endGesture' })
    // pending + up = click select only — no gesture
    return { state: next, effects }
  }

  return { state, effects: [] }
}
