import { describe, expect, it } from 'vitest'
import {
  matchPitchRangeId,
  normalizePitchBand,
  panPitchBand,
  PITCH_RANGE_PRESETS,
  resolvePitchRange,
  pitchMaxForSampleRate,
  zoomPitchBand,
} from './pitchRange'

describe('pitchRange', () => {
  it('includes full hearing and voice defaults (no quartet)', () => {
    const ids = PITCH_RANGE_PRESETS.map((p) => p.id)
    expect(ids).toContain('hearing')
    expect(ids).toContain('voice')
    expect(ids).not.toContain('quartet')
    expect(ids).toContain('piano')
    const hearing = PITCH_RANGE_PRESETS.find((p) => p.id === 'hearing')!
    expect(hearing.minHz).toBe(20)
    expect(hearing.maxHz).toBe(20_000)
    const voice = PITCH_RANGE_PRESETS.find((p) => p.id === 'voice')!
    expect(voice.minHz).toBe(70)
    expect(voice.maxHz).toBe(700)
  })

  it('resolves named presets and keeps custom Hz', () => {
    expect(resolvePitchRange('voice')).toEqual({ id: 'voice', minHz: 70, maxHz: 700 })
    expect(matchPitchRangeId(70, 700)).toBe('voice')
    expect(matchPitchRangeId(100, 800)).toBe('custom')
    expect(resolvePitchRange('custom', 100, 800)).toEqual({
      id: 'custom',
      minHz: 100,
      maxHz: 800,
    })
  })

  it('normalizes inverted bands', () => {
    const b = normalizePitchBand(2000, 100)
    expect(b.maxHz).toBeGreaterThan(b.minHz)
  })

  it('caps max to nyquist', () => {
    expect(pitchMaxForSampleRate(20_000, 48_000)).toBeLessThan(24_000)
    expect(pitchMaxForSampleRate(700, 48_000)).toBe(700)
  })

  it('zooms out / in around an anchor', () => {
    const out = zoomPitchBand(100, 400, { factor: 2, anchorHz: 200, scale: 'log' })
    expect(out.maxHz - out.minHz).toBeGreaterThan(300)
    expect(out.minHz).toBeLessThan(100)
    expect(out.maxHz).toBeGreaterThan(400)

    const inn = zoomPitchBand(100, 400, { factor: 0.5, anchorHz: 200, scale: 'log' })
    expect(inn.maxHz / inn.minHz).toBeLessThan(400 / 100)
  })

  it('pans the window toward higher frequencies', () => {
    const p = panPitchBand(100, 400, { deltaFraction: 0.25, scale: 'log' })
    expect(p.minHz).toBeGreaterThan(100)
    expect(p.maxHz).toBeGreaterThan(400)
  })
})
