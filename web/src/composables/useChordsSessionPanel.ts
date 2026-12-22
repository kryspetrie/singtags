/**
 * Panel-side Chords session: stash picks, restore them on walk, Apply all /
 * Reset all, and refuse Done while drafts remain.
 */
import type { ComputedRef, Ref } from 'vue'
import { applyChordsSessionDraft } from '../lib/tagRoll/chordsSessionApply'
import { ghostsFromPlaced, type ChordsPreviewGhost } from '../lib/tagRoll/chordsPanelPreview'
import {
  type ChordsSessionDraft,
} from '../lib/tagRoll/chordsSessionDraft'
import type { HarmonyPreviewBaseline, HarmonyPreviewDraft } from '../lib/tagRoll/harmonyPreviewDraft'
import { natureToSketchQuality, type SketchApplyTarget } from '../lib/tagRoll/harmonySketch'
import {
  BARBERSHOP_CHORDS,
  pcName,
  placeVoicingConcert,
  type BarbershopChordNature,
  type VoicingRegister,
} from '../lib/tagRoll/harmonizer/chords'
import type { ChordsApplyMode } from '../lib/tagRoll/chordsPrefs'
import type { TagRollNote, TagRollPart, TagRollProject } from '../lib/tagRoll/types'
import {
  chordsSessionCloseBlocked,
  chordsSessionDirtyCount,
  chordsSessionDrafts,
  chordsSessionGhosts,
  clearChordsSessionDrafts,
  dropChordsSessionDraft,
  stashChordsSessionDraft,
  toggleChordsSessionDraftAudition,
} from './useChordsSession'

export type ChordsSessionPanelHost = {
  syncingFromSketch: Ref<boolean>
  selectedChord: ComputedRef<BarbershopChordNature | null>
  resolveApplyTarget: () => SketchApplyTarget | null
  currentMomentId: () => string | null
  melodyNote: ComputedRef<TagRollNote | null>
  melodyPart: ComputedRef<TagRollPart | null>
  rootPc: ComputedRef<number>
  baseline: Ref<HarmonyPreviewBaseline | null>
  applyMode: Ref<ChordsApplyMode>
  voicing: Ref<string | null>
  register: Ref<VoicingRegister>
  userEdited: Ref<boolean>
  project: ComputedRef<TagRollProject | null | undefined>
  workspace: Ref<string>
  preferFlats: ComputedRef<boolean>
  rootOffset: Ref<number>
  chordId: Ref<string | null>
  sketchMatchLabel: Ref<string | null>
  seededFromDetected: Ref<boolean>
  noValidChordMessage: Ref<string | null>
  spread: ComputedRef<boolean>
  store: {
    commitHarmonizeAtMelody: Parameters<typeof applyChordsSessionDraft>[0]['commitHarmonizeAtMelody']
    declareHarmonySpan: Parameters<typeof applyChordsSessionDraft>[0]['declareHarmonySpan']
  }
  emitPreview: (draft: HarmonyPreviewDraft | null) => void
  emitGhosts: (ghosts: ChordsPreviewGhost[]) => void
  emitClearGhost: () => void
  emitDeclared: () => void
  pulseSuggest: (tick: number) => void
  preselectFromSketch: () => void
}

