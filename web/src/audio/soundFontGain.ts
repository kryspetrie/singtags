/**
 * Mix gain → MIDI for the SoundFont piano. MIDI volume (CC7) tops out at unity, so
 * overdrive (mix gain > 1) is carried by note velocity instead.
 */
import { TAG_ROLL_VOLUME_GAIN_CEILING } from '../lib/tagRoll/mix'

export const SF_DEFAULT_VELOCITY = 100
export const SF_MAX_VELOCITY = 127

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n))
}

export function panToCc(pan: number): number {
  return Math.round(clamp01((pan + 1) / 2) * 127)
}

/** CC7 value — capped at unity; gain above 1 does not raise it. */
export function gainToCc(gain: number): number {
  return Math.round(clamp01(Math.min(1, gain)) * 127)
}

/**
 * Note velocity for a mix gain. At or below unity it stays at the default (CC7 does the
 * attenuation). Above unity it rises linearly so the soft-limiter ceiling
 * ({@link TAG_ROLL_VOLUME_GAIN_CEILING}) lands exactly on the max velocity — scaling the
 * default by the gain would clip at 127 well before the fader tops out.
 */
export function gainToVelocity(gain: number): number {
  const g = Number.isNaN(gain) ? 0 : Math.max(0, gain)
  if (g <= 1) return SF_DEFAULT_VELOCITY
  const t = Math.min(1, (g - 1) / (TAG_ROLL_VOLUME_GAIN_CEILING - 1))
  return Math.round(SF_DEFAULT_VELOCITY + (SF_MAX_VELOCITY - SF_DEFAULT_VELOCITY) * t)
}
