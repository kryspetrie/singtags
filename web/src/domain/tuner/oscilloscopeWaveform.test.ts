import { describe, expect, it } from 'vitest'
import {
  buildOscilloscopeSweep,
  findLevelEdgeTrigger,
  findRisingZeroCrossTrigger,
  pushOscilloscopeRing,
  schmittHysteresis,
  zeroCrossFrequencyHz,
} from './oscilloscopeWaveform'

function sine(
  hz: number,
  sr: number,
  sec: number,
  amp = 0.4,
  phase = 0,
  offset = 0,
): Float32Array {
  const n = Math.round(sr * sec)
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    out[i] = offset + amp * Math.sin((2 * Math.PI * hz * i) / sr + phase)
  }
  return out
}

describe('oscilloscopeWaveform', () => {
  it('finds a rising zero-crossing with room for the window', () => {
    const buf = sine(440, 48_000, 0.05)
    const need = Math.round(0.02 * 48_000)
    const idx = findRisingZeroCrossTrigger(buf, need)
    expect(idx).toBeGreaterThanOrEqual(0)
    expect(idx + need).toBeLessThanOrEqual(buf.length)
    expect(buf[idx]!).toBeGreaterThanOrEqual(0)
    expect(buf[idx - 1]!).toBeLessThan(0)
  })

  it('triggers on a raised threshold with Schmitt arming', () => {
    const level = 0.2
    const buf = sine(220, 48_000, 0.08, 0.5)
    const need = Math.round(0.02 * 48_000)
    const hit = findLevelEdgeTrigger(buf, need, { level, edge: 'rising' })
    expect(hit.found).toBe(true)
    expect(buf[hit.index]!).toBeGreaterThanOrEqual(level)
    expect(buf[hit.index - 1]!).toBeLessThan(level)
  })

  it('triggers on a falling edge through a negative threshold', () => {
    const level = -0.15
    const buf = sine(330, 48_000, 0.08, 0.5)
    const need = Math.round(0.02 * 48_000)
    const hit = findLevelEdgeTrigger(buf, need, { level, edge: 'falling' })
    expect(hit.found).toBe(true)
    expect(buf[hit.index]!).toBeLessThanOrEqual(level)
    expect(buf[hit.index - 1]!).toBeGreaterThan(level)
  })

  it('rejects chatter around the threshold without arming excursion', () => {
    // Tiny noise straddling 0 never goes below −hysteresis → no rising trigger.
    const buf = new Float32Array(2000)
    for (let i = 0; i < buf.length; i++) buf[i] = (i % 2 === 0 ? -0.002 : 0.002)
    const hit = findLevelEdgeTrigger(buf, 500, {
      level: 0,
      edge: 'rising',
      hysteresis: 0.02,
    })
    expect(hit.found).toBe(false)
  })

  it('estimates frequency from zero crossings near the tone', () => {
    const buf = sine(440, 48_000, 0.1)
    const hz = zeroCrossFrequencyHz(buf, 48_000)
    expect(hz).not.toBeNull()
    expect(Math.abs(hz! - 440)).toBeLessThan(8)
  })

  it('builds a triggered auto sweep of the requested duration', () => {
    const buf = sine(220, 48_000, 0.08)
    const sweep = buildOscilloscopeSweep(buf, 48_000, {
      timeWindowMs: 20,
      mode: 'auto',
      level: 0,
      edge: 'rising',
    })
    expect(sweep.samples.length).toBeGreaterThan(800)
    expect(sweep.samples.length).toBeLessThan(1100)
    expect(sweep.triggered).toBe(true)
    expect(sweep.zcHz).not.toBeNull()
  })

  it('auto free-runs when the threshold is above the signal', () => {
    const buf = sine(220, 48_000, 0.08, 0.2)
    const sweep = buildOscilloscopeSweep(buf, 48_000, {
      timeWindowMs: 20,
      mode: 'auto',
      level: 0.9,
      edge: 'rising',
    })
    expect(sweep.triggered).toBe(false)
    expect(sweep.samples.length).toBeGreaterThan(800)
  })

  it('normal mode returns empty samples on a miss', () => {
    const buf = sine(220, 48_000, 0.08, 0.2)
    const sweep = buildOscilloscopeSweep(buf, 48_000, {
      timeWindowMs: 20,
      mode: 'normal',
      level: 0.9,
      edge: 'rising',
    })
    expect(sweep.triggered).toBe(false)
    expect(sweep.samples.length).toBe(0)
  })

  it('off mode free-runs without marking triggered', () => {
    const buf = sine(220, 48_000, 0.08)
    const sweep = buildOscilloscopeSweep(buf, 48_000, {
      timeWindowMs: 20,
      mode: 'off',
    })
    expect(sweep.triggered).toBe(false)
    expect(sweep.samples.length).toBeGreaterThan(800)
  })

  it('scales hysteresis with peak amplitude', () => {
    expect(schmittHysteresis(0.05)).toBeGreaterThanOrEqual(0.012)
    expect(schmittHysteresis(1)).toBeLessThanOrEqual(0.08)
    expect(schmittHysteresis(1, 0.03)).toBe(0.03)
  })

  it('pushes hops into a fixed ring', () => {
    const ring = new Float32Array(8)
    const filled = { n: 0 }
    pushOscilloscopeRing(ring, filled, [1, 2, 3, 4, 5])
    expect(filled.n).toBe(5)
    pushOscilloscopeRing(ring, filled, [6, 7, 8, 9])
    expect(filled.n).toBe(8)
    expect(Array.from(ring)).toEqual([2, 3, 4, 5, 6, 7, 8, 9])
  })
})
