/** Keyboard note entry (letters, Tab advance, scale / octave steps) for Tag Studio. */

import { lazyFn, type StoreDeps } from './deps'

import { keyAtTick } from '../../lib/tagRoll/keyMap'

import {
  letterToMidi,
  neighborSlot,
  nextScaleTone,
  noteStartingAt,
  planOverwrite,
  shiftOctave,
  slotsForPart,
  type EntryKey,
  type EntryLetter,
} from '../../lib/tagRoll/noteEntry'

import { ensureLengthForNote } from '../../lib/tagRoll/snap'

import { measureTicks } from '../../lib/tagRoll/tempoMap'

import { sanitizeNoteTies } from '../../lib/tagRoll/noteTies'

import type { TagRollNote, TagRollProject } from '../../lib/tagRoll/types'

import { TAG_ROLL_MIDI_MAX, TAG_ROLL_MIDI_MIN } from '../../lib/tagRoll/types'

import { now, svc } from './runtime'

/** Fallback register per part name when a part has no earlier note. */
function fallbackCenterForPart(name: string | undefined): number {
  switch ((name ?? '').trim().toLowerCase()) {
    case 'bass':
      return 48
    case 'bari':
    case 'baritone':
      return 55
    case 'tenor':
      return 64
    default:
      return 60
  }
}

export function entryKeyForProject(p: TagRollProject, tick: number): EntryKey {
  return keyAtTick(tick, p.keyMarkers, {
    tonality: p.tonality,
    tonalityMode: p.tonalityMode,
    preferFlats: p.preferFlats,
  })
}

