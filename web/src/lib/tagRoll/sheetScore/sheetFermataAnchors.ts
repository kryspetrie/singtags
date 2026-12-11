/**
 * Resolve fermata overlay anchors from engraved note stems.
 *
 * Upright fermata sits just above the FREE end of an up-stem (VexFlow
 * getStemExtents().topY = tip). Never use the notehead / base end.
 */
import { Stem } from 'vexflow'
import {
  SHEET_FERMATA_STEM_GAP_PX,
  type SheetFermataAnchor,
} from '../sheetChordMarks'
import { staffEdgeYs } from './sheetLyricLanes'
import type { PlacedTickable } from './sheetVoiceNotes'

type StemCand = {
  x: number
  /** Free stem tip Y (up-stem) or notehead top (down-stem / stemless). */
  tipY: number
  staffTop: number
  /** 0 = up-stem (preferred), 1 = down / none */
  stemRank: number
}

/**
 * Y of the free stem tip for an upright fermata.
 * Up-stem → extents.topY (tip above). Down-stem / stemless → notehead top
 * (fermata still goes above the note, not to the tip below).
 */
export function fermataStemTipY(note: PlacedTickable['note']): number | null {
  try {
    const ys = note.getYs().filter((y) => Number.isFinite(y))
    if (!ys.length) return null
    const headTop = Math.min(...ys)
    try {
      if (typeof note.hasStem === 'function' && note.hasStem()) {
        const dir = note.getStemDirection()
        const e = note.getStemExtents()
        if (dir === Stem.UP && Number.isFinite(e.topY)) {
          // VexFlow: topY is always the free tip; for UP that is above the head.
          return e.topY
        }
      }
    } catch {
      /* whole notes */
    }
    return headTop
  } catch {
    return null
  }
}

function isStemUp(note: PlacedTickable['note']): boolean {
  try {
    return (
      typeof note.hasStem === 'function' &&
      note.hasStem() &&
      note.getStemDirection() === Stem.UP
    )
  } catch {
    return false
  }
}

/**
 * Unit-space free-tip + notehead X for each fermata tick (before SVG sizeScale).
 */
export function collectFermataAnchorsUnit(
  placed: readonly PlacedTickable[],
  ticks: readonly number[],
): SheetFermataAnchor[] {
  const out: SheetFermataAnchor[] = []
  for (const tick of ticks) {
    const atTick = placed.filter(
      (p) => p.preferAnchor && p.tick === tick && !p.restKey,
    )
    const cands: StemCand[] = []
    for (const p of atTick) {
      const tipY = fermataStemTipY(p.note)
      if (tipY == null) continue
      let leftX: number
      try {
        leftX = p.note.getAbsoluteX()
      } catch {
        continue
      }
      if (!Number.isFinite(leftX)) continue
      // getAbsoluteX is the notehead’s left; center the fermata on the head.
      let headW = 10
      try {
        const w = p.note.getGlyphWidth?.()
        if (typeof w === 'number' && Number.isFinite(w) && w > 0) headW = w
      } catch {
        /* default */
      }
      const x = leftX + headW / 2
      const edge = staffEdgeYs(p.note)
      cands.push({
        x,
        tipY,
        staffTop: edge?.top ?? tipY,
        stemRank: isStemUp(p.note) ? 0 : 1,
      })
    }
    if (!cands.length) continue
    const minStaff = Math.min(...cands.map((c) => c.staffTop))
    const onTop = cands.filter((c) => Math.abs(c.staffTop - minStaff) < 1.5)
    const pool = onTop.length ? onTop : cands
    // Prefer up-stem (free tip above); then highest tip (smallest Y).
    pool.sort(
      (a, b) => a.stemRank - b.stemRank || a.tipY - b.tipY || a.x - b.x,
    )
    const best = pool[0]!
    out.push({ tick, x: best.x, stemTopY: best.tipY })
  }
  return out
}

/** Scale unit-space anchors into paint space (matches tickToPoint). */
export function scaleFermataAnchors(
  unit: readonly SheetFermataAnchor[],
  sizeScale: number,
): SheetFermataAnchor[] {
  const s = Math.max(0.55, sizeScale)
  return unit.map((a) => ({
    tick: a.tick,
    x: a.x * s,
    stemTopY: a.stemTopY * s,
  }))
}

/** Unit-space lyric dodge box — ink fully above the free tip. */
export function fermataAvoidBoxUnit(
  anchor: SheetFermataAnchor,
  markInkPx: number,
): {
  left: number
  right: number
  top: number
  bottom: number
} {
  const bottom = anchor.stemTopY - SHEET_FERMATA_STEM_GAP_PX
  const top = bottom - markInkPx
  const halfW = 24
  return {
    left: anchor.x - halfW,
    right: anchor.x + halfW,
    top,
    bottom,
  }
}