export function useChordsSessionPanel(host: ChordsSessionPanelHost) {
  function emitSessionAudition(): void {
    const ghosts = chordsSessionGhosts()
    if (ghosts.length) host.emitGhosts(ghosts as ChordsPreviewGhost[])
    else host.emitClearGhost()
  }

  function clearPreview(): void {
    host.emitPreview(null)
    emitSessionAudition()
  }

  function publishPreview(): void {
    if (host.syncingFromSketch.value) return
    const chord = host.selectedChord.value
    const target = host.resolveApplyTarget()
    if (!chord || !target) {
      clearPreview()
      return
    }
    const mel = host.melodyNote.value
    const quality = natureToSketchQuality(chord.id)
    const momentId =
      host.currentMomentId() ?? target.spanId ?? `harm:${mel?.id ?? 'span'}:${target.startTick}`
    const draft: ChordsSessionDraft = {
      id: target.spanId ?? `harm:${mel?.id ?? 'span'}:${target.startTick}`,
      momentId,
      startTick: target.startTick,
      endTick: target.endTick,
      rootPc: host.rootPc.value,
      quality,
      baseline: host.baseline.value,
      source: 'harmonize',
      natureId: chord.id,
      applyMode: host.applyMode.value,
      voicing: host.voicing.value,
      register: host.register.value,
      spread: host.spread.value,
      melodyNoteId: mel?.id ?? null,
      spanId: target.spanId ?? null,
      ghosts: [],
      userEdited: host.userEdited.value,
    }
    if (host.applyMode.value === 'stack' && host.voicing.value && mel) {
      const pitches = placeVoicingConcert({
        chord,
        rootPc: host.rootPc.value,
        leadMidi: mel.midi,
        voicing: host.voicing.value,
        register: host.register.value,
        clefFamily: host.project.value?.clefFamily ?? 'ttbb',
        melodyStaff: host.melodyPart.value?.midiGroup ?? 'upper',
      })
      if (pitches) {
        draft.ghosts = ghostsFromPlaced(
          pitches,
          { startTick: target.startTick, durationTicks: target.durationTicks },
          host.project.value?.parts ?? [],
        )
      }
    }
    stashChordsSessionDraft(draft)
    host.emitPreview(draft)
    emitSessionAudition()
    if (host.workspace.value === 'suggest') host.pulseSuggest(target.startTick)
  }

  function restoreSessionDraft(draft: ChordsSessionDraft): void {
    const tonality = host.project.value?.tonality ?? 0
    host.syncingFromSketch.value = true
    host.baseline.value = draft.baseline
    host.rootOffset.value = (((draft.rootPc - tonality) % 12) + 12) % 12
    host.chordId.value = draft.natureId
    host.applyMode.value = draft.applyMode
    host.voicing.value = draft.voicing
    host.register.value = draft.register as VoicingRegister
    host.userEdited.value = true
    host.sketchMatchLabel.value = `${pcName(draft.rootPc, host.preferFlats.value)}${BARBERSHOP_CHORDS.find((c) => c.id === draft.natureId)?.notation || ''}`
    host.seededFromDetected.value = false
    host.noValidChordMessage.value = null
    host.syncingFromSketch.value = false
    publishPreview()
  }

  function applySessionDraft(momentId: string): void {
    const draft = chordsSessionDrafts.value.find((d) => d.momentId === momentId)
    if (!draft) return
    const p = host.project.value
    applyChordsSessionDraft(host.store, draft, {
      notes: p?.notes ?? [],
      fallbackMelody: host.melodyNote.value,
      clefFamily: p?.clefFamily ?? 'ttbb',
      melodyStaff: host.melodyPart.value?.midiGroup ?? 'upper',
      history: true,
    })
    dropChordsSessionDraft(momentId)
    host.emitDeclared()
    host.preselectFromSketch()
    emitSessionAudition()
  }

  function toggleSessionDraftAudition(momentId: string): void {
    toggleChordsSessionDraftAudition(momentId)
    emitSessionAudition()
  }

  function resetSessionDraft(momentId: string): void {
    dropChordsSessionDraft(momentId)
    if (host.currentMomentId() === momentId) {
      host.userEdited.value = false
      host.chordId.value = null
      host.voicing.value = null
      clearPreview()
      host.preselectFromSketch()
      return
    }
    emitSessionAudition()
  }

  function applyAllDrafts(): void {
    const list = [...chordsSessionDrafts.value]
    const p = host.project.value
    list.forEach((draft, i) => {
      applyChordsSessionDraft(host.store, draft, {
        notes: p?.notes ?? [],
        fallbackMelody: host.melodyNote.value,
        clefFamily: p?.clefFamily ?? 'ttbb',
        melodyStaff: host.melodyPart.value?.midiGroup ?? 'upper',
        history: i === 0,
      })
    })
    clearChordsSessionDrafts()
    host.userEdited.value = false
    host.emitDeclared()
    host.preselectFromSketch()
    emitSessionAudition()
  }

  function resetAllDrafts(): void {
    clearChordsSessionDrafts()
    host.userEdited.value = false
    host.chordId.value = null
    host.voicing.value = null
    clearPreview()
    host.preselectFromSketch()
  }

  function requestClose(): boolean {
    if (chordsSessionDirtyCount.value > 0) {
      chordsSessionCloseBlocked.value = true
      return false
    }
    clearChordsSessionDrafts()
    return true
  }

  return {
    clearPreview,
    publishPreview,
    restoreSessionDraft,
    applyAllDrafts,
    applySessionDraft,
    resetSessionDraft,
    resetAllDrafts,
    requestClose,
    toggleSessionDraftAudition,
    emitSessionAudition,
  }
}
