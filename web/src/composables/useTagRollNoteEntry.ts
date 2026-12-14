import type { ComputedRef } from 'vue'
import { findPartByHotkey } from '../lib/tagRoll/partHotkeys'
import { resolveNoteEntryKey, type NoteEntryAction } from '../lib/tagRoll/noteEntryKeys'
import type { TagRollProject } from '../lib/tagRoll/types'
import type { useTagRollStore } from '../stores/tagRoll'

/** Editor-owned helpers the Note Entry actions need (audition, scrolling, …). */
export interface TagRollNoteEntryHost {
  store: ReturnType<typeof useTagRollStore>
  project: ComputedRef<TagRollProject | null | undefined>
  /** Chord Walk / dialogs own the keyboard — entry keys step aside. */
  suspended: ComputedRef<boolean>
  /** True while a panel/tool that uses Esc/arrows is open. */
  overlayOpen: () => boolean
  auditionMidi: (midi: number) => unknown
  ensureSelectedNoteInView: () => void
  followTransportPlayhead: (tick: number) => void
  onPrevMeasure: () => void
  onNextMeasure: () => void
}

/**
 * Keyboard note entry glue for the Tag Studio editor: executes resolved
 * {@link NoteEntryAction}s (from keys or dock chips) against the store.
 * Key → action mapping lives in `lib/tagRoll/noteEntryKeys`.
 */
export function useTagRollNoteEntry(host: TagRollNoteEntryHost) {
  const { store } = host

  function runNoteEntryAction(action: NoteEntryAction): void {
    switch (action.type) {
      case 'swallow':
        return
      case 'exit':
        store.setNoteEntryActive(false)
        return
      case 'letter': {
        const n = store.enterNoteAtCursor(action.letter)
        if (n) {
          void host.auditionMidi(n.midi)
          host.ensureSelectedNoteInView()
          host.followTransportPlayhead(n.startTick)
        }
        return
      }
      case 'advance': {
        const tick = store.advanceEntryCursor()
        if (tick != null) host.followTransportPlayhead(tick)
        return
      }
      case 'back':
      case 'slot': {
        const dir = action.type === 'slot' ? action.dir : -1
        if (store.stepEntrySlot(dir)) {
          host.followTransportPlayhead(store.current?.view.playheadTick ?? 0)
          host.ensureSelectedNoteInView()
        }
        return
      }
      case 'measure':
        if (action.dir < 0) host.onPrevMeasure()
        else host.onNextMeasure()
        return
      case 'scale': {
        const midi = store.stepSelectedScaleTone(action.dir)
        if (midi != null) {
          void host.auditionMidi(midi)
          host.ensureSelectedNoteInView()
        }
        return
      }
      case 'octave': {
        const midi = store.shiftEntryOctave(action.dir)
        if (midi != null) {
          void host.auditionMidi(midi)
          host.ensureSelectedNoteInView()
        }
        return
      }
      case 'accidental': {
        const midi = store.nudgeEntryAccidental(action.delta)
        if (midi != null) void host.auditionMidi(midi)
        return
      }
      case 'part': {
        const p = host.project.value
        const part = p ? findPartByHotkey(p.parts, action.letter) : null
        if (part) {
          store.setActivePart(part.id)
          store.clearNoteSelection()
        }
        return
      }
    }
  }

  /** Run the resolved action for a key press. Returns true when handled. */
  function handleNoteEntryKey(e: KeyboardEvent, readOnly: boolean): boolean {
    if (!store.noteEntryActive) return false
    if (readOnly) {
      store.setNoteEntryActive(false)
      return false
    }
    const action = resolveNoteEntryKey(e, {
      active: true,
      readOnly,
      suspended: host.suspended.value,
      hasSelection: store.selectedNoteIds.length > 0,
      overlayOpen: host.overlayOpen(),
    })
    if (!action) return false
    e.preventDefault()
    runNoteEntryAction(action)
    return true
  }

  return { runNoteEntryAction, handleNoteEntryKey }
}
