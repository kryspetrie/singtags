/**
 * First-measure pickup (anacrusis): optional per-measure layout override that
 * shortens measure 0 so engraving starts at the first sounding note.
 */
import type { TagRollNote, TagRollProject, TagRollViewPrefs } from './types'

/** True when Format / measure layout has pickup enabled on measure 1 (index 0). */
export function sheetFirstMeasurePickupEnabled(
  view: Pick<TagRollViewPrefs, 'sheetMeasureLayout'> | null | undefined,
): boolean {
  return view?.sheetMeasureLayout?.[0]?.pickup === true
}

/**
 * Earliest note onset inside measure 0 (ticks). Returns 0 when empty or when
 * something already starts on the downbeat.
 */
export function sheetPickupContentStartTick(
  notes: readonly Pick<TagRollNote, 'startTick' | 'durationTicks'>[],
  measureLen: number,
): number {
  const mLen = Math.max(1, measureLen)
  let min = Infinity
  for (const n of notes) {
    if (n.durationTicks <= 0) continue
    const start = n.startTick
    if (start < 0) continue
    if (start >= mLen) continue
    if (start + n.durationTicks <= 0) continue
    if (start < min) min = start
  }
  if (!Number.isFinite(min) || min <= 0) return 0
  return Math.floor(min)
}

/**
 * Effective pickup start for engraving: 0 when the override is off or there is
 * nothing to trim.
 */
export function resolveSheetPickupStartTick(
  project: Pick<TagRollProject, 'notes' | 'view'>,
  measureLen: number,
): number {
  if (!sheetFirstMeasurePickupEnabled(project.view)) return 0
  return sheetPickupContentStartTick(project.notes, measureLen)
}

/** Tick window for one measure, honoring an optional measure-0 pickup start. */
export function sheetMeasureTickRange(
  measureIndex: number,
  measureLen: number,
  lengthTicks: number,
  pickupStartTick = 0,
): { startTick: number; endTick: number } {
  const mLen = Math.max(1, measureLen)
  const endTick = Math.min(Math.max(0, lengthTicks), (measureIndex + 1) * mLen)
  let startTick = measureIndex * mLen
  if (measureIndex === 0 && pickupStartTick > 0) {
    startTick = Math.min(pickupStartTick, endTick)
  }
  return { startTick, endTick }
}
