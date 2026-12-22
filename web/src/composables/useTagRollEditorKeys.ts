/**
 * Tag Studio editor window keydown — undo/copy/paste, Escape dismissals,
 * transport, Chord Walk, note nav, duration presets, and part hotkeys.
 */
import type { Ref } from 'vue'
import {
  resolveSheetLayoutHotkey,
  sheetLayoutHotkeyContextFromEvent,
  sheetLayoutHotkeyShouldPrevent,
  type SheetLayoutHotkeyAction,
} from '../lib/tagRoll/sheetLayoutHotkeys'
import { findPartByHotkey } from '../lib/tagRoll/partHotkeys'
import { sheetPartVisibilityMixPatch } from '../lib/tagRoll/mix'
import { isHarmonySketchQuality } from '../lib/tagRoll/harmonySketch'
import type { HarmonyAbsorbNeighbor } from '../lib/tagRoll/harmonySketch'
import { isTypingTarget, matchModKey } from '../lib/tagRoll/shortcuts'
import type { useTagRollStore } from '../stores/tagRoll'
import type { usePreferencesStore } from '../stores/preferences'

type TagRollStore = ReturnType<typeof useTagRollStore>
type PrefsStore = ReturnType<typeof usePreferencesStore>

export type TagRollEditorKeysHost = {
  store: TagRollStore
  prefs: PrefsStore
  project: () => TagRollStore['current']
  sheetLayoutEdit: Ref<boolean>
  /** Sheet viewport expose — typed loosely (Vue instance Ref invariance). */
  getSheetViewport: () => {
    getMarkSelection?: () => unknown
    clearMarkSelection?: () => void
    nudgeSelected?: (dx: number, dy: number) => void
    handleLayoutHotkeyAction?: (action: SheetLayoutHotkeyAction) => boolean
  } | null
  sheetSelectedMeasures: Ref<number[]>
  getSheetFormatPanel: () => {
    handleLayoutHotkeyAction?: (action: SheetLayoutHotkeyAction) => boolean
  } | null
  getSheetMeasureLane: () => {
    handleLayoutHotkeyAction?: (action: SheetLayoutHotkeyAction) => boolean
  } | null
  handleNoteEntryKey: (e: KeyboardEvent, readOnly: boolean) => boolean
  harmonizeOpen: Ref<boolean>
  syncSketchToCoachPillars: () => void
  chordWalk: {
    handle: (e: KeyboardEvent, opts?: { mod?: boolean }) => boolean
    chordWalkActive: Ref<boolean>
  }
  onSpaceTransport: () => void
  onEnterTransport: () => void
  tupletEditorOpen: Ref<boolean>
  onTupletEditorClose: () => void
  shortcutsOpen: Ref<boolean>
  titleEditing: Ref<boolean>
  cancelTitleEdit: () => void
  clearRollSelection: () => boolean
  exitSheetLayoutEdit: () => void
  onHarmonizeClose: () => void
  coachOpen: Ref<boolean>
  coachDetached: Ref<boolean>
  onCoachClose: () => void
  partsOpen: Ref<boolean>
  marksOpen: Ref<boolean>
  mixerOpen: Ref<boolean>
  chordPreviewOpen: Ref<boolean>
  onReturnToZero: () => void
  navigateSelectedNote: (key: string) => boolean
  ensureSelectedNoteInView: () => void
  nudgePlayhead: (dir: -1 | 1) => void
  nudgeSelectedNotes: (deltaMidi: number, deltaTicks: number) => void
  onPrevMeasure: () => void
  onNextMeasure: () => void
  onSheetStepStack: (dir: -1 | 1) => void
  toggleDottedDuration: () => void
  nudgeDuration: (dir: -1 | 1) => void
  setDurationPreset: (index: number) => void
  chordDeclaredSegments: Ref<readonly ChordSegNeighbor[]>
  chordDetectSegments: Ref<readonly ChordSegNeighbor[]>
  clearLaneChordSession: () => void
  onStop: () => void
  onAssignMelodyPart: () => void
  toggleHarmonize: () => void
  onHearStack: () => void
  onHearSketchAtPlayhead: () => void
  onCycleDetectedAltAtPlayhead: () => void
}

type ChordSegNeighbor = {
  id: string
  startTick: number
  endTick: number
  rootPc?: number | null
  quality?: string | null
}

