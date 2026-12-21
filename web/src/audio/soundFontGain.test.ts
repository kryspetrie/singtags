/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest'
import {
  gainToCc,
  gainToVelocity,
  panToCc,
  SF_DEFAULT_VELOCITY,
  SF_MAX_VELOCITY,
} from './soundFontGain'
import {
  mixVolumeToGain,
  TAG_ROLL_VOLUME_GAIN_CEILING,
  TAG_ROLL_VOLUME_MAX,
} from '../lib/tagRoll/mix'

describe('gainToCc', () => {
  it('scales 0..1 and never exceeds unity (CC7 cannot overdrive)', () => {
    expect(gainToCc(0)).toBe(0)
    expect(gainToCc(0.5)).toBe(64)
    expect(gainToCc(1)).toBe(127)
    expect(gainToCc(1.4)).toBe(127)
    expect(gainToCc(-1)).toBe(0)
  })
})

describe('panToCc', () => {
  it('maps -1..1 onto 0..127 and clamps', () => {
    expect(panToCc(-1)).toBe(0)
    expect(panToCc(0)).toBe(64)
    expect(panToCc(1)).toBe(127)
    expect(panToCc(5)).toBe(127)
  })
})

describe('gainToVelocity', () => {
  it('stays at the default velocity at or below unity (CC7 handles attenuation)', () => {
    for (const g of [0, 0.25, 0.8, 1]) expect(gainToVelocity(g)).toBe(SF_DEFAULT_VELOCITY)
    expect(gainToVelocity(Number.NaN)).toBe(SF_DEFAULT_VELOCITY)
  })

  it('reaches max velocity exactly at the soft-limiter ceiling', () => {
    expect(gainToVelocity(TAG_ROLL_VOLUME_GAIN_CEILING)).toBe(SF_MAX_VELOCITY)
    expect(gainToVelocity(mixVolumeToGain(TAG_ROLL_VOLUME_MAX))).toBe(SF_MAX_VELOCITY)
  })

  it('keeps rising across the whole overdrive range — no early clip', () => {
    // Regression: velocity = 100 × gain clipped at 127 once gain hit 1.27, so the top of
    // the fader (gain up to 1.4) sounded the same as 1.27 for SoundFont voices.
    let prev = gainToVelocity(1)
    for (let g = 1.05; g <= TAG_ROLL_VOLUME_GAIN_CEILING + 1e-9; g += 0.05) {
      const v = gainToVelocity(g)
      expect(v).toBeGreaterThan(prev)
      prev = v
    }
    expect(gainToVelocity(1.3)).toBeLessThan(gainToVelocity(1.4))
  })

  it('never leaves 1..127, even past the ceiling', () => {
    expect(gainToVelocity(10)).toBe(SF_MAX_VELOCITY)
    expect(gainToVelocity(Number.POSITIVE_INFINITY)).toBe(SF_MAX_VELOCITY)
    expect(gainToVelocity(-3)).toBeGreaterThanOrEqual(1)
  })

  it('is monotonic over the full fader range', () => {
    let prev = 0
    for (let v = 0; v <= TAG_ROLL_VOLUME_MAX + 1e-9; v += 0.1) {
      const vel = gainToVelocity(mixVolumeToGain(v))
      expect(vel).toBeGreaterThanOrEqual(prev)
      prev = vel
    }
  })
})
