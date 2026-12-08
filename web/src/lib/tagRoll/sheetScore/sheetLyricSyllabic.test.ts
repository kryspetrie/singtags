import { describe, expect, it } from 'vitest'
import { estimateLyricBackdropWidthPx } from './sheetLyricLanes'
import {
  lyricHyphenCenterX,
  musicXmlSyllabicName,
  parseLyricSyllable,
} from './sheetLyricSyllabic'

describe('sheetLyricSyllabic', () => {
  it('marks trailing hyphen as begin and strips it for display', () => {
    const p = parseLyricSyllable('Love-', false)
    expect(p).toEqual({
      text: 'Love',
      syllabic: 'begin',
      extendAfter: false,
      hyphenAfter: true,
    })
  })

  it('continues a hyphenated word as middle then end', () => {
    const a = parseLyricSyllable('Beau-', false)
    expect(a!.syllabic).toBe('begin')
    expect(a!.hyphenAfter).toBe(true)
    const b = parseLyricSyllable('ti-', true)
    expect(b).toEqual({
      text: 'ti',
      syllabic: 'middle',
      extendAfter: false,
      hyphenAfter: true,
    })
    const c = parseLyricSyllable('ful', true)
    expect(c).toEqual({
      text: 'ful',
      syllabic: 'end',
      extendAfter: false,
      hyphenAfter: false,
    })
  })

  it('treats underscore as extender-only (melisma, not hyphen)', () => {
    const p = parseLyricSyllable('_', true)
    expect(p).toEqual({
      text: '',
      syllabic: 'extend',
      extendAfter: true,
      hyphenAfter: false,
    })
    expect(musicXmlSyllabicName('extend')).toBeNull()
  })

  it('maps single syllables', () => {
    expect(parseLyricSyllable('Hey', false)).toEqual({
      text: 'Hey',
      syllabic: 'single',
      extendAfter: false,
      hyphenAfter: false,
    })
  })

  it('centers a hyphen in the gap between syllable ink edges', () => {
    const font = 16
    const mid = lyricHyphenCenterX(
      40,
      'Beau',
      100,
      'ty',
      font,
      estimateLyricBackdropWidthPx,
    )
    expect(mid).not.toBeNull()
    const left =
      40 + estimateLyricBackdropWidthPx('Beau', font) / 2
    const right =
      100 - estimateLyricBackdropWidthPx('ty', font) / 2
    expect(mid!).toBeCloseTo((left + right) / 2, 5)
  })

  it('returns null when syllables leave no gap for a mid-dash', () => {
    expect(
      lyricHyphenCenterX(40, 'Sweet', 48, 'Roses', 16, estimateLyricBackdropWidthPx),
    ).toBeNull()
  })
})
