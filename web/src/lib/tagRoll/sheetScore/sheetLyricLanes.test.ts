import { describe, expect, it } from 'vitest'
import {
  clampStraightLyricCenterPastLeftBarline,
  estimateLyricBackdropWidthPx,
  isSheetLyricPartVisible,
  liftAboveStaffLyricAboveMark,
  lyricBackdropBox,
  lyricLaneClearancePx,
  maxStraightLyricAboveExtentPx,
  resolveStraightLyricLaneOverlaps,
  staveGapSpaces,
  straightLyricAboveExtentPx,
  straightLyricLaneY,
  straightLyricStaveGapExtra,
  straightLyricSyllableBox,
} from './sheetLyricLanes'

describe('sheetLyricLanes', () => {
  it('clears typical stem tips past the staff edge', () => {
    // ~2.25 spaces + font pad — beyond stems without a huge empty band.
    expect(lyricLaneClearancePx(11, 10)).toBeGreaterThanOrEqual(22)
    expect(lyricLaneClearancePx(11, 10)).toBeLessThan(40)
    expect(lyricLaneClearancePx(14, 10)).toBeGreaterThan(lyricLaneClearancePx(11, 10))
  })

  it('adds stave-gap room for two stem-cleared lyric lanes', () => {
    // Normal lyric base already covers typical lanes — no extra needed.
    expect(straightLyricStaveGapExtra(11, 10)).toBe(0)
    // Tight / reduced bases still get a deficit fill so stems clear.
    expect(straightLyricStaveGapExtra(11, 10, 1, 8.9)).toBeGreaterThan(1)
    expect(straightLyricStaveGapExtra(11, 10, 1, 8.9)).toBeLessThan(6)
  })

  it('widens the base stave gap when lyrics are on', () => {
    const noLyrics = staveGapSpaces('normal', false)
    const withLyrics = staveGapSpaces('normal', true)
    expect(noLyrics).toBeGreaterThanOrEqual(7)
    expect(withLyrics).toBeGreaterThan(noLyrics)
    expect(staveGapSpaces('tight', true)).toBeGreaterThan(staveGapSpaces('tight', false))
    expect(staveGapSpaces('wide', true)).toBeGreaterThan(staveGapSpaces('wide', false))
  })

  it('keeps tight+fine lyric seeds stem-clear once pad is included', () => {
    // Sweet Sweet Roses (90007) ships sheetStaveGap=tight, fine=0.85.
    const base = staveGapSpaces('tight', true, 0.85)
    const extra = straightLyricStaveGapExtra(11, 10, 0.8, base)
    const pad = 5 // LYRIC_STAVE_GAP_PAD_STRAIGHT in renderVexScore
    const topToTop = base + extra + pad
    // Need ~staff(4) + two stem-cleared lanes; must stay above that floor.
    expect(topToTop).toBeGreaterThanOrEqual(14)
  })

  it('lifts above-staff lyrics just above a mark (alphabetic baseline)', () => {
    // Already clear — unchanged.
    expect(liftAboveStaffLyricAboveMark(40, 50, 1)).toBe(40)
    // Colliding — baseline sits a hairline above mark top (not mark − gap − halfEm).
    expect(liftAboveStaffLyricAboveMark(55, 50, 1)).toBe(49)
    expect(liftAboveStaffLyricAboveMark(50, 50, 1)).toBe(49)
  })

  it('places above/below lanes past stem tips (or staff fallback)', () => {
    const aboveStaff = straightLyricLaneY('above', 100, null, 11, 10, 0)
    expect(aboveStaff).toBe(100 - lyricLaneClearancePx(11, 10))
    // Stem tip closer to staff than fallback → still use fallback.
    expect(straightLyricLaneY('above', 100, 90, 11, 10, 0)).toBe(aboveStaff)
    // Stem tip past fallback → sit just beyond the tip.
    expect(straightLyricLaneY('above', 100, 50, 11, 10, 0)).toBeLessThan(50)

    const belowStaff = straightLyricLaneY('below', 140, null, 11, 10, 0)
    expect(belowStaff).toBe(140 + lyricLaneClearancePx(11, 10))
    expect(straightLyricLaneY('below', 140, 200, 11, 10, 0)).toBeGreaterThan(200)
  })

  it('respects global and per-part lyric visibility', () => {
    expect(
      isSheetLyricPartVisible(
        { sheetShowLyrics: true, sheetLyricPartVisible: {} },
        't',
      ),
    ).toBe(true)
    expect(
      isSheetLyricPartVisible(
        { sheetShowLyrics: true, sheetLyricPartVisible: { t: false } },
        't',
      ),
    ).toBe(false)
    expect(
      isSheetLyricPartVisible(
        { sheetShowLyrics: false, sheetLyricPartVisible: {} },
        't',
      ),
    ).toBe(false)
  })

  it('sizes a lyric backdrop around the syllable', () => {
    const w = estimateLyricBackdropWidthPx('Love', 11)
    expect(w).toBeGreaterThan(20)
    const above = lyricBackdropBox(100, 50, 'Love', 11, 'above')
    expect(above.x).toBeLessThan(100)
    expect(above.y + above.height).toBeGreaterThan(50 - 4)
    const below = lyricBackdropBox(100, 80, 'Love', 11, 'below')
    expect(below.y).toBeLessThanOrEqual(80)
  })

  it('grows above-staff extent with positive nudge', () => {
    const base = straightLyricAboveExtentPx(11, 0)
    expect(straightLyricAboveExtentPx(11, 2)).toBeGreaterThan(base)
    expect(
      maxStraightLyricAboveExtentPx(11, { t: 2 }, ['t'], () => true),
    ).toBe(straightLyricAboveExtentPx(11, 2))
    expect(
      maxStraightLyricAboveExtentPx(11, { t: 2 }, ['t'], () => false),
    ).toBe(0)
  })

  it('shifts a later overlapping syllable away from the staff', () => {
    const font = 16
    const baseY = 100
    // Disable backshift so this case exercises vertical dodge only.
    const items = [
      { x: 40, y: baseY, text: 'Sweet', side: 'above' as const },
      { x: 52, y: baseY, text: 'Roses', side: 'above' as const },
    ]
    const before = straightLyricSyllableBox(items[0]!.x, baseY, items[0]!.text, font, 'above')
    const mid = straightLyricSyllableBox(items[1]!.x, baseY, items[1]!.text, font, 'above')
    expect(before.right).toBeGreaterThan(mid.left) // would collide on the lane

    resolveStraightLyricLaneOverlaps(items, {
      fontPx: font,
      dodgeGapEm: 1,
      maxBackshiftEm: 0,
    })
    expect(items[0]!.y).toBe(baseY)
    expect(items[1]!.y).toBeLessThan(baseY) // further above the staff

    const afterA = straightLyricSyllableBox(items[0]!.x, items[0]!.y, items[0]!.text, font, 'above')
    const afterB = straightLyricSyllableBox(items[1]!.x, items[1]!.y, items[1]!.text, font, 'above')
    // B sits on a higher baseline — its ink clears A vertically.
    expect(afterB.bottom).toBeLessThanOrEqual(afterA.top + 2)
  })

  it('shifts a later below-lane syllable downward when overlapping', () => {
    const font = 16
    const baseY = 200
    const items = [
      { x: 40, y: baseY, text: 'Love', side: 'below' as const },
      { x: 48, y: baseY, text: 'ly', side: 'below' as const },
    ]
    resolveStraightLyricLaneOverlaps(items, {
      fontPx: font,
      maxBackshiftEm: 0,
    })
    expect(items[0]!.y).toBe(baseY)
    expect(items[1]!.y).toBeGreaterThan(baseY)
  })

  it('leaves spaced syllables on the base lane', () => {
    const items = [
      { x: 20, y: 100, text: 'A', side: 'above' as const },
      { x: 80, y: 100, text: 'B', side: 'above' as const },
    ]
    resolveStraightLyricLaneOverlaps(items, 14)
    expect(items[0]!.y).toBe(100)
    expect(items[1]!.y).toBe(100)
  })

  it('pushes a centered syllable past the left barline when ink would spill', () => {
    const font = 16
    const barX = 100
    const text = 'Sweet'
    const half = estimateLyricBackdropWidthPx(text, font) / 2
    // Notehead sits just after the barline — left ink would cross it.
    const headX = barX + 4
    expect(headX - half).toBeLessThan(barX)

    const clamped = clampStraightLyricCenterPastLeftBarline(headX, text, font, barX, 1)
    expect(clamped).toBeGreaterThan(headX)
    expect(clamped - half).toBeGreaterThanOrEqual(barX + 1)

    // Already clear of the barline — unchanged.
    const clearX = barX + half + 8
    expect(
      clampStraightLyricCenterPastLeftBarline(clearX, text, font, barX, 1),
    ).toBe(clearX)
  })

  it('tolerates a light glyph / barline intrusion without dodging', () => {
    const font = 16
    const baseY = 100
    // Boxes kiss with a few px of overlap — under the slack, stay put.
    const items = [
      { x: 40, y: baseY, text: 'A', side: 'above' as const },
      { x: 54, y: baseY, text: 'B', side: 'above' as const },
    ]
    const a = straightLyricSyllableBox(40, baseY, 'A', font, 'above')
    const b = straightLyricSyllableBox(54, baseY, 'B', font, 'above')
    const overlapPx = a.right - b.left
    expect(overlapPx).toBeGreaterThan(0)
    expect(overlapPx).toBeLessThan(font * 0.28)

    resolveStraightLyricLaneOverlaps(items, {
      fontPx: font,
      maxBackshiftEm: 0,
      overlapSlackEm: 0.28,
    })
    expect(items[0]!.x).toBe(40)
    expect(items[1]!.x).toBe(54)
    expect(items[0]!.y).toBe(baseY)
    expect(items[1]!.y).toBe(baseY)
  })

  it('prefers sliding the earlier syllable left before stacking', () => {
    const font = 16
    const baseY = 100
    const items = [
      { x: 40, y: baseY, text: 'A', side: 'above' as const },
      { x: 50, y: baseY, text: 'B', side: 'above' as const },
    ]
    const x0 = items[0]!.x
    // Mild overlap — a small left cheat should keep both on the base lane.
    expect(
      straightLyricSyllableBox(40, baseY, 'A', font, 'above').right,
    ).toBeGreaterThan(straightLyricSyllableBox(50, baseY, 'B', font, 'above').left)

    resolveStraightLyricLaneOverlaps(items, {
      fontPx: font,
      dodgeGapEm: 1,
      maxBackshiftEm: 1.2,
    })
    expect(items[0]!.x).toBeLessThan(x0)
    expect(items[0]!.y).toBe(baseY)
    expect(items[1]!.y).toBe(baseY)
  })

  it('reverts a failed left cheat before stacking', () => {
    const font = 16
    const baseY = 100
    const items = [
      { x: 40, y: baseY, text: 'Sweet', side: 'above' as const },
      { x: 52, y: baseY, text: 'Roses', side: 'above' as const },
    ]
    const x0 = items[0]!.x
    resolveStraightLyricLaneOverlaps(items, {
      fontPx: font,
      dodgeGapEm: 1,
      maxBackshiftEm: 0.2, // too small to clear the overlap
    })
    expect(items[0]!.x).toBe(x0)
    expect(items[1]!.y).not.toBe(baseY)
  })

  it('scales vertical dodge with dodgeGapEm', () => {
    const font = 16
    const baseY = 100
    const tight = [
      { x: 40, y: baseY, text: 'Sweet', side: 'above' as const },
      { x: 52, y: baseY, text: 'Roses', side: 'above' as const },
    ]
    const wide = [
      { x: 40, y: baseY, text: 'Sweet', side: 'above' as const },
      { x: 52, y: baseY, text: 'Roses', side: 'above' as const },
    ]
    resolveStraightLyricLaneOverlaps(tight, {
      fontPx: font,
      dodgeGapEm: 0.5,
      maxBackshiftEm: 0,
    })
    resolveStraightLyricLaneOverlaps(wide, {
      fontPx: font,
      dodgeGapEm: 1.8,
      maxBackshiftEm: 0,
    })
    expect(baseY - wide[1]!.y).toBeGreaterThan(baseY - tight[1]!.y)
  })
})
