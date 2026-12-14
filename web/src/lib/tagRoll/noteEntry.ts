/**
 * Keyboard note entry (Tag Studio): letter → pitch, scale stepping, entry slots,
 * and one-voice-per-part overwrite planning. Pure — no store / DOM.
 */
import { keyChoiceById, vexKeySpec, type TonalityMode } from './keySignature'
import { midiInScale } from './scaleHighlight'
import type { TagRollNote } from './types'
import { TAG_ROLL_MIDI_MAX, TAG_ROLL_MIDI_MIN } from './types'

export type EntryLetter = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G'

export type EntryKey = {
  tonality: number
  tonalityMode: TonalityMode
  preferFlats: boolean
}

const NATURAL_PC: Record<EntryLetter, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
}

/** Order accidentals appear in key signatures. */
const SHARP_ORDER: readonly EntryLetter[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B']
const FLAT_ORDER: readonly EntryLetter[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F']

export function isEntryLetter(raw: string): raw is EntryLetter {
  return raw.length === 1 && 'ABCDEFG'.includes(raw)
}

export function entryLetterFromKey(key: string): EntryLetter | null {
  const up = key.length === 1 ? key.toUpperCase() : ''
  return isEntryLetter(up) ? up : null
}

/** Semitone offset (-1 / 0 / +1) the key signature applies to each letter. */
export function keySignatureOffsets(key: EntryKey): Record<EntryLetter, number> {
  const out: Record<EntryLetter, number> = { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, G: 0 }
  const choice = keyChoiceById(vexKeySpec(key.tonality, key.preferFlats, key.tonalityMode))
  const n = choice?.accidentals ?? 0
  if (n <= 0) return out
  const flats = choice?.preferFlats ?? key.preferFlats
  const order = flats ? FLAT_ORDER : SHARP_ORDER
  const delta = flats ? -1 : 1
  for (let i = 0; i < Math.min(7, n); i++) out[order[i]!] = delta
  return out
}

/**
 * Pitch class for a letter in `key`, plus a pending nudge in semitones
 * (sharp = +1, flat = −1) applied on top of the signature default.
 */
export function letterPitchClass(letter: EntryLetter, key: EntryKey, accidental = 0): number {
  const offs = keySignatureOffsets(key)
  return (((NATURAL_PC[letter] + offs[letter] + accidental) % 12) + 12) % 12
}

function clampMidi(m: number): number {
  return Math.max(TAG_ROLL_MIDI_MIN, Math.min(TAG_ROLL_MIDI_MAX, m))
}

/**
 * Octave placement for a pitch class: nearest to `refMidi` (ties go up),
 * else nearest to `fallbackCenter`. `octaveShift` adds whole octaves after.
 */
export function placePitchClass(
  pc: number,
  opts: { refMidi?: number | null; fallbackCenter?: number; octaveShift?: number },
): number {
  const ref = opts.refMidi ?? opts.fallbackCenter ?? 60
  const base = Math.floor(ref / 12) * 12 + pc
  let best = base
  let bestDist = Infinity
  for (const cand of [base - 12, base, base + 12]) {
    const d = Math.abs(cand - ref)
    if (d < bestDist || (d === bestDist && cand > best)) {
      best = cand
      bestDist = d
    }
  }
  let out = best + 12 * Math.round(opts.octaveShift ?? 0)
  // Pull back into the roll range by whole octaves.
  while (out > TAG_ROLL_MIDI_MAX) out -= 12
  while (out < TAG_ROLL_MIDI_MIN) out += 12
  return clampMidi(out)
}

/** Full letter → MIDI. */
export function letterToMidi(
  letter: EntryLetter,
  key: EntryKey,
  opts: {
    accidental?: number
    refMidi?: number | null
    fallbackCenter?: number
    octaveShift?: number
  } = {},
): number {
  return placePitchClass(letterPitchClass(letter, key, opts.accidental ?? 0), opts)
}

/** Next / previous pitch in the key's scale (null at the roll edge). */
export function nextScaleTone(midi: number, key: EntryKey, dir: -1 | 1): number | null {
  let m = Math.round(midi)
  for (let i = 0; i < 12; i++) {
    m += dir
    if (m < TAG_ROLL_MIDI_MIN || m > TAG_ROLL_MIDI_MAX) return null
    if (midiInScale(m, key.tonality, key.tonalityMode)) return m
  }
  return null
}

/** Shift by octaves, clamped to range (null when it would leave the roll). */
export function shiftOctave(midi: number, dir: -1 | 1): number | null {
  const next = Math.round(midi) + 12 * dir
  if (next < TAG_ROLL_MIDI_MIN || next > TAG_ROLL_MIDI_MAX) return null
  return next
}

/**
 * Slot boundaries on a part: 0, every note start, and every note end
 * (so gaps/rests have a slot at their start).
 */
export function slotsForPart(
  notes: readonly TagRollNote[],
  partId: string,
  lengthTicks: number,
): number[] {
  const set = new Set<number>([0])
  for (const n of notes) {
    if (n.partId !== partId) continue
    set.add(n.startTick)
    const end = n.startTick + n.durationTicks
    if (end <= lengthTicks) set.add(end)
  }
  return [...set].sort((a, b) => a - b)
}

/** Previous / next slot strictly before / after `tick`. */
export function neighborSlot(slots: readonly number[], tick: number, dir: -1 | 1): number | null {
  if (dir > 0) {
    for (const s of slots) if (s > tick) return s
    return null
  }
  for (let i = slots.length - 1; i >= 0; i--) {
    if (slots[i]! < tick) return slots[i]!
  }
  return null
}

/** Note on `partId` that starts exactly at `tick` (lowest midi if stacked). */
export function noteStartingAt(
  notes: readonly TagRollNote[],
  partId: string,
  tick: number,
): TagRollNote | null {
  const hits = notes
    .filter((n) => n.partId === partId && n.startTick === tick)
    .sort((a, b) => a.midi - b.midi || a.id.localeCompare(b.id))
  return hits[0] ?? null
}

export type OverwritePatch = { id: string; startTick?: number; durationTicks?: number }
export type OverwriteTail = { source: TagRollNote; startTick: number; durationTicks: number }

export type OverwritePlan = {
  remove: string[]
  patch: OverwritePatch[]
  /** Remainders created when a note straddles the whole entered range. */
  tails: OverwriteTail[]
}

/**
 * Make room for [start, start+duration) on one part (monophonic overwrite):
 * trim tails, trim heads, drop fully covered notes, split straddlers.
 */
export function planOverwrite(
  notes: readonly TagRollNote[],
  partId: string,
  start: number,
  duration: number,
): OverwritePlan {
  const end = start + duration
  const plan: OverwritePlan = { remove: [], patch: [], tails: [] }
  for (const n of notes) {
    if (n.partId !== partId) continue
    const nStart = n.startTick
    const nEnd = n.startTick + n.durationTicks
    if (nEnd <= start || nStart >= end) continue
    if (nStart >= start && nEnd <= end) {
      plan.remove.push(n.id)
    } else if (nStart < start && nEnd > end) {
      plan.patch.push({ id: n.id, durationTicks: start - nStart })
      plan.tails.push({ source: n, startTick: end, durationTicks: nEnd - end })
    } else if (nStart < start) {
      plan.patch.push({ id: n.id, durationTicks: start - nStart })
    } else {
      plan.patch.push({ id: n.id, startTick: end, durationTicks: nEnd - end })
    }
  }
  return plan
}
