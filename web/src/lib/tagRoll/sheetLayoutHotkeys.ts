/**
 * Sheet layout hotkey routing — marks vs measure NLE vs ignore.
 */
export type SheetLayoutHotkeyContext = {
  markSelected: boolean
  measuresSelected: boolean
  /** True when focus is in an editable field. */
  inTextField: boolean
}

export type SheetLayoutHotkeyAction =
  | { type: 'clearMark' }
  | { type: 'nudgeMark'; dx: number; dy: number }
  | { type: 'nudgeMeasureY'; field: 'chordOffsetY' | 'exprOffsetY'; delta: number }
  | { type: 'clearMeasureTweaks' }
  | { type: 'copyMeasureTweaks' }
  | { type: 'cutMeasureTweaks' }
  | { type: 'pasteMeasureTweaks' }
  | { type: 'none' }

/** Subset of KeyboardEvent used by the router (node-test friendly). */
export type SheetLayoutKeyEvent = {
  key: string
  metaKey?: boolean
  ctrlKey?: boolean
  shiftKey?: boolean
  altKey?: boolean
  target?: EventTarget | null
}

function isTextFieldTarget(target: EventTarget | null | undefined): boolean {
  if (!target || typeof HTMLElement === 'undefined') return false
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (target.isContentEditable) return true
  return !!target.closest?.('input, textarea, select, [contenteditable="true"]')
}

export function sheetLayoutHotkeyContextFromEvent(
  ev: SheetLayoutKeyEvent,
  opts: { markSelected: boolean; measuresSelected: boolean },
): SheetLayoutHotkeyContext {
  return {
    markSelected: opts.markSelected,
    measuresSelected: opts.measuresSelected,
    inTextField: isTextFieldTarget(ev.target),
  }
}

/** Map a keydown to a sheet layout action (or none). */
export function resolveSheetLayoutHotkey(
  ev: SheetLayoutKeyEvent,
  ctx: SheetLayoutHotkeyContext,
): SheetLayoutHotkeyAction {
  if (ctx.inTextField) return { type: 'none' }

  if (ev.key === 'Escape') {
    if (ctx.markSelected) return { type: 'clearMark' }
    return { type: 'none' }
  }

  const mod = !!(ev.metaKey || ev.ctrlKey)
  const step = ev.shiftKey ? 4 : 1

  // Delete clears selected measure customizations even if a mark is also selected
  // (Layout lane click → Delete). Mark offsets still reset via double-click / Reset.
  if (
    ctx.measuresSelected &&
    (ev.key === 'Backspace' || ev.key === 'Delete')
  ) {
    return { type: 'clearMeasureTweaks' }
  }

  if (ctx.markSelected) {
    if (ev.key === 'ArrowUp') return { type: 'nudgeMark', dx: 0, dy: -step }
    if (ev.key === 'ArrowDown') return { type: 'nudgeMark', dx: 0, dy: step }
    if (ev.key === 'ArrowLeft') return { type: 'nudgeMark', dx: -step, dy: 0 }
    if (ev.key === 'ArrowRight') return { type: 'nudgeMark', dx: step, dy: 0 }
    return { type: 'none' }
  }

  if (!ctx.measuresSelected) return { type: 'none' }

  if (ev.key === 'ArrowUp') {
    return {
      type: 'nudgeMeasureY',
      field: ev.altKey ? 'exprOffsetY' : 'chordOffsetY',
      delta: -step,
    }
  }
  if (ev.key === 'ArrowDown') {
    return {
      type: 'nudgeMeasureY',
      field: ev.altKey ? 'exprOffsetY' : 'chordOffsetY',
      delta: step,
    }
  }
  if (mod && ev.key.toLowerCase() === 'c') return { type: 'copyMeasureTweaks' }
  if (mod && ev.key.toLowerCase() === 'x') return { type: 'cutMeasureTweaks' }
  if (mod && ev.key.toLowerCase() === 'v') return { type: 'pasteMeasureTweaks' }

  return { type: 'none' }
}

/** Keys that should call preventDefault when handled. */
export function sheetLayoutHotkeyShouldPrevent(
  action: SheetLayoutHotkeyAction,
): boolean {
  return action.type !== 'none'
}
