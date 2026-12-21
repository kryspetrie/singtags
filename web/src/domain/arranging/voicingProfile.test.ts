/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest'
import {
  clampMidiToPart,
  defaultVoicingProfile,
  midiFitsPartBands,
  normalizeVoicingProfile,
  outerSpanOk,
  voicingProfileFromPreset,
  withCustomVoicingProfile,
} from './voicingProfile'
import { VOICING_PRESET_CHIPS } from './voicingPresetChips'

describe('voicingProfile', () => {
  it('TTBB preset clamps bass into band', () => {
    const p = voicingProfileFromPreset('ttbb')
    expect(clampMidiToPart('bass', 40, p)).toBeGreaterThanOrEqual(p.parts.bass.min)
    expect(clampMidiToPart('tenor', 90, p)).toBeLessThanOrEqual(p.parts.tenor.max)
  })

  it('SATB maps wider outer span than TTBB', () => {
    const ttbb = voicingProfileFromPreset('ttbb')
    const satb = voicingProfileFromPreset('satb')
    expect(satb.maxOuterSpan).toBeGreaterThan(ttbb.maxOuterSpan)
    expect(outerSpanOk({ bass: 48, bari: 55, lead: 60, tenor: 72 }, satb)).toBe(true)
  })

  it('editing bands marks custom', () => {
    const base = defaultVoicingProfile()
    const next = withCustomVoicingProfile(base, {
      parts: { ...base.parts, bass: { min: 42, max: 58 } },
    })
    expect(next.presetId).toBe('custom')
    expect(next.parts.bass.min).toBe(42)
  })

  it('normalize recovers missing prefs', () => {
    const n = normalizeVoicingProfile({ presetId: 'ssaa' })
    expect(n.presetId).toBe('ssaa')
    expect(n.parts.tenor.max).toBeGreaterThan(80)
  })

  it('midiFitsPartBands enforces bands and max outer span (Lead free)', () => {
    const p = voicingProfileFromPreset('ttbb')
    expect(
      midiFitsPartBands({ bass: 48, bari: 55, lead: 90, tenor: 67 }, p),
    ).toBe(true)
    expect(
      midiFitsPartBands({ bass: 36, bari: 55, lead: 60, tenor: 67 }, p),
    ).toBe(false)
    expect(
      midiFitsPartBands({ bass: 48, bari: 55, lead: 60, tenor: 80 }, p),
    ).toBe(false)
  })
})

describe('Tag preset', () => {
  it('is wider than TTBB on bass floor, tenor ceiling and outer span, and allows spread', () => {
    const ttbb = voicingProfileFromPreset('ttbb')
    const tag = voicingProfileFromPreset('tag')
    expect(tag.presetId).toBe('tag')
    expect(tag.parts.bass.min).toBeLessThan(ttbb.parts.bass.min)
    expect(tag.parts.tenor.max).toBeGreaterThan(ttbb.parts.tenor.max)
    expect(tag.maxOuterSpan).toBeGreaterThan(ttbb.maxOuterSpan)
    expect(tag.allowSpread).toBe(true)
  })

  it('stays "tag" through normalize and a JSON round trip (saved prefs)', () => {
    const tag = voicingProfileFromPreset('tag')
    expect(normalizeVoicingProfile({ presetId: 'tag' })).toEqual(tag)
    expect(normalizeVoicingProfile(JSON.parse(JSON.stringify(tag)))).toEqual(tag)
  })

  it('becomes custom when a band is edited', () => {
    const tag = voicingProfileFromPreset('tag')
    const edited = normalizeVoicingProfile({ ...tag, parts: { ...tag.parts, bass: { min: 42, max: 60 } } })
    expect(edited.presetId).toBe('custom')
  })

  it('accepts shells TTBB rejects: low bass and a high tenor with a wide outer span', () => {
    const ttbb = voicingProfileFromPreset('ttbb')
    const tag = voicingProfileFromPreset('tag')
    const low = { bass: 40, bari: 52, lead: 57, tenor: 64 }
    const high = { bass: 52, bari: 62, lead: 67, tenor: 82 }
    for (const m of [low, high]) {
      expect(midiFitsPartBands(m, ttbb)).toBe(false)
      expect(midiFitsPartBands(m, tag)).toBe(true)
    }
  })

  it('every preset chip maps to a real preset', () => {
    expect(VOICING_PRESET_CHIPS.map((c) => c.id)).toEqual(['ttbb', 'tag', 'satb', 'ssaa'])
    for (const chip of VOICING_PRESET_CHIPS) {
      expect(voicingProfileFromPreset(chip.id).presetId).toBe(chip.id)
    }
  })
})
