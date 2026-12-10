import { describe, expect, it } from 'vitest'
import {
  resolveSheetLayoutHotkey,
  sheetLayoutHotkeyShouldPrevent,
  type SheetLayoutKeyEvent,
} from './sheetLayoutHotkeys'

function key(init: SheetLayoutKeyEvent): SheetLayoutKeyEvent {
  return init
}

describe('sheetLayoutHotkeys', () => {
  it('nudges marks when a mark is selected', () => {
    const action = resolveSheetLayoutHotkey(key({ key: 'ArrowRight' }), {
      markSelected: true,
      measuresSelected: true,
      inTextField: false,
    })
    expect(action).toEqual({ type: 'nudgeMark', dx: 1, dy: 0 })
    expect(sheetLayoutHotkeyShouldPrevent(action)).toBe(true)
  })

  it('routes measure keys when no mark is selected', () => {
    const action = resolveSheetLayoutHotkey(key({ key: 'ArrowUp', altKey: true }), {
      markSelected: false,
      measuresSelected: true,
      inTextField: false,
    })
    expect(action).toEqual({
      type: 'nudgeMeasureY',
      field: 'exprOffsetY',
      delta: -1,
    })
  })

  it('ignores keys in text fields', () => {
    const action = resolveSheetLayoutHotkey(key({ key: 'ArrowUp' }), {
      markSelected: true,
      measuresSelected: true,
      inTextField: true,
    })
    expect(action.type).toBe('none')
  })

  it('shift multiplies nudge step', () => {
    const action = resolveSheetLayoutHotkey(
      key({ key: 'ArrowLeft', shiftKey: true }),
      { markSelected: true, measuresSelected: false, inTextField: false },
    )
    expect(action).toEqual({ type: 'nudgeMark', dx: -4, dy: 0 })
  })

  it('routes clipboard shortcuts for measures', () => {
    expect(
      resolveSheetLayoutHotkey(key({ key: 'c', metaKey: true }), {
        markSelected: false,
        measuresSelected: true,
        inTextField: false,
      }).type,
    ).toBe('copyMeasureTweaks')
    expect(
      resolveSheetLayoutHotkey(key({ key: 'x', ctrlKey: true }), {
        markSelected: false,
        measuresSelected: true,
        inTextField: false,
      }).type,
    ).toBe('cutMeasureTweaks')
    expect(
      resolveSheetLayoutHotkey(key({ key: 'v', metaKey: true }), {
        markSelected: false,
        measuresSelected: true,
        inTextField: false,
      }).type,
    ).toBe('pasteMeasureTweaks')
  })

  it('Delete clears measure customizations even if a mark is selected', () => {
    expect(
      resolveSheetLayoutHotkey(key({ key: 'Delete' }), {
        markSelected: true,
        measuresSelected: true,
        inTextField: false,
      }).type,
    ).toBe('clearMeasureTweaks')
    expect(
      resolveSheetLayoutHotkey(key({ key: 'Backspace' }), {
        markSelected: false,
        measuresSelected: true,
        inTextField: false,
      }).type,
    ).toBe('clearMeasureTweaks')
  })
})
