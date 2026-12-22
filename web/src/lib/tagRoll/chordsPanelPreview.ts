/**
 * Ghost TTBB for a Chords stack preview.
 */
import type { VoicingPitches } from './harmonizer/chords'
import type { TagRollNote, TagRollPart } from './types'

export type ChordsPreviewGhost = {
  role: 'tenor' | 'bari' | 'bass'
  midi: number
  startTick: number
  durationTicks: number
  color: string
}

export function ghostsFromPlaced(
  pitches: VoicingPitches,
  mel: Pick<TagRollNote, 'startTick' | 'durationTicks'>,
  parts: readonly TagRollPart[],
): ChordsPreviewGhost[] {
  const colorFor = (name: string, fallback: string) =>
    parts.find((p) => p.name === name)?.color ?? fallback
  const base = { startTick: mel.startTick, durationTicks: mel.durationTicks }
  return [
    { role: 'tenor', midi: pitches.tenor, ...base, color: colorFor('Tenor', '#c45c26') },
    { role: 'bari', midi: pitches.bari, ...base, color: colorFor('Bari', '#2f7d4a') },
    { role: 'bass', midi: pitches.bass, ...base, color: colorFor('Bass', '#5b3d8f') },
  ]
}