export function useTagRollEditorKeys(host: TagRollEditorKeysHost) {
  function onKeyDown(e: KeyboardEvent): void {
    if (isTypingTarget(e.target)) return
    const project = host.project()
    if (!project) return

    const store = host.store
    const prefs = host.prefs
    const mod = matchModKey(e)
    const key = e.key
    const readOnly = project.view.mode === 'view'
    const sheetSurface = readOnly && project.view.scoreSurface === 'sheet'

    // Format / mark layout undo works on the sheet surface (view mode).
    if (mod && key.toLowerCase() === 'z' && e.shiftKey) {
      if (readOnly && !sheetSurface) return
      e.preventDefault()
      store.redo()
      return
    }
    if (mod && key.toLowerCase() === 'z') {
      if (readOnly && !sheetSurface) return
      e.preventDefault()
      store.undo()
      return
    }
    if (mod && key.toLowerCase() === 'y') {
      if (readOnly && !sheetSurface) return
      e.preventDefault()
      store.redo()
      return
    }
    if (mod && key === 'Backspace') {
      if (readOnly) return
      e.preventDefault()
      if (host.harmonizeOpen.value) store.undo()
      else store.cancelLastEdit()
      return
    }

    if (host.handleNoteEntryKey(e, readOnly)) return

    if (sheetSurface && host.sheetLayoutEdit.value) {
      const sheetVp = host.getSheetViewport()
      const markSel = sheetVp?.getMarkSelection?.() ?? null
      const ctx = sheetLayoutHotkeyContextFromEvent(e, {
        markSelected: !!markSel,
        measuresSelected: host.sheetSelectedMeasures.value.length > 0,
      })
      const action = resolveSheetLayoutHotkey(e, ctx)
      if (sheetLayoutHotkeyShouldPrevent(action)) {
        e.preventDefault()
        if (action.type === 'clearMark') {
          sheetVp?.clearMarkSelection?.()
          return
        }
        if (action.type === 'nudgeMark') {
          sheetVp?.nudgeSelected?.(action.dx, action.dy)
          return
        }
        if (!host.getSheetFormatPanel()?.handleLayoutHotkeyAction?.(action)) {
          host.getSheetMeasureLane()?.handleLayoutHotkeyAction?.(action)
        }
        return
      }
    }

    if (mod && (key.toLowerCase() === 'c' || key.toLowerCase() === 'x')) {
      if (readOnly) return
      e.preventDefault()
      if (store.chordsLaneFocused) {
        if (key.toLowerCase() === 'x') {
          if (store.cutSelectedSketchSpans()) host.syncSketchToCoachPillars()
        } else store.copySelectedSketchSpans()
      } else if (key.toLowerCase() === 'x') store.cutSelectedNotes()
      else store.copySelectedNotes()
      return
    }
    if (mod && key.toLowerCase() === 'v') {
      if (readOnly) return
      e.preventDefault()
      if (store.chordsLaneFocused) {
        if (store.pasteSketchSpansAtPlayhead()) host.syncSketchToCoachPillars()
      } else store.pasteNotesAtPlayhead()
      return
    }
    // Sketch split at playhead (blade) — `|` when one span is selected.
    if (!readOnly && (key === '|' || (key === '\\' && e.shiftKey))) {
      if (store.selectedSketchSpanIds.length === 1) {
        e.preventDefault()
        if (store.splitSelectedSketchAtPlayhead()) host.syncSketchToCoachPillars()
        return
      }
    }
    if (mod && key.toLowerCase() === 'a') {
      if (readOnly) return
      e.preventDefault()
      if (store.chordsLaneFocused) {
        store.selectSketchSpans(
          (project.harmonySketch ?? []).filter((s) => s.locked).map((s) => s.id),
        )
        return
      }
      const focus = project.view.focusActivePart ? project.view.activePartId : null
      const ids = project.notes
        .filter((n) => !focus || n.partId === focus)
        .map((n) => n.id)
      store.selectNotes(ids)
      return
    }

    // Chords dock: A / Ctrl+Enter is Lock All — Detected chords in scope into Sketch.
    if (mod && key === 'Enter' && !readOnly && host.chordWalk.handle(e, { mod: true })) return

    if (mod) return

    if (key === ' ' || key === 'Spacebar') {
      e.preventDefault()
      host.onSpaceTransport()
      return
    }
    if (key === 'Enter') {
      // Chords / Coach: Enter = Apply. Else play / pause in place.
      if (host.chordWalk.handle(e)) return
      if (store.selectedTupletId && !host.chordWalk.chordWalkActive.value) {
        e.preventDefault()
        host.tupletEditorOpen.value = true
        return
      }
      e.preventDefault()
      host.onEnterTransport()
      return
    }
    if (key === 'Escape') {
      e.preventDefault()
      // Roles stays open on Esc — only clear the note selection (exit via Roles toggle or ✕).
      if (store.assignNoteRolesActive) {
        store.selectNote(null)
        return
      }
      if (host.tupletEditorOpen.value) {
        host.onTupletEditorClose()
        return
      }
      if (host.shortcutsOpen.value) {
        host.shortcutsOpen.value = false
        return
      }
      if (host.titleEditing.value) {
        host.cancelTitleEdit()
        return
      }
      // Selection first — keep Chords / Coach open until Esc with nothing selected.
      if (host.clearRollSelection()) return
      if (host.sheetLayoutEdit.value) {
        host.exitSheetLayoutEdit()
        return
      }
      if (host.harmonizeOpen.value) {
        host.onHarmonizeClose()
        return
      }
      if (host.coachOpen.value || host.coachDetached.value) {
        host.onCoachClose()
        return
      }
      if (host.partsOpen.value) {
        host.partsOpen.value = false
        return
      }
      if (host.marksOpen.value) {
        host.marksOpen.value = false
        return
      }
      if (host.mixerOpen.value) {
        host.mixerOpen.value = false
        return
      }
      if (host.chordPreviewOpen.value) {
        host.chordPreviewOpen.value = false
        return
      }
      if (store.expressionTool) {
        store.setExpressionTool(null)
        return
      }
      if (store.tupletTool) {
        store.setTupletTool(false)
        return
      }
      if (!prefs.tagRollLyricsLaneCollapsed) {
        prefs.setTagRollLaneCollapsed('lyrics', true)
        return
      }
      return
    }
    if (key === '?' || (key === '/' && e.shiftKey)) {
      e.preventDefault()
      host.shortcutsOpen.value = !host.shortcutsOpen.value
      return
    }
    if (key === 'Home') {
      e.preventDefault()
      host.onReturnToZero()
      return
    }

    // Chord Walk keys (↑↓ [ ] W F H Q everywhere; Tab, ←→ moments, ⇧←→ measure, ;/' quality, +/-, D in the Chords dock).
    if (host.chordWalk.handle(e)) return

    // Alt+←/→ belongs to Chord Walk; never fall through to note nudge / nav.
    if (
      e.altKey &&
      host.chordWalk.chordWalkActive.value &&
      (key === 'ArrowLeft' || key === 'ArrowRight' || e.code === 'ArrowLeft' || e.code === 'ArrowRight')
    ) {
      e.preventDefault()
      return
    }

    if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown') {
      e.preventDefault()
      const mode = project.view.mode
      const hasSel = store.selectedNoteIds.length > 0
      // Sheet view: ←/→ step stacks (+ hear); Shift+←/→ jump measure starts (silent).
      if (sheetSurface && (key === 'ArrowLeft' || key === 'ArrowRight')) {
        if (e.shiftKey) {
          if (key === 'ArrowLeft') host.onPrevMeasure()
          else host.onNextMeasure()
        } else {
          host.onSheetStepStack(key === 'ArrowLeft' ? -1 : 1)
        }
        return
      }
      if (hasSel && e.shiftKey && mode !== 'view') {
        const snap = project.snapTicks || 120
        if (key === 'ArrowLeft') host.nudgeSelectedNotes(0, -snap)
        else if (key === 'ArrowRight') host.nudgeSelectedNotes(0, snap)
        else if (key === 'ArrowUp') host.nudgeSelectedNotes(1, 0)
        else host.nudgeSelectedNotes(-1, 0)
        return
      }
      // Same-part note nav (Coach/Harmonize without the Chords dock). Selection syncs
      // the edit chord; playhead-only moves below do not. Chords dock owns ←/→ for moments.
      if (hasSel && host.navigateSelectedNote(key)) {
        host.ensureSelectedNoteInView()
        return
      }
      if (key === 'ArrowLeft') host.nudgePlayhead(-1)
      else if (key === 'ArrowRight') host.nudgePlayhead(1)
      return
    }
    if (key === ',') {
      e.preventDefault()
      host.nudgePlayhead(-1)
      return
    }
    if (key === '.') {
      e.preventDefault()
      // With notes selected: toggle dotted length. Otherwise nudge the playhead.
      if (!readOnly && store.selectedNoteIds.length) host.toggleDottedDuration()
      else host.nudgePlayhead(1)
      return
    }
    if (key === 'Delete' || key === 'Backspace') {
      if (host.tupletEditorOpen.value) return
      if (readOnly) return
      const exprId = store.selectedExpressionId
      if (exprId) {
        e.preventDefault()
        const marker = project.tempoMarkers.find((m) => m.id === exprId)
        if (marker?.tick === 0) return // never delete the start tempo via keyboard
        if (marker) store.deleteTempoMarker(exprId)
        else store.deleteExpression(exprId)
        return
      }
      if (store.selectedSketchSpanIds.length) {
        e.preventDefault()
        const toNeighbor = (x: ChordSegNeighbor): HarmonyAbsorbNeighbor | null => {
          if (x.rootPc == null) return null
          const q = x.quality ?? 'major'
          const quality = isHarmonySketchQuality(q) ? q : 'major'
          return {
            id: x.id,
            startTick: x.startTick,
            endTick: x.endTick,
            rootPc: x.rootPc,
            quality,
          }
        }
        const removals: Array<{
          id: string
          startTick: number
          endTick: number
          left?: HarmonyAbsorbNeighbor | null
          right?: HarmonyAbsorbNeighbor | null
        }> = []
        for (const list of [host.chordDeclaredSegments.value, host.chordDetectSegments.value]) {
          for (let i = 0; i < list.length; i++) {
            const cur = list[i]!
            if (!store.selectedSketchSpanIds.includes(cur.id)) continue
            removals.push({
              id: cur.id,
              startTick: cur.startTick,
              endTick: cur.endTick,
              left: i > 0 ? toNeighbor(list[i - 1]!) : null,
              right: i < list.length - 1 ? toNeighbor(list[i + 1]!) : null,
            })
          }
        }
        store.deleteSelectedSketchSpans({ removals })
        host.syncSketchToCoachPillars()
        host.clearLaneChordSession()
        return
      }
      if (store.selectedNoteIds.length) {
        e.preventDefault()
        store.deleteSelectedNotes()
      }
      return
    }
    // [/] while Chord Walk (Coach/Chords) cycle inversion — handled above.
    if (key === '[') {
      if (readOnly) return
      e.preventDefault()
      host.nudgeDuration(-1)
      return
    }
    if (key === ']') {
      if (readOnly) return
      e.preventDefault()
      host.nudgeDuration(1)
      return
    }
    if (key === '>') {
      if (readOnly) return
      e.preventDefault()
      host.toggleDottedDuration()
      return
    }

    const lower = key.toLowerCase()
    if (!mod) {
      const part = findPartByHotkey(project.parts, lower)
      if (part) {
        e.preventDefault()
        const sheet =
          project.view.mode === 'view' && project.view.scoreSurface === 'sheet'
        if (sheet) {
          store.patchPartMix(part.id, sheetPartVisibilityMixPatch(part.id, project.mix))
        } else {
          store.setActivePart(part.id)
        }
        return
      }
    }
    if (lower === 'n' && !e.shiftKey && !e.altKey) {
      e.preventDefault()
      store.toggleNoteEntry()
      return
    }
    if (lower === 'v') {
      e.preventDefault()
      store.setMode('view')
      return
    }
    if (lower === 'e') {
      e.preventDefault()
      store.setMode('compose')
      return
    }
    if (lower === 't') {
      e.preventDefault()
      if (e.shiftKey) {
        store.toggleTieSelectedNotes()
        return
      }
      store.setTupletTool(!store.tupletTool)
      return
    }
    if (lower === 'c') {
      e.preventDefault()
      store.cycleActivePart(1)
      return
    }
    if (lower === 'y') {
      e.preventDefault()
      prefs.toggleTagRollLane('lyrics')
      return
    }
    if (lower === 's') {
      e.preventDefault()
      host.onStop()
      return
    }
    if (lower === 'm') {
      e.preventDefault()
      if (store.assignNoteRolesActive) host.onAssignMelodyPart()
      else host.toggleHarmonize()
      return
    }
    if (lower === 'h') {
      e.preventDefault()
      host.onHearStack()
      return
    }
    if (lower === 'j') {
      e.preventDefault()
      host.onHearSketchAtPlayhead()
      return
    }
    if (lower === 'a') {
      e.preventDefault()
      host.onCycleDetectedAltAtPlayhead()
      return
    }
    if (key >= '1' && key <= '6') {
      if (readOnly) return
      e.preventDefault()
      host.setDurationPreset(Number(key) - 1)
    }
  }

  return { onKeyDown }
}
