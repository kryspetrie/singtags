/**
 * Shared types for sheet chord marks.
 */
import type { TagRollSheetChordMarkStyle } from './types'

export type SheetChordMarkVariant = 'sketch' | 'detected'
export type SheetChordLabelMode = 'name' | 'roman' | 'both'
export type SheetChordMarkStyle = TagRollSheetChordMarkStyle

export type SheetChordMarkSpan = {
  id: string
  startTick: number
  endTick: number
  label: string
  variant: SheetChordMarkVariant
  /** Stack row when multiple lanes show (0 = closest to staff). */
  row?: number
}

export type SheetChordMarkBox = {
  id: string
  /** Source span id (sketch cell / detect segment), before system suffix. */
  spanId?: string
  startTick?: number
  left: number
  top: number
  width: number
  label: string
  variant: SheetChordMarkVariant
  /** Stack row when sketch + detected both show (0 = closer to staff). */
  row: number
  /** Chrome: off (text only) | span (duration) | boxed (tight lead-sheet). */
  markStyle: SheetChordMarkStyle
  /** System this mark sits above (for clearance / stacking). */
  systemIndex: number
  /** Stable key for layout persistence across re-detect. */
  fallbackKey?: string
}

/** Minimal Detected segment fields needed for sheet chord overlays / spelling. */
export type SheetChordDetectSegment = {
  id: string
  startTick: number
  endTick: number
  rootPc?: number | null
  /** Nature / sketch quality id when known (drives enharmonic spelling). */
  quality?: string | null
  displayName?: string
  name?: string
  displayRoman?: string
  roman?: string
}

export type CollectSheetChordMarkOpts = {
  /**
   * When true, include Sketch + Detected whenever data exists (tests / rare
   * “dump all chords” callers). Print, PDF, and the live sheet omit this and
   * honor Format toggles only.
   */
  forceInclude?: boolean
}

export type SheetFermataAnchor = {
  tick: number
  x: number
  /** Free end of an up-stem (not the notehead / base end). */
  stemTopY: number
}

export type SheetChordClearanceMeasure = {
  startTick: number
  endTick: number
  x: number
  width: number
  noteStartX: number
  noteEndX: number
  systemIndex: number
}
