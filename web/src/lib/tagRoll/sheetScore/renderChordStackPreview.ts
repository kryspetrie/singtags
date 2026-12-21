/**
 * Engrave a single chord stack as quarter notes on the project's staves.
 * Silent voices are omitted so the preview never draws rests.
 */
import { Factory, Voice, type Stave, type StaveNote } from 'vexflow'
import type { ChordStackPreview } from '../chordStackPreview'
import type { TagRollProject } from '../types'
import { applySheetAccidentals, sheetKeySpecAtTick } from './sheetAccidentals'
import { spellWrittenMidi, spelledPitchToVexKey } from './sheetPitchSpelling'
import { clefSpec } from './vexScoreEngrave'
import { ensureVexFonts } from './vexScoreFonts'
import { vexNoteClef } from './sheetVoiceNotes'
import type { SheetStaffSpec } from './types'

const STAFF_GAP = 84
const WIDTH = 248
const LEFT = 10

function keysForVoice(
  preview: ChordStackPreview,
  staff: SheetStaffSpec,
  voice: 1 | 2,
  project: TagRollProject,
): { keys: string[]; color: string } {
  const hits = preview.notes
    .filter((n) => n.staffId === staff.id && n.voice === voice)
    .sort((a, b) => a.writtenMidi - b.writtenMidi)
  return {
    keys: hits.map((n) =>
      spelledPitchToVexKey(
        spellWrittenMidi(n.writtenMidi, project, preview.tick, preview.detectSegments),
      ),
    ),
    color: hits[0]?.color ?? '#111',
  }
}

function makeNote(
  factory: Factory,
  keys: string[],
  staff: SheetStaffSpec,
  stemUp: boolean,
  color: string,
): StaveNote {
  const note = factory.StaveNote({
    keys,
    duration: 'q',
    clef: vexNoteClef(staff.clef),
    stemDirection: stemUp ? 1 : -1,
  })
  note.setStyle({ fillStyle: color, strokeStyle: color })
  return note
}

export async function renderChordStackPreview(opts: {
  host: HTMLElement
  project: TagRollProject
  preview: ChordStackPreview
}): Promise<void> {
  await ensureVexFonts()
  const { host, project, preview } = opts
  host.replaceChildren()
  if (!host.id) host.id = `chord-preview-${Math.random().toString(36).slice(2, 10)}`

  const staves = preview.staves.length ? preview.staves : []
  const height = Math.max(148, 28 + Math.max(1, staves.length) * STAFF_GAP)
  const factory = new Factory({
    renderer: { elementId: host.id, width: WIDTH, height },
  })
  const keySpec = sheetKeySpecAtTick(project, preview.tick)

  staves.forEach((staff, i) => {
    const y = 18 + i * STAFF_GAP
    const spec = clefSpec(staff.clef)
    const stave: Stave = factory.Stave({ x: LEFT, y, width: WIDTH - LEFT * 2 })
    stave.addClef(spec.clef, undefined, spec.annotation)
    stave.addKeySignature(keySpec)
    stave.setContext(factory.getContext()).draw()

    const voices: Voice[] = []
    for (const slot of staff.voices) {
      const { keys, color } = keysForVoice(preview, staff, slot.voice, project)
      if (!keys.length) continue
      const note = makeNote(factory, keys, staff, slot.voice === 1, color)
      const v = factory
        .Voice({ time: { numBeats: 1, beatValue: 4 } })
        .setMode(Voice.Mode.SOFT)
        .addTickables([note])
      voices.push(v)
    }
    if (!voices.length) return
    applySheetAccidentals(voices, keySpec)
    factory.Formatter().joinVoices(voices).format(voices, WIDTH - 88)
    for (const v of voices) v.draw(factory.getContext(), stave)
  })
}
