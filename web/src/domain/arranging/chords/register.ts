/**
 * Register variants of a placed TTBB shell — for tags that go far up or down.
 *
 * Lead is melody-locked, so octave variants move the *other* voices:
 *   closed    — default close placement
 *   spread    — bari drops an octave (handled by `placeVoicing`'s spread flag)
 *   lowBass   — bass drops an octave (low tag ring)
 *   lowPair   — bass + bari drop an octave (open low shell)
 *   highTenor — tenor climbs an octave (high tag)
 */
import {
  placeVoicingConcert,
  ttbbPartsDistinct,
  type BarbershopChordNature,
  type VoicingPitches,
} from './chords'

export type VoicingRegister = 'closed' | 'spread' | 'lowBass' | 'lowPair' | 'highTenor'

export const VOICING_REGISTERS: readonly VoicingRegister[] = [
  'closed',
  'spread',
  'lowBass',
  'lowPair',
  'highTenor',
]

export const VOICING_REGISTER_LABEL: Record<VoicingRegister, string> = {
  closed: 'Closed',
  spread: 'Spread',
  lowBass: 'Low bass',
  lowPair: 'Low pair',
  highTenor: 'High tenor',
}

export const VOICING_REGISTER_TITLE: Record<VoicingRegister, string> = {
  closed: 'Closed voicing',
  spread: 'Spread voicing — bari an octave lower',
  lowBass: 'Bass an octave lower — low tag ring',
  lowPair: 'Bass and bari an octave lower',
  highTenor: 'Tenor an octave higher — high tag',
}

/** Absolute floor for a shifted bass (D2) and ceiling for a shifted tenor (C6). */
export const REGISTER_BASS_FLOOR = 38
export const REGISTER_TENOR_CEIL = 84

export type ShiftRegister = 'lowBass' | 'lowPair' | 'highTenor'

export function isShiftRegister(r: VoicingRegister | undefined): r is ShiftRegister {
  return r === 'lowBass' || r === 'lowPair' || r === 'highTenor'
}

/** Octave-shift a placed closed stack; null when it leaves the hard floor/ceiling or collides. */
export function shiftRegister(p: VoicingPitches, r: ShiftRegister): VoicingPitches | null {
  const out: VoicingPitches = { ...p }
  if (r === 'lowBass' || r === 'lowPair') out.bass -= 12
  if (r === 'lowPair') out.bari -= 12
  if (r === 'highTenor') out.tenor += 12
  if (out.bass < REGISTER_BASS_FLOOR || out.tenor > REGISTER_TENOR_CEIL) return null
  return ttbbPartsDistinct(out) ? out : null
}

/** `placeVoicingConcert` + register (spread folds into the place call). */
export function placeVoicingConcertRegister(opts: {
  chord: BarbershopChordNature
  rootPc: number
  leadMidi: number
  voicing: string
  register: VoicingRegister
}): VoicingPitches | null {
  const { register, ...rest } = opts
  const base = placeVoicingConcert({ ...rest, spread: register === 'spread' })
  if (!base || !isShiftRegister(register)) return base
  return shiftRegister(base, register)
}
