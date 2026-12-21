/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest'
import {
  chordsHowTo,
  formatHowToPlain,
  harmonyStripHowTo,
  HARMONIZE_HOWTO,
  HARMONY_STRIP_HOWTO,
  ROLES_HOWTO,
  SKETCH_LANE_HOWTO,
} from './harmonyHowTo'

describe('harmonyHowTo', () => {
  it('covers Harmonize modes briefly', () => {
    const text = formatHowToPlain(HARMONIZE_HOWTO)
    expect(text).toMatch(/\bSketch\b/)
    expect(text).toMatch(/\bStack\b/)
    expect(text).toMatch(/\bCatalog\b/)
    expect(text).toMatch(/\bCoach\b/)
    expect(text).toMatch(/Melody/)
  })

  it('gives short overviews for each bottom lane', () => {
    const text = formatHowToPlain(HARMONY_STRIP_HOWTO)
    expect(text).toMatch(/^Sketch\n/m)
    expect(text).toMatch(/^Detected\n/m)
    expect(text).toMatch(/^Coach\n/m)
    expect(text).toMatch(/^Lyrics\n/m)
    expect(text).toMatch(/^Mods\n/m)
    // Keep hover tips short — no long procedure dumps.
    expect(text.length).toBeLessThan(900)
  })

  it('covers empty Sketch lane tips', () => {
    const text = formatHowToPlain(SKETCH_LANE_HOWTO)
    expect(text).toMatch(/paint|map/i)
    expect(text).toMatch(/Realize/)
  })

  it('explains the melody part under Roles', () => {
    const text = formatHowToPlain(ROLES_HOWTO)
    expect(text).toMatch(/Lead carries the tune/i)
    expect(text).toMatch(/\bM\b/)
  })

  it('hides Coach copy unless Coach is available (beta)', () => {
    const chords = formatHowToPlain(chordsHowTo(false))
    expect(chords).not.toMatch(/Coach/)
    expect(formatHowToPlain(chordsHowTo(true))).toMatch(/Coach/)
    const strip = formatHowToPlain(harmonyStripHowTo(false))
    expect(strip).not.toMatch(/Coach/)
    expect(strip).toMatch(/^Sketch\n/m)
    expect(formatHowToPlain(harmonyStripHowTo(true))).toMatch(/^Coach\n/m)
  })
})
