import { describe, expect, it } from 'vitest'
import {
  normalizeSheetMusicFont,
  normalizeSheetTextFont,
  quoteCssFontFamily,
  sheetChordLabelFontWeight,
  sheetTextFontCssStack,
  sheetTextFontIdFromVexName,
  vexMusicFontName,
  vexTextFontName,
} from './sheetFonts'

describe('sheetFonts', () => {
  it('normalizes unknown font ids to defaults', () => {
    expect(normalizeSheetMusicFont('nope')).toBe('bravura')
    expect(normalizeSheetTextFont(undefined)).toBe('academico')
  })

  it('maps ids to VexFlow font names', () => {
    expect(vexMusicFontName('petaluma')).toBe('Petaluma')
    expect(vexTextFontName('leland-text')).toBe('Leland Text')
    expect(sheetTextFontIdFromVexName('Roboto Slab')).toBe('roboto-slab')
  })

  it('builds a CSS stack from Format text font', () => {
    expect(quoteCssFontFamily('Roboto Slab')).toBe('"Roboto Slab"')
    expect(sheetTextFontCssStack('roboto-slab')).toMatch(/^"Roboto Slab"/)
    expect(sheetTextFontCssStack('academico')).toMatch(/^Academico/)
    expect(sheetChordLabelFontWeight('detected', 'span')).toBe('650')
    expect(sheetChordLabelFontWeight('sketch', 'boxed')).toBe('700')
  })
})
