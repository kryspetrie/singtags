/**
 * Edit-layout hit geometry for straight-lane lyric syllables.
 * Boxes are in paint space (unit × sizeScale), matching chord mark overlays.
 */
import type { StraightLyricLaidOut } from './sheetScore/sheetLyricLanes'
import { straightLyricSyllableBox } from './sheetScore/sheetLyricLanes'

export type SheetLyricMarkBox = {
  id: string
  noteId: string
  partId: string
  fallbackKey: string
  tick: number
  side: 'above' | 'below'
  label: string
  left: number
  top: number
  width: number
  height: number
}

export function buildSheetLyricMarkBoxes(
  laidOut: readonly StraightLyricLaidOut[],
  opts: {
    sizeScale: number
    fontPx: number
  },
): SheetLyricMarkBox[] {
  const s = Math.max(1e-6, opts.sizeScale)
  const fontPx = Math.max(9, opts.fontPx)
  const out: SheetLyricMarkBox[] = []
  for (const hit of laidOut) {
    if (!hit.sourceNoteId || !hit.text) continue
    const paintX = hit.x * s
    const paintY = hit.y * s
    const paintFont = fontPx * s
    const box = straightLyricSyllableBox(
      paintX,
      paintY,
      hit.text,
      paintFont,
      hit.side,
    )
    out.push({
      id: `lyric-${hit.sourceNoteId}`,
      noteId: hit.sourceNoteId,
      partId: hit.partId,
      fallbackKey: hit.fallbackKey,
      tick: hit.tick,
      side: hit.side,
      label: hit.text,
      left: box.left,
      top: box.top,
      width: box.right - box.left,
      height: box.bottom - box.top,
    })
  }
  return out
}
