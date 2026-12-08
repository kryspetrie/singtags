import { describe, expect, it } from 'vitest'
import {
  createSheetMarkPointerState,
  reduceSheetMarkPointer,
  SHEET_MARK_DRAG_SLOP_PX,
} from './sheetMarkPointerFsm'

const identity = (dx: number, dy: number) => ({ dx, dy })

describe('sheetMarkPointerFsm', () => {
  it('click without move does not begin a gesture', () => {
    let s = createSheetMarkPointerState()
    let r = reduceSheetMarkPointer(
      s,
      { type: 'down', pointerId: 1, x: 0, y: 0, shift: false },
      { screenToLayout: identity },
    )
    s = r.state
    expect(r.effects).toEqual([])
    r = reduceSheetMarkPointer(
      s,
      { type: 'up', pointerId: 1 },
      { screenToLayout: identity },
    )
    expect(r.effects).toEqual([])
    expect(r.state.phase).toBe('idle')
  })

  it('crossing slop begins gesture and nudges', () => {
    let s = createSheetMarkPointerState()
    s = reduceSheetMarkPointer(
      s,
      { type: 'down', pointerId: 1, x: 0, y: 0, shift: false },
      { screenToLayout: identity },
    ).state
    const r = reduceSheetMarkPointer(
      s,
      { type: 'move', pointerId: 1, x: SHEET_MARK_DRAG_SLOP_PX + 2, y: 0 },
      { screenToLayout: identity },
    )
    expect(r.effects.some((e) => e.type === 'beginGesture')).toBe(true)
    expect(r.effects.some((e) => e.type === 'nudge')).toBe(true)
    expect(r.state.phase).toBe('dragging')
    expect(r.state.gestureStarted).toBe(true)
  })

  it('dblclick resets and ends an open gesture', () => {
    let s = createSheetMarkPointerState()
    s = reduceSheetMarkPointer(
      s,
      { type: 'down', pointerId: 1, x: 0, y: 0, shift: false },
      { screenToLayout: identity },
    ).state
    s = reduceSheetMarkPointer(
      s,
      { type: 'move', pointerId: 1, x: 20, y: 0 },
      { screenToLayout: identity },
    ).state
    const r = reduceSheetMarkPointer(s, { type: 'dblclick' }, { screenToLayout: identity })
    expect(r.effects.map((e) => e.type)).toEqual(['endGesture', 'reset'])
    expect(r.state.phase).toBe('idle')
  })
})
