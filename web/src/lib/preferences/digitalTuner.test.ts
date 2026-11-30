/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it, beforeEach } from 'vitest'
import {
  clampDetectionThreshold,
  defaultDigitalTunerPrefs,
  normalizeDigitalTunerPrefs,
  saveDigitalTunerPrefs,
  loadDigitalTunerPrefs,
} from './digitalTuner'
import { DIGITAL_TUNER_PREFS_KEY } from './keys'

describe('digitalTuner prefs', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('normalizes corrupt values to safe defaults', () => {
    const n = normalizeDigitalTunerPrefs({
      fftSize: 999,
      inTuneWindowCents: -3,
      customOffsetsCents: [1, 2],
      a4Hz: 'nope',
      keyPc: 15,
    })
    expect(n.fftSize).toBe(4096)
    expect(n.inTuneWindowCents).toBe(1)
    expect(n.customOffsetsCents).toHaveLength(12)
    expect(n.a4Hz).toBe('followPitchPipe')
    expect(n.keyPc).toBe(3)
  })

  it('round-trips through localStorage', () => {
    const prefs = defaultDigitalTunerPrefs()
    prefs.inTuneWindowCents = 8
    prefs.moodMehCents = 22
    prefs.tuneDisplay = 'scope'
    prefs.detectionThreshold = 0.7
    saveDigitalTunerPrefs(prefs)
    expect(localStorage.getItem(DIGITAL_TUNER_PREFS_KEY)).toBeTruthy()
    const loaded = loadDigitalTunerPrefs()
    expect(loaded.inTuneWindowCents).toBe(8)
    expect(loaded.moodMehCents).toBe(22)
    expect(loaded.tuneDisplay).toBe('scope')
    expect(loaded.detectionThreshold).toBe(0.7)
  })

  it('keeps mood meh ceiling at least the in-tune window', () => {
    expect(normalizeDigitalTunerPrefs({ inTuneWindowCents: 20, moodMehCents: 5 }).moodMehCents).toBe(
      20,
    )
    expect(defaultDigitalTunerPrefs().moodMehCents).toBe(30)
  })

  it('clamps detection threshold', () => {
    expect(clampDetectionThreshold(0.01)).toBe(0.15)
    expect(clampDetectionThreshold(2)).toBe(0.9)
    expect(normalizeDigitalTunerPrefs({ detectionThreshold: 0.62 }).detectionThreshold).toBe(0.62)
  })

  it('defaults multi-F0 salience independently of clarity', () => {
    const n = normalizeDigitalTunerPrefs({ detectionThreshold: 0.8 })
    expect(n.detectionThreshold).toBe(0.8)
    expect(n.multiF0SalienceFloor).toBe(0.4)
    expect(
      normalizeDigitalTunerPrefs({ multiF0SalienceFloor: 0.5 }).multiF0SalienceFloor,
    ).toBe(0.5)
  })

  it('normalizes session / strobe prefs', () => {
    const n = normalizeDigitalTunerPrefs({
      strobeStyle: 'radial',
      sessionStripEnabled: false,
      analyzeSurface: 'spectrogram',
    })
    expect(n.strobeStyle).toBe('radial')
    expect(n.sessionStripEnabled).toBe(false)
    expect(n.analyzeSurface).toBe('spectrogram')
  })

  it('accepts octaves and off scale guide modes', () => {
    expect(normalizeDigitalTunerPrefs({ scaleMode: 'octaves' }).scaleMode).toBe('octaves')
    expect(normalizeDigitalTunerPrefs({ scaleMode: 'off' }).scaleMode).toBe('off')
  })

  it('normalizes pitch hold and smoothing windows', () => {
    expect(normalizeDigitalTunerPrefs({}).pitchHoldMs).toBe(2000)
    expect(normalizeDigitalTunerPrefs({}).pitchSmoothMs).toBe(1000)
    expect(normalizeDigitalTunerPrefs({ pitchHoldMs: 50 }).pitchHoldMs).toBe(200)
    expect(normalizeDigitalTunerPrefs({ pitchHoldMs: 9000 }).pitchHoldMs).toBe(5000)
    expect(normalizeDigitalTunerPrefs({ pitchSmoothMs: -1 }).pitchSmoothMs).toBe(100)
    expect(normalizeDigitalTunerPrefs({ pitchSmoothMs: 0 }).pitchSmoothMs).toBe(100)
    expect(normalizeDigitalTunerPrefs({ pitchSmoothMs: 4000 }).pitchSmoothMs).toBe(3000)
  })

  it('migrates legacy Analyze surfaces', () => {
    expect(normalizeDigitalTunerPrefs({ analyzeSurface: 'chord' }).analyzeSurface).toBe('fft')
    expect(normalizeDigitalTunerPrefs({ analyzeSurface: 'harmonics' }).analyzeSurface).toBe('fft')
    expect(normalizeDigitalTunerPrefs({ analyzeSurface: 'staff' }).analyzeSurface).toBe('hidden')
  })

  it('accepts full hearing pitch range and syncs Spec band', () => {
    const n = normalizeDigitalTunerPrefs({
      pitchRangeId: 'hearing',
      pitchFMinHz: 20,
      pitchFMaxHz: 20_000,
    })
    expect(n.pitchRangeId).toBe('hearing')
    expect(n.pitchFMinHz).toBe(20)
    expect(n.pitchFMaxHz).toBe(20_000)
    expect(n.specFMinHz).toBe(20)
    expect(n.specFMaxHz).toBe(20_000)
  })
})
