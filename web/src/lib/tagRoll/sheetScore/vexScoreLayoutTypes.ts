/**
 * Layout geometry types for VexFlow sheet rendering.
 */
import type { StraightLyricLaidOut } from './sheetLyricLanes'
import type { RestLaidOut } from '../sheetRestMarks'
import type { SheetFermataAnchor } from '../sheetChordMarksTypes'

export type VexScoreMeasureGeom = {
  measureIndex: number
  startTick: number
  endTick: number
  /** Left edge of the measure system (includes clef gutter on m0). */
  x: number
  /** Top of this measure's system (0 for single-system layouts). */
  y: number
  width: number
  systemIndex: number
  /** Left edge of the engraved note area (after clef / time / key). */
  noteStartX: number
  /** Right edge of the engraved note area (before barline padding). */
  noteEndX: number
}

export type VexScorePageGeom = {
  /** 0-based page index. */
  index: number
  /** Top Y of this page frame in the canvas. */
  y: number
  /** Page frame width (px). */
  width: number
  /** Page frame height (px). */
  height: number
}

export type VexScoreLayoutResult = {
  width: number
  height: number
  /** Y offset where the top staff begins (below expression band). */
  contentOriginY: number
  /** Content x of tick 0 (after left padding). */
  contentOriginX: number
  /** Approximate height of one system row (for page playhead). */
  systemBodyHeight: number
  /**
   * Unified Size factor applied as true SVG scale (notes, stems, barlines, clefs…).
   * HTML overlays (title, expressions) should use the same factor.
   */
  sizeScale: number
  /** Applied page/strip margins in px (authoritative inch→dpi conversion). */
  marginsPx: {
    left: number
    right: number
    top: number
    bottom: number
  }
  measures: VexScoreMeasureGeom[]
  /** Screen px above each system's staff top used by chord marks (rit. / accel. stack above). */
  chordClearanceBySystem: number[]
  /** Page frames (empty when continuous). */
  pages: VexScorePageGeom[]
  /** Map musical tick → x in the rendered SVG content. */
  tickToX: (tick: number) => number
  /** Map musical tick → content point (page layout uses y). */
  tickToPoint: (tick: number) => { x: number; y: number }
  /**
   * Straight-lane syllables in unit space (pre–size scale), for Edit-layout
   * hit targets. Empty when lyrics off or annotation mode.
   */
  lyricLaidOut: StraightLyricLaidOut[]
  /** Rests in unit space (pre–SVG size scale) for Edit-layout hit targets. */
  restLaidOut: RestLaidOut[]
  /**
   * Fermata stem tip anchors in paint space (matches tickToPoint scale).
   * Overlay top = stemTopY − hairline; x centers on the note.
   */
  fermataAnchors: SheetFermataAnchor[]
  /** Inverse hit-test for playhead scrub. */
  pointToTick: (x: number, y: number) => number
}
