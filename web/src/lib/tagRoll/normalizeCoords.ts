/**
 * Tag Roll MIDI / pixel coordinate helpers.
 */
import { TAG_ROLL_MIDI_MAX, TAG_ROLL_MIDI_MIN, TAG_ROLL_PPQ } from './types'

function clamp(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return lo
  return Math.max(lo, Math.min(hi, n))
}

export function clampTagRollMidi(midi: number): number {
  return clamp(Math.round(midi), TAG_ROLL_MIDI_MIN, TAG_ROLL_MIDI_MAX)
}

/** Pixels per beat from cellW (cellW is px per beat). */
export function ticksToPx(ticks: number, cellW: number, ppq = TAG_ROLL_PPQ): number {
  return (ticks / ppq) * cellW
}

export function pxToTicks(px: number, cellW: number, ppq = TAG_ROLL_PPQ): number {
  if (!(cellW > 0)) return 0
  // Continuous ticks — callers snap with snapTick (floor-to-cell).
  return (px / cellW) * ppq
}

/** Y offset from top of grid (MIDI_MAX at y=0). */
export function midiToY(midi: number, cellH: number, midiMax = TAG_ROLL_MIDI_MAX): number {
  return (midiMax - midi) * cellH
}

/** Pitch for a grid Y: each row owns [midiToY(m), midiToY(m-1)). */
export function yToMidi(y: number, cellH: number, midiMax = TAG_ROLL_MIDI_MAX): number {
  if (!(cellH > 0)) return midiMax
  return clampTagRollMidi(midiMax - Math.floor(Math.max(0, y) / cellH))
}
