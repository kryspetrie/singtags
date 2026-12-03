import { describe, expect, it } from 'vitest'
import {
  customPitchRangeMenuLabel,
  matchPitchRangeId,
  migratePitchRangeId,
  normalizePitchBand,
  panPitchBand,
  PITCH_RANGE_PRESETS,
  pitchRangeMenuLabel,
  resolvePitchRange,
  pitchMaxForSampleRate,
  zoomPitchBand,
} from './pitchRange'

describe('pitchRange', () => {
  it('exposes the Voice / Piano / Hearing preset set', () => {
    const ids = PITCH_RANGE_PRESETS.map((p) => p.id)
    expect(ids).toEqual([
      'voice',
      'voiceHarmonics',
      'piano',
      'adultHearing',
      'hearing',
    ])
    expect(resolvePitchRange('voice')).toEqual({ id: 'voice', minHz: 65, maxHz: 800 })
    expect(resolvePitchRange('voiceHarmonics')).toEqual({
      id: 'voiceHarmonics',
      minHz: 65,
      maxHz: 5000,
    })
    expect(resolvePitchRange('piano')).toEqual({ id: 'piano', minHz: 27.5, maxHz: 4186 })
    expect(resolvePitchRange('adultHearing')).toEqual({
      id: 'adultHearing',
      minHz: 40,
      maxHz: 14_000,
    })
    expect(resolvePitchRange('hearing')).toEqual({ id: 'hearing', minHz: 20, maxHz: 20_000 })
  })

  it('resolves named presets and keeps custom Hz', () => {
    expect(matchPitchRangeId(65, 800)).toBe('voice')
    expect(matchPitchRangeId(100, 800)).toBe('custom')
    expect(resolvePitchRange('custom', 100, 800)).toEqual({
      id: 'custom',
      minHz: 100,
      maxHz: 800,
    })
  })

  it('migrates dropped preset ids', () => {
    expect(migratePitchRangeId('bass')).toBe('voice')
    expect(migratePitchRangeId('treble')).toBe('voice')
    expect(migratePitchRangeId('wide')).toBe('adultHearing')
    expect(migratePitchRangeId('music')).toBe('adultHearing')
    expect(migratePitchRangeId('quartet')).toBe('voice')
    expect(migratePitchRangeId('voiceHarmonics')).toBe('voiceHarmonics')
  })

  it('labels ranges with name and Hz band', () => {
    const voice = PITCH_RANGE_PRESETS.find((p) => p.id === 'voice')!
    expect(pitchRangeMenuLabel(voice)).toBe('Voice Fundamentals · 65–800 Hz')
    expect(customPitchRangeMenuLabel(100, 850)).toBe('Custom · 100–850 Hz')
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