export function createTagRollNoteEntryActions(deps: StoreDeps) {
  const current = deps.current
  const noteEntryActive = deps.noteEntryActive
  const entryAccidental = deps.entryAccidental
  const entryOctaveShift = deps.entryOctaveShift
  const addDurationTicks = deps.addDurationTicks
  const selectedNoteIds = deps.selectedNoteIds
  const selectedExpressionId = deps.selectedExpressionId
  const patchView = lazyFn(() => deps.patchView)
  const pushHistory = lazyFn(() => deps.pushHistory)
  const scheduleSave = lazyFn(() => deps.scheduleSave)
  const selectNote = lazyFn(() => deps.selectNote)
  const clearNoteSelection = lazyFn(() => deps.clearNoteSelection)
  const setPlayheadTick = lazyFn(() => deps.setPlayheadTick)
  const updateNote = lazyFn(() => deps.updateNote)
  const markSheetMeasuresDirtyFromTickRange = lazyFn(
    () => deps.markSheetMeasuresDirtyFromTickRange,
  )

  function resetPending(): void {
    entryAccidental.value = 0
    entryOctaveShift.value = 0
  }

  function setNoteEntryActive(on: boolean): void {
    const p = current.value
    if (on) {
      if (!p) return
      noteEntryActive.value = true
      resetPending()
      // Entry edits the roll in compose mode.
      patchView({ mode: 'compose', scoreSurface: 'roll' })
    } else {
      noteEntryActive.value = false
      resetPending()
    }
  }

  function toggleNoteEntry(): void {
    setNoteEntryActive(!noteEntryActive.value)
  }

  /** Active part's selected note (single), when it belongs to the active part. */
  function selectedEntryNote(): TagRollNote | null {
    const p = current.value
    const id = selectedNoteIds.value[selectedNoteIds.value.length - 1]
    if (!p || !id) return null
    return p.notes.find((n: TagRollNote) => n.id === id) ?? null
  }

  function dirty(start: number, dur: number): void {
    markSheetMeasuresDirtyFromTickRange(start, start + Math.max(1, dur))
  }

  /** Place a note for `letter` at the playhead on the active part (overwrite). */
  function enterNoteAtCursor(letter: EntryLetter): TagRollNote | null {
    const p = current.value
    if (!p) return null
    const part = p.parts.find((x: { id: string }) => x.id === p.view.activePartId) ?? p.parts[0]
    if (!part) return null
    const startTick = Math.max(0, Math.round(p.view.playheadTick))
    const durationTicks = Math.max(1, Math.round(addDurationTicks.value))

    const prior = p.notes
      .filter((n: TagRollNote) => n.partId === part.id && n.startTick < startTick)
      .sort(
        (a: TagRollNote, b: TagRollNote) =>
          b.startTick - a.startTick || b.midi - a.midi,
      )[0]
    const key = entryKeyForProject(p, startTick)
    const midi = letterToMidi(letter, key, {
      accidental: entryAccidental.value,
      octaveShift: entryOctaveShift.value,
      refMidi: prior?.midi ?? null,
      fallbackCenter: fallbackCenterForPart(part.name),
    })
    resetPending()

    pushHistory()
    const plan = planOverwrite(p.notes, part.id, startTick, durationTicks)
    const removed = new Set(plan.remove)
    const patchById = new Map(plan.patch.map((x) => [x.id, x]))
    for (const n of p.notes) {
      if (removed.has(n.id) || patchById.has(n.id)) dirty(n.startTick, n.durationTicks)
    }
    const note: TagRollNote = {
      id: svc().idGen.next('trn'),
      partId: part.id,
      midi,
      startTick,
      durationTicks,
    }
    const tails: TagRollNote[] = plan.tails.map((t) => {
      const { tie: _tie, tuplet: _tuplet, ...rest } = t.source
      return {
        ...rest,
        id: svc().idGen.next('trn'),
        startTick: t.startTick,
        durationTicks: t.durationTicks,
      }
    })
    const nextNotes = [
      ...p.notes
        .filter((n: TagRollNote) => !removed.has(n.id))
        .map((n: TagRollNote) => {
          const patch = patchById.get(n.id)
          if (!patch) return n
          return {
            ...n,
            ...(patch.startTick != null ? { startTick: patch.startTick } : {}),
            ...(patch.durationTicks != null ? { durationTicks: patch.durationTicks } : {}),
          }
        }),
      ...tails,
      note,
    ]
    const lengthTicks = ensureLengthForNote(
      p.lengthTicks,
      startTick,
      durationTicks,
      measureTicks(p.timeSignature),
    )
    current.value = {
      ...p,
      notes: sanitizeNoteTies(nextNotes),
      // Same cleanup as deleteNotes: drop melody handoffs that referenced removed notes.
      melodyPasses: (p.melodyPasses ?? []).filter(
        (l: { fromNoteId: string; toNoteId: string }) =>
          !removed.has(l.fromNoteId) && !removed.has(l.toNoteId),
      ),
      lengthTicks,
      view: { ...p.view, mode: 'compose' },
      updatedAt: now(),
    }
    dirty(startTick, durationTicks)
    selectNote(note.id)
    selectedExpressionId.value = null
    scheduleSave()
    return note
  }

  /**
   * Tab: after a note, move to its end; on an empty slot, enter a rest
   * (advance by the entering duration). Selection clears either way.
   */
  function advanceEntryCursor(): number | null {
    const p = current.value
    if (!p) return null
    const sel = selectedEntryNote()
    const from = Math.round(p.view.playheadTick)
    let target: number
    if (sel) {
      target = sel.startTick + sel.durationTicks
    } else {
      target = from + Math.max(1, Math.round(addDurationTicks.value))
    }
    clearNoteSelection()
    setPlayheadTick(target, { snap: false })
    return target
  }

  /** Move the entry cursor to the previous / next slot; select a note there. */
  function stepEntrySlot(dir: -1 | 1): boolean {
    const p = current.value
    if (!p) return false
    const partId = p.view.activePartId ?? p.parts[0]?.id
    if (!partId) return false
    const slots = slotsForPart(p.notes, partId, p.lengthTicks)
    const from = Math.round(p.view.playheadTick)
    const target = neighborSlot(slots, from, dir)
    if (target == null) return false
    setPlayheadTick(target, { snap: false })
    const hit = noteStartingAt(p.notes, partId, target)
    if (hit) selectNote(hit.id)
    else clearNoteSelection()
    return true
  }

  /** Move the selected note to the next / previous scale tone. Returns new midi. */
  function stepSelectedScaleTone(dir: -1 | 1): number | null {
    const p = current.value
    const n = selectedEntryNote()
    if (!p || !n) return null
    const next = nextScaleTone(n.midi, entryKeyForProject(p, n.startTick), dir)
    if (next == null) return null
    updateNote(n.id, { midi: next })
    return next
  }

  /** Shift the selected note by an octave; with none selected, bias the next entry. */
  function shiftEntryOctave(dir: -1 | 1): number | null {
    const n = selectedEntryNote()
    if (!n) {
      entryOctaveShift.value = Math.max(-3, Math.min(3, entryOctaveShift.value + dir))
      return null
    }
    const next = shiftOctave(n.midi, dir)
    if (next == null) return null
    updateNote(n.id, { midi: next })
    return next
  }

  /** `+` / `-`: raise/lower the selected note a semitone, or arm for the next letter. */
  function nudgeEntryAccidental(delta: -1 | 1): number | null {
    const n = selectedEntryNote()
    if (!n) {
      entryAccidental.value = Math.max(-1, Math.min(1, entryAccidental.value + delta))
      return null
    }
    const next = Math.max(TAG_ROLL_MIDI_MIN, Math.min(TAG_ROLL_MIDI_MAX, n.midi + delta))
    if (next === n.midi) return null
    updateNote(n.id, { midi: next })
    return next
  }

  const actions = {
    setNoteEntryActive,
    toggleNoteEntry,
    enterNoteAtCursor,
    advanceEntryCursor,
    stepEntrySlot,
    stepSelectedScaleTone,
    shiftEntryOctave,
    nudgeEntryAccidental,
  }
  Object.assign(deps, actions)

  function bindWatches(): void {}

  return { actions, bindWatches }
}
