<script setup lang="ts">
/**
 * Tag Studio editor — piano-roll arranger for custom tags.
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { createPitchTonePlayer, type PitchTonePlayer } from '../audio/pitchTone'
import { isTagRollSoundfontId, prefetchSoundfont } from '../audio/soundfonts'
import { MetronomeClicker } from '../audio/metronomeClicker'
import { midiToNote } from '../audio/pianoSamples'
import { resolvePitchPipeVoiceById } from '../audio/pitchPipeVoice'
import TagRollExpressionLane from '../components/tagRoll/TagRollExpressionLane.vue'
import TagRollDeclaredLane from '../components/tagRoll/TagRollDeclaredLane.vue'
import TagRollDetectedLane from '../components/tagRoll/TagRollDetectedLane.vue'
import TagRollCompleteFromPartsResults from '../components/tagRoll/TagRollCompleteFromPartsResults.vue'
import TagRollChordsPanel from '../components/tagRoll/TagRollChordsPanel.vue'
import TagRollKeyChangePanel from '../components/tagRoll/TagRollKeyChangePanel.vue'
import TagRollDetectedTweaksPanel from '../components/tagRoll/TagRollDetectedTweaksPanel.vue'
import TagRollSheetFormatPanel from '../components/tagRoll/TagRollSheetFormatPanel.vue'
import TagRollSheetPrintPreview from '../components/tagRoll/TagRollSheetPrintPreview.vue'
import ArrangingCoachDock from '../components/arranging/ArrangingCoachDock.vue'
import type { ChordAnalysisSegment } from '../domain/arranging/chordAnalysisBar'
import ArrangingCoachLane from '../components/arranging/ArrangingCoachLane.vue'
import ArrangingCoachRollNav from '../components/arranging/ArrangingCoachRollNav.vue'
import {
  coachRollNavStepSuggest,
  coachRollNavStepVoicing,
  coachRollNavToggleSpread,
  coachRollNavState,
} from '../lib/arranging/coachRollNav'
import { matchChordWalkKey } from '../lib/arranging/chordWalkKeys'
import { requestCoachUi, type CoachOpenChooseSeed } from '../lib/arranging/coachUiIntent'
import TagRollLyricsLane from '../components/tagRoll/TagRollLyricsLane.vue'
import TagRollPartsPanel from '../components/tagRoll/TagRollPartsPanel.vue'
import TagRollNoteEntryDock from '../components/tagRoll/TagRollNoteEntryDock.vue'
import TagRollMediaBar from '../components/tagRoll/TagRollMediaBar.vue'
import TagRollMixerPanel from '../components/tagRoll/TagRollMixerPanel.vue'
import TagRollShortcutsOverlay from '../components/tagRoll/TagRollShortcutsOverlay.vue'
import TagRollTupletEditor from '../components/tagRoll/TagRollTupletEditor.vue'
import SelectionBar from '../components/SelectionBar.vue'
import TagRollTote from '../components/tagRoll/TagRollTote.vue'
import TagRollVoicingRangePanel from '../components/tagRoll/TagRollVoicingRangePanel.vue'
import { VOICING_RANGE_PANEL_W } from '../lib/arranging/voicingRangeUi'
import TagRollToolbar from '../components/tagRoll/TagRollToolbar.vue'
import TagRollViewport from '../components/tagRoll/TagRollViewport.vue'
import TagRollSheetViewport from '../components/tagRoll/TagRollSheetViewport.vue'
import TagRollSheetMeasureLane from '../components/tagRoll/TagRollSheetMeasureLane.vue'
import {
  resolveSheetLayoutHotkey,
  sheetLayoutHotkeyContextFromEvent,
  sheetLayoutHotkeyShouldPrevent,
} from '../lib/tagRoll/sheetLayoutHotkeys'
import TagRollAssignRolesHud from '../components/tagRoll/TagRollAssignRolesHud.vue'
import TagRollViewFiltersPanel from '../components/tagRoll/TagRollViewFiltersPanel.vue'
import {
  provideTagRollAudio,
  type TagRollAudioApi,
} from '../composables/useTagRollAudio'
import { notesForColumnAudition, notesForPreviewTransport } from '../lib/tagRoll/columnAudition'
import { melodyPartAtTick } from '../lib/tagRoll/melodyPass'
import { tieSelectionState } from '../lib/tagRoll/noteTies'
import {
  detectedMixGain,
  isMetronomeAudible,
  isPartAudible,
  isSketchAudible,
  mixForPart,
  sheetPartVisibilityMixPatch,
  sketchMixGain,
  syncProjectMix,
  TAG_ROLL_DETECTED_MIX_ID,
  TAG_ROLL_DETECTED_VOLUME,
  TAG_ROLL_SKETCH_MIX_ID,
} from '../lib/tagRoll/mix'
import { createTagRollScheduler, type TagRollScheduler } from '../lib/tagRoll/scheduler'
import { followPlayheadScrollX } from '../lib/tagRoll/followPlayheadScroll'
import { pageScrollToRevealTagNote } from '../lib/tagRoll/selectionPageScroll'
import {
  editorQueryFromView,
  parseTagRollEditorQuery,
  serializeEditorQuery,
  viewPatchFromEditorQuery,
} from '../lib/tagRoll/editorUrlQuery'
import { useAssignNoteRoles } from '../composables/useAssignNoteRoles'
import { downloadMidi, type MidiExportMode } from '../application/tagRoll/downloadMidi'
import { downloadMusicXml } from '../application/tagRoll/downloadMusicXml'
import { downloadAudio } from '../application/tagRoll/downloadAudio'
import { downloadTagRollProjectJson, readTagRollProjectJsonFile } from '../lib/tagRoll/projectJson'
import { readTagRollMusicXmlFile } from '../lib/tagRoll/musicxmlImport'
import { planBlowPitch, shouldBlowPitchOnPlay } from '../lib/tagRoll/blowPitch'
import { bpmAtTick, ticksToSecondsAtBpm } from '../lib/tagRoll/tempoMap'
import { beatsCrossedSigned } from '../lib/tagRoll/metronomeBeats'
import { saveTagRollToLibrary } from '../lib/tagRoll/saveToLibrary'
import { getTagStudioServices } from '../composition/tagStudio'
import {
  TAG_ROLL_DURATION_PRESETS,
  stepDurationTicks,
  toggleDottedDurationTicks,
} from '../lib/tagRoll/snap'
import { findPartByHotkey } from '../lib/tagRoll/partHotkeys'
import { useTagRollNoteEntry } from '../composables/useTagRollNoteEntry'
import { isTypingTarget, matchModKey, tagRollTip, tipByShortcutId } from '../lib/tagRoll/shortcuts'
import type { TupletEditorDraft } from '../lib/tagRoll/tupletEditor'
import { tupletKindLabel } from '../lib/tagRoll/tupletChrome'
import {
  nextMeasureTick,
  prevMeasureTick,
} from '../lib/tagRoll/measureBeat'
import {
  nextStackOnsetTick,
  prevStackOnsetTick,
} from '../lib/tagRoll/notesAtTick'
import {
  TAG_ROLL_MIDI_MAX,
  TAG_ROLL_MIDI_MIN,
  TAG_ROLL_RULER_H,
  TAG_ROLL_RULER_H_COMPOSE,
} from '../lib/tagRoll/types'
import { useSnackbarStore } from '../stores/snackbar'
import { usePreferencesStore } from '../stores/preferences'
import { useTagRollStore } from '../stores/tagRoll'
import { useTagRollCoachShell } from '../composables/useTagRollCoachShell'
import { useTagRollCoachFocus } from '../composables/useTagRollCoachFocus'
import {
  coachRollTransportHear,
  coachRollTransportPrimary,
  coachRollTransportSecondary,
  publishCoachRollTransport,
  registerCoachRollTransport,
} from '../lib/arranging/coachRollTransport'
import { installInspectEditorHooks } from '../lib/tagRoll/chordCursorTransport'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import { useChordAnalysisBar } from '../composables/useChordAnalysisBar'
import {
  isHarmonySketchQuality,
  natureToSketchQuality,
  parseHarmonyEntry,
  pillarsFromHarmonySketch,
  trySketchQualityFromNature,
} from '../lib/tagRoll/harmonySketch'
import {
  filterLockableDetectedHoles,
  hasSparseHarmonyInScope,
  resolveCompleteFromPartsRange,
  type CompleteFromPartsItem,
} from '../lib/tagRoll/completeFromParts'
import {
  previewOverlapsRange,
  sketchSpansForAudition,
  type HarmonyPreviewDraft,
} from '../lib/tagRoll/harmonyPreviewDraft'
import {
  shouldOpenChordsAfterSketchCommit,
  shouldToggleCloseLaneChord,
  syncLaneChordSessionToSelection,
  type LaneChordSession,
} from '../lib/tagRoll/sketchChordsWiring'
import { resolveSketchHearMidis } from '../lib/tagRoll/hearSketchSpan'
import { useArrangementStore } from '../stores/arrangement'
import { getArrangingServices } from '../composition/arranging'

const props = defineProps<{ id: string }>()

const store = useTagRollStore()
const prefs = usePreferencesStore()
const snackbar = useSnackbarStore()
const arrStore = useArrangementStore()
const router = useRouter()
const route = useRoute()
/** Skip writing URL while applying query → view (avoids loops). */
let applyingEditorQuery = false

function applyEditorQueryFromRoute(): void {
  const p = store.current
  if (!p) return
  const patch = viewPatchFromEditorQuery(parseTagRollEditorQuery(route.query as Record<string, unknown>))
  if (!Object.keys(patch).length) return
  applyingEditorQuery = true
  store.patchView(patch)
  void nextTick(() => {
    applyingEditorQuery = false
  })
}

function syncEditorQueryToRoute(): void {
  const p = store.current
  if (!p || applyingEditorQuery) return
  const next = serializeEditorQuery(editorQueryFromView(p.view))
  const cur = route.query
  const same =
    String(cur.mode ?? '') === (next.mode ?? '') &&
    String(cur.surface ?? '') === (next.surface ?? '') &&
    String(cur.layout ?? '') === (next.layout ?? '') &&
    String(cur.sizing ?? '') === (next.sizing ?? '')
  if (same) return
  void router.replace({ query: { ...cur, ...next } })
}

const viewportRef = ref<InstanceType<typeof TagRollViewport> | null>(null)
const sheetViewportRef = ref<InstanceType<typeof TagRollSheetViewport> | null>(null)
const sheetMeasureLaneRef = ref<InstanceType<typeof TagRollSheetMeasureLane> | null>(null)
const sheetFormatPanelRef = ref<InstanceType<typeof TagRollSheetFormatPanel> | null>(null)
const stageH = ref(480)
const stageViewportH = computed(() =>
  readExposedCssSize(viewportRef.value?.cssH ?? sheetViewportRef.value?.cssH, stageH.value),
)
const harmonizeRef = ref<InstanceType<typeof TagRollChordsPanel> | null>(null)
/** Lane cell being edited in the Chords panel (chrome + toggle-same-cell). */
const laneChordSession = ref<LaneChordSession | null>(null)
const titleDraft = ref('')
const subtitleDraft = ref('')
const composerDraft = ref('')
const arrangerDraft = ref('')
const sheetNoteDraft = ref('')
const titleEditing = ref(false)
/** Expand Additional details when any credit/footer field already has content. */
const titleDetailsOpen = ref(false)
const titleInputRef = ref<HTMLInputElement | null>(null)
const importJsonInput = ref<HTMLInputElement | null>(null)
const importMusicXmlInput = ref<HTMLInputElement | null>(null)
const importJsonBusy = ref(false)
const partsOpen = ref(false)
const marksOpen = ref(false)
const mixerOpen = ref(false)
const harmonizeOpen = ref(false)
const keyChangeOpen = ref(false)
const tweaksOpen = ref(false)
const sheetFormatOpen = ref(false)
const sheetPrintOpen = ref(false)
/** Session-only sheet “Edit layout” submode (lane + mark chrome + Format). */
const sheetLayoutEdit = ref(false)
/** NLE measure-layout strip selection (synced with sheet highlights). */
const sheetSelectedMeasures = ref<number[]>([])
const sheetTroubleMeasures = ref<number[]>([])
/** Live chord preview (dock / Harmonize) — Sketch lane chrome + transport audition. */
const harmonyPreview = ref<HarmonyPreviewDraft | null>(null)
const arrangingEnabled = computed(() => !!prefs.arrangingEnabled)
const betaFeatures = computed(() => !!prefs.tagRollBetaFeaturesEnabled)
/** Coach dock / Open in Coach — Tag Studio on + beta. */
const coachFeaturesEnabled = computed(() => arrangingEnabled.value && betaFeatures.value)
const projectIdRef = computed(() => store.current?.id ?? props.id)
const shortcutsOpen = ref(false)
const tupletEditorOpen = ref(false)
const ghostNotes = ref<
  { midi: number; startTick: number; durationTicks: number; color: string; overlay?: boolean }[]
>([])
const coachFocus = useTagRollCoachFocus(() => store.current, store)
const {
  chordCursor,
  releaseInspectRange,
  setChordCursor,
  onCoachFocusTick,
  onCoachFocusRangeMaybe,
  onCoachFocusPart,
  armInspectPlayback,
  clearInspectPlaybackRewind,
  takeInspectPlaybackRewind,
  peekInspectRangeDelete,
  executeInspectRangeDelete,
} = coachFocus
const pendingInspectDeleteMessage = ref<string | null>(null)
/** After Realize: offer to clear the Sketch map (lane already closing). */
const pendingClearSketchAfterRealize = ref(false)

function requestInspectRangeDelete(): boolean {
  const peek = peekInspectRangeDelete()
  if (!peek) return false
  if (peek.count <= 0) return true
  pendingInspectDeleteMessage.value = peek.message
  return true
}

function cancelInspectRangeDelete(): void {
  pendingInspectDeleteMessage.value = null
}

function confirmInspectRangeDelete(): void {
  pendingInspectDeleteMessage.value = null
  executeInspectRangeDelete()
}
const {
  coachOpen,
  coachDetached,
  isPopoutWindow,
  popoutHint,
  showDetachedBanner,
  detachedBannerLabel,
  toggleCoach,
  ensureCoachOpen,
  onCoachClose: closeCoachShell,
  onCoachPopOut,
  onHarmonizePopOut,
  onCoachPopIn,
  onHarmonizeCloseFromPopout,
  postCoachFocusRange,
  postTransportState,
  postTransportIntent,
} = useTagRollCoachShell({
  arrangingEnabled: coachFeaturesEnabled,
  projectId: projectIdRef,
  harmonizeOpen,
  setPlayheadTick: (tick) => store.setPlayheadTick(tick, { snap: false }),
  onRemoteFocusRange: (start, end) =>
    onCoachFocusRangeMaybe(coachOpen.value || coachDetached.value, start, end, 'none'),
  onRemoteTransportState: (active, model) => publishCoachRollTransport({ active, model }),
})

/** While Chords is open or working in Sketch, cursor moves must not steal Sketch selection. */
const inspectSelectNone = computed(
  () => harmonizeOpen.value || store.chordsLaneFocused || laneChordSession.value != null,
)

let unregisterDetachedTransport: (() => void) | null = null
watch(coachDetached, (detached) => {
  unregisterDetachedTransport?.()
  unregisterDetachedTransport = null
  if (!detached || isPopoutWindow.value) return
  // Main window: roll strip posts intents to the pop-out coach dock.
  unregisterDetachedTransport = registerCoachRollTransport({
    prev: () => postTransportIntent('prev'),
    next: () => postTransportIntent('next'),
    primary: () => postTransportIntent('primary'),
    hear: () => postTransportIntent('hear'),
    lock: () => postTransportIntent('lock'),
    skip: () => postTransportIntent('skip'),
    secondary: () => postTransportIntent('secondary'),
  })
})
onUnmounted(() => {
  unregisterDetachedTransport?.()
})
const showCoachRollNav = computed(
  () =>
    coachFeaturesEnabled.value &&
    !isPopoutWindow.value &&
    (coachOpen.value || coachDetached.value),
)

/** Entry mode is a compose-surface tool — leave it when the roll goes read-only. */
watch(
  () => store.current?.view.mode,
  (mode) => {
    if (mode === 'view' && store.noteEntryActive) store.setNoteEntryActive(false)
  },
)

watch(betaFeatures, (on) => {
  if (on) return
  if (coachOpen.value || coachDetached.value) closeCoachShell()
  keyChangeOpen.value = false
  tweaksOpen.value = false
  prefs.setTagRollCoachLaneCollapsed(true)
})
function relayCoachFocusRange(
  start: number,
  end: number,
  select?: 'pillar' | 'column' | 'range' | 'none',
): void {
  const sel = inspectSelectNone.value ? 'none' : (select ?? 'column')
  onCoachFocusRangeMaybe(coachOpen.value || coachDetached.value, start, end, sel)
  if (isPopoutWindow.value) postCoachFocusRange(start, end)
}
const relayCoachFocusTick = (tick: number): void => onCoachFocusTick(tick)
let unbindInspectHooks: (() => void) | null = null
function onCoachClose(): void {
  closeCoachShell()
  ghostNotes.value = []
  if (harmonyPreview.value?.source === 'coach') harmonyPreview.value = null
  releaseInspectRange()
}
function onChordCursorChange(range: { startTick: number; endTick: number } | null): void {
  if (!range) { releaseInspectRange(); return }
  setChordCursor(range, { select: inspectSelectNone.value ? 'none' : 'range' })
}
function onCoachLaneOpenPanel(): void {
  if (!coachFeaturesEnabled.value) return
  clearLaneChordSession()
  keyChangeOpen.value = false
  tweaksOpen.value = false
  ensureCoachOpen()
}

function openCoachFromToolbar(): void {
  if (!coachFeaturesEnabled.value) return
  keyChangeOpen.value = false
  tweaksOpen.value = false
  if (sheetLayoutEdit.value) exitSheetLayoutEdit()
  else sheetFormatOpen.value = false
  toggleCoach()
}
const saveBusy = ref(false)
const exportBusy = ref(false)
const exportBusyLabel = ref('')
const pointerHud = ref<{ tick: number; midi: number } | null>(null)

const project = computed(() => store.current)

const {
  declaredMode: chordDeclaredMode,
  detectedMode: chordDetectedMode,
  segments: chordAnalysisSegments,
  declaredSegments: chordDeclaredSegments,
  detectSegments: chordDetectSegments,
  contestProfile: chordContestProfile,
  setDeclaredMode: setChordDeclaredMode,
  setDetectedMode: setChordDetectedMode,
  cycleDetectAlt: cycleChordDetectAlt,
} = useChordAnalysisBar(project)

function clearLaneChordSession(): void {
  if (harmonyPreview.value?.source === 'popover') harmonyPreview.value = null
  laneChordSession.value = null
}

/** Keep editSegId chrome aligned with Sketch selection (Tab walk / retarget). */
watch(
  () =>
    [
      harmonizeOpen.value,
      store.selectedSketchSpanIds.join(','),
    ] as const,
  ([open]) => {
    if (!open) return
    laneChordSession.value = syncLaneChordSessionToSelection(
      laneChordSession.value,
      store.selectedSketchSpanIds,
    )
  },
)

/** Sketch / Detected lane click → open Chords panel on that span (toggle closes). */
function onLaneChordEdit(variant: 'declared' | 'detected', target: ChordAnalysisSegment): void {
  if (
    shouldToggleCloseLaneChord(
      harmonizeOpen.value,
      laneChordSession.value,
      variant,
      target.id,
    )
  ) {
    onHarmonizeClose()
    return
  }
  coachOpen.value = false
  keyChangeOpen.value = false
  tweaksOpen.value = false
  if (sheetLayoutEdit.value) exitSheetLayoutEdit()
  else sheetFormatOpen.value = false
  store.assignNoteRolesActive = false
  laneChordSession.value = { variant, segId: target.id }
  if (variant === 'declared') store.selectSketchSpans([target.id])
  else store.clearSketchSelection()
  setChordCursor(
    { startTick: target.startTick, endTick: target.endTick },
    { select: 'none' },
  )
  harmonizeOpen.value = true
  // Lane / paint work writes Sketch — do not leave Stack from a prior melody session.
  void nextTick(() => harmonizeRef.value?.forceSketchApplyMode?.())
}

/** Post-Realize: close Chords lane edit, mute Sketch mix, optionally clear the map. */
function onSketchRealized(): void {
  if (laneChordSession.value?.variant === 'declared') {
    clearLaneChordSession()
    if (harmonizeOpen.value) onHarmonizeClose()
  }
  store.patchPartMix(TAG_ROLL_SKETCH_MIX_ID, { mute: true, solo: false }, { history: false })
  prefs.setTagRollChordsLaneCollapsed(true)
  const hasSketch = (store.current?.harmonySketch ?? []).some((s) => s.locked)
  pendingClearSketchAfterRealize.value = hasSketch
}

function cancelClearSketchAfterRealize(): void {
  pendingClearSketchAfterRealize.value = false
}

function confirmClearSketchAfterRealize(): void {
  pendingClearSketchAfterRealize.value = false
  store.setHarmonySketch([])
  store.clearSketchSelection()
}

watch(coachOpen, (on) => {
  if (on) {
    clearLaneChordSession()
    releaseInspectRange()
  } else if (harmonyPreview.value?.source === 'coach') harmonyPreview.value = null
})

const showPianoTote = computed(
  () => !!project.value && !(project.value.view.mode === 'view' && project.value.view.scoreSurface === 'sheet'),
)

const rulerH = computed(() => {
  const p = project.value
  if (!p) return TAG_ROLL_RULER_H_COMPOSE
  return p.view.mode === 'compose' ? TAG_ROLL_RULER_H_COMPOSE : TAG_ROLL_RULER_H
})

const headerBandH = computed(() => rulerH.value)

/** Pitch-grid height only (viewport cssH includes ruler). */
const toteViewportH = computed(() => Math.max(0, stageViewportH.value - headerBandH.value))

const TOTE_W = 112
const leftGutterPx = computed(
  () => TOTE_W + (prefs.tagRollVoicingRangesOpen ? VOICING_RANGE_PANEL_W : 0),
)

const activePartName = computed(() => {
  const p = project.value
  if (!p) return '—'
  return p.parts.find((x) => x.id === p.view.activePartId)?.name ?? '—'
})

const selectionSummary = computed(() => {
  const p = project.value
  if (!p || store.selectedNoteIds.length !== 1) return null
  const n = p.notes.find((x) => x.id === store.selectedNoteIds[0])
  if (!n) return null
  return {
    multi: false as const,
    pitch: midiToNote(n.midi),
    noteId: n.id,
  }
})

/** Lower-right roll overlay: active part + current note. */
const rollHudLabel = computed(() => {
  const part = activePartName.value
  if (pointerHud.value) return `${part} · ${midiToNote(pointerHud.value.midi)}`
  const sel = selectionSummary.value
  if (sel && !sel.multi) return `${part} · ${sel.pitch}`
  return part
})

watch(
  () => prefs.tagRollLyricsLaneCollapsed,
  (collapsed) => {
    const p = project.value
    if (!p) return
    if (collapsed) {
      if (p.view.mode === 'lyrics') store.setMode('compose')
    } else if (p.view.mode !== 'lyrics') {
      store.setMode('lyrics')
    }
  },
)

/** Horizontal zoom (±). Cannot zoom out past “all measures fill the viewport”. */
function onNudgeCellW(delta: number): void {
  const p = project.value
  if (!p) return
  const sheet = p.view.mode === 'view' && p.view.scoreSurface === 'sheet'
  if (sheet) {
    sheetViewportRef.value?.nudgeTimeZoom?.(delta)
    return
  }
  viewportRef.value?.nudgeTimeZoom?.(delta)
}

/** Exposed canvas css size may be a raw number or a still-wrapped ref. */
function readExposedCssSize(raw: unknown, fallback = 640): number {
  const inner =
    raw && typeof raw === 'object' && raw !== null && 'value' in raw
      ? (raw as { value: unknown }).value
      : raw
  return typeof inner === 'number' && Number.isFinite(inner) && inner > 0 ? inner : fallback
}

let player: PitchTonePlayer | null = null
let blowPitchPlayer: PitchTonePlayer | null = null
let metronome: MetronomeClicker | null = null
let scheduler: TagRollScheduler | null = null
let previewNote: string | null = null
let auditionGen = 0
let tupletHearGen = 0
let blowPitchGen = 0
let blowPitchRaf = 0

function ensurePlayer(): PitchTonePlayer {
  const eng = project.value?.soundEngine ?? 'synth'
  if (!player) {
    player = createPitchTonePlayer(eng, {
      polyphony: true,
      soundfontId: project.value?.soundfontId,
      soundfontPatch: project.value?.soundfontPatch,
    })
  }
  if (eng === 'synth') {
    player.setVoice(resolvePitchPipeVoiceById(project.value?.pitchPipeSoundId))
  }
  if (eng === 'soundfont' && project.value?.soundfontPatch) {
    player.setSoundfontPatch?.(project.value.soundfontPatch)
  }
  const env = project.value?.soundEnvelope
  if (env) player.setEnvelope?.(env)
  return player
}

/** Dedicated pitch-pipe voice (no project envelope) for the blow-pitch intro. */
function ensureBlowPitchPlayer(): PitchTonePlayer {
  if (!blowPitchPlayer) {
    blowPitchPlayer = createPitchTonePlayer('synth', { polyphony: true })
  }
  blowPitchPlayer.setVoice(resolvePitchPipeVoiceById(project.value?.pitchPipeSoundId))
  return blowPitchPlayer
}

function ensureMetronome(): MetronomeClicker {
  if (!metronome) metronome = new MetronomeClicker(prefs.tagRollMetronomeSound)
  metronome.setSoundId(prefs.tagRollMetronomeSound)
  metronome.setGain(prefs.tagRollMetronomeVolume)
  metronome.setEnabled(!!project.value?.metronomeEnabled)
  return metronome
}

/** Project metronome on and not muted/solo-gated out in the mixer. */
function metronomeClicksAudible(): boolean {
  const cur = store.current
  if (!cur?.metronomeEnabled) return false
  return isMetronomeAudible(syncProjectMix(cur.parts, cur.mix))
}

function cancelBlowPitchIntro(): void {
  blowPitchGen += 1
  if (blowPitchRaf) {
    cancelAnimationFrame(blowPitchRaf)
    blowPitchRaf = 0
  }
  blowPitchPlayer?.allNotesOff(false)
}

function rebuildScheduler(): void {
  scheduler?.dispose()
  scheduler = null
  if (!project.value) return
  const p = ensurePlayer()
  scheduler = createTagRollScheduler({
    getNotes: () => notesForPreviewTransport({
      notes: store.current?.notes ?? [],
      preview: harmonyPreview.value,
      melodyAt: (tick) => (store.current ? melodyPartAtTick(store.current, tick) : null),
    }),
    getBpm: () => store.current?.bpm ?? 104,
    getTempoMarkers: () => store.current?.tempoMarkers ?? [],
    getExpressions: () => store.current?.expressions ?? [],
    getLengthTicks: () => store.current?.lengthTicks ?? 0,
    getMix: () => {
      const cur = store.current
      if (!cur) return []
      return syncProjectMix(cur.parts, cur.mix)
    },
    getSoundEnvelope: () =>
      store.current?.soundEnvelope ?? {
        attackSec: 0.05,
        decaySec: 0.05,
        phraseDecaySec: 0.45,
      },
    getTimeSignature: () =>
      store.current?.timeSignature ?? { numerator: 4, denominator: 4 },
    getSwing: () => store.current?.swing ?? { enabled: false, unit: 'eighth', style: 'triplet', amount: 0 },
    getMetronomeEnabled: () => metronomeClicksAudible(),
    getMetronomeSwing: () => store.current?.metronomeSwing !== false,
    getHarmonySketch: () =>
      sketchSpansForAudition(store.current?.harmonySketch ?? [], harmonyPreview.value),
    getDetectedSpans: () =>
      chordDetectSegments.value
        .filter((s) => s.rootPc != null && !previewOverlapsRange(harmonyPreview.value, s.startTick, s.endTick))
        .map((s) => ({
          id: s.id,
          startTick: s.startTick,
          endTick: s.endTick,
          rootPc: s.rootPc!,
          quality: natureToSketchQuality(s.quality ?? 'major'),
        })),
    getMelodyPartId: () => {
      const cur = store.current
      if (!cur) return null
      return (
        cur.view.melodyPartId ??
        cur.parts.find((p) => p.name === 'Lead')?.id ??
        null
      )
    },
    getLeadMidiAt: (tick) => harmonyLeadMidiAt(tick),
    getSketchLockLead: () => prefs.tagRollSketchLockLeadVoicing,
    getDetectedLockLead: () => prefs.tagRollDetectedLockLeadVoicing,
    getTonality: () => store.current?.tonality ?? 0,
    onMetronomeBeat: (hit) => {
      void ensureMetronome().click(hit.downbeat)
    },
    player: p,
    onPlayhead: (tick) => {
      if (!store.current) return
      store.setPlayheadTick(tick, { snap: false })
      followPlayheadIntoView(tick)
    },
    onEnded: () => {
      store.transportPlaying = false
      const rewind = takeInspectPlaybackRewind()
      if (rewind != null) store.setPlayheadTick(rewind, { snap: false })
    },
  })
}

function followPlayheadIntoView(tick: number, opts?: { focusRatio?: number }): void {
  const p = store.current
  if (!p) return
  if (p.view.mode === 'view' && p.view.scoreSurface === 'sheet') {
    sheetViewportRef.value?.followPlayheadIntoView?.(tick, opts)
    return
  }
  const vpW = readExposedCssSize(viewportRef.value?.cssW)
  const next = followPlayheadScrollX({
    playheadTick: tick,
    scrollX: p.view.scrollX,
    cellW: p.view.cellW,
    viewportW: vpW,
    lengthTicks: p.lengthTicks,
    ppq: p.ppq,
    focusRatio: opts?.focusRatio,
  })
  if (next != null) store.setScroll(next, p.view.scrollY)
}

/** Transport seeks: keep cursor on-screen, inset (~⅓) rather than flush to an edge. */
function followTransportPlayhead(tick: number): void {
  followPlayheadIntoView(tick, { focusRatio: 0.35 })
}

/** After arrow-key note selection: page-scroll so the note is on-screen. */
function ensureSelectedNoteInView(): void {
  const p = store.current
  if (!p || (p.view.mode === 'view' && p.view.scoreSurface === 'sheet')) return
  const id = store.selectedNoteId
  const note = id ? p.notes.find((n) => n.id === id) : null
  if (!note) return
  const vpW = readExposedCssSize(viewportRef.value?.cssW)
  const cssH = readExposedCssSize(viewportRef.value?.cssH)
  const pitchH = Math.max(1, cssH - headerBandH.value)
  const next = pageScrollToRevealTagNote(note, {
    scrollX: p.view.scrollX,
    scrollY: p.view.scrollY,
    cellW: p.view.cellW,
    cellH: p.view.cellH,
    viewportW: vpW,
    viewportH: pitchH,
    lengthTicks: p.lengthTicks,
    ppq: p.ppq,
  })
  if (next) store.setScroll(next.scrollX, next.scrollY)
}

function onUserPlayhead(tick: number): void {
  store.setPlayheadTick(tick)
  if (store.transportPlaying) scheduler?.seek(tick)
  else followPlayheadIntoView(tick)
}

async function previewPitch(midi: number | null): Promise<void> {
  if (store.transportPlaying) return
  const tone = ensurePlayer()
  if (previewNote) {
    tone.noteOff(previewNote, true)
    previewNote = null
  }
  if (midi == null) return
  const name = midiToNote(midi)
  previewNote = name
  await tone.noteOn(name)
}

async function auditionMidi(midi: number): Promise<void> {
  if (store.transportPlaying) return
  const tone = ensurePlayer()
  const name = midiToNote(midi)
  const gen = ++auditionGen
  tone.allNotesOff(false)
  await tone.noteOn(name)
  window.setTimeout(() => {
    if (gen !== auditionGen) return
    tone.noteOff(name, true)
  }, 450)
}

const audioApi: TagRollAudioApi = {
  ensurePlayer,
  previewPitch,
  auditionMidi,
  allNotesOff: (soft = true) => {
    if (store.transportPlaying) return
    ensurePlayer().allNotesOff(soft)
  },
  isTransportPlaying: () => store.transportPlaying,
}
provideTagRollAudio(audioApi)

onMounted(async () => {
  const p = await store.openProject(props.id)
  if (!p) {
    await router.replace({ name: 'tag-studio' })
    return
  }
  applyEditorQueryFromRoute()
  syncMetaDraftsFromProject()
  rebuildScheduler()
  unbindInspectHooks = installInspectEditorHooks({
    tryDeleteInspectRangeNotes: requestInspectRangeDelete,
    tryCopyInspectRangeNotes: coachFocus.tryCopyInspectRangeNotes,
    tryCutInspectRangeNotes: coachFocus.tryCutInspectRangeNotes,
    setChordCursor: coachFocus.setChordCursor,
  })
  window.addEventListener('keydown', onKeyDown)
  if (arrangingEnabled.value) void arrStore.hydrate()
  syncEditorQueryToRoute()
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeyDown)
  unbindInspectHooks?.(); unbindInspectHooks = null
  store.setNoteEntryActive(false)
  cancelBlowPitchIntro()
  scheduler?.dispose()
  player?.dispose()
  blowPitchPlayer?.dispose()
  metronome?.dispose()
  scheduler = null
  player = null
  blowPitchPlayer = null
  metronome = null
  void store.clearCurrent()
})

watch(
  () => props.id,
  async (id) => {
    cancelBlowPitchIntro()
    scheduler?.stop({ resetPlayhead: false })
    store.transportPlaying = false
    const p = await store.openProject(id)
    if (!p) {
      await router.replace({ name: 'tag-studio' })
      return
    }
    syncMetaDraftsFromProject()
    titleEditing.value = false
    titleDetailsOpen.value = false
    applyEditorQueryFromRoute()
    rebuildScheduler()
    syncEditorQueryToRoute()
  },
)

watch(
  () => [
    project.value?.view.mode,
    project.value?.view.scoreSurface,
    project.value?.view.sheetLayout,
    project.value?.view.sheetMeasureSizing,
  ],
  () => syncEditorQueryToRoute(),
)

watch(
  () => route.query,
  () => {
    if (applyingEditorQuery) return
    applyEditorQueryFromRoute()
  },
)

watch(
  () => project.value?.view.mode,
  (mode) => {
    if (mode !== 'view') return
    titleEditing.value = false
    titleDetailsOpen.value = false
    harmonizeOpen.value = false
    keyChangeOpen.value = false
    tweaksOpen.value = false
    partsOpen.value = false
    ghostNotes.value = []
  },
)

// Primitive key — NOT an array. `current` is a shallowRef, so every playhead
// patch replaces the project object; a fresh `[engine, font]` array would fail
// Object.is and dispose the AudioContext on every tick (silent “playing”).
watch(
  () => `${project.value?.soundEngine ?? ''}\0${project.value?.soundfontId ?? ''}`,
  (key) => {
    const sep = key.indexOf('\0')
    const eng = sep >= 0 ? key.slice(0, sep) : key
    const fontId = sep >= 0 ? key.slice(sep + 1) : ''
    player?.dispose()
    player = null
    rebuildScheduler()
    // Fetch SF2 only when the SoundFont engine is selected (not on every project load).
    if (eng === 'soundfont' && isTagRollSoundfontId(fontId)) {
      void prefetchSoundfont(fontId).catch((err) => {
        console.error('[TagRoll] soundfont prefetch failed', err)
      })
    }
  },
)

watch(
  () => project.value?.pitchPipeSoundId,
  () => {
    if (project.value?.soundEngine !== 'synth') return
    player?.setVoice(resolvePitchPipeVoiceById(project.value?.pitchPipeSoundId))
  },
)

// Instrument change must not rebuild the AudioContext — only program-change.
watch(
  () => {
    const p = project.value?.soundfontPatch
    return p ? `${p.bankMSB}:${p.bankLSB}:${p.program}` : ''
  },
  () => {
    if (project.value?.soundEngine !== 'soundfont') return
    const patch = project.value?.soundfontPatch
    if (patch) player?.setSoundfontPatch?.(patch)
  },
)

watch(
  () => project.value?.soundEnvelope,
  (env) => {
    if (env) player?.setEnvelope?.(env)
  },
  { deep: true },
)

/** Harmonize / external sketch writes should keep Coach pillars aligned when linked. */
watch(
  () =>
    (project.value?.harmonySketch ?? [])
      .map((s) => `${s.id}:${s.startTick}:${s.endTick}:${s.rootPc}:${s.quality}:${s.locked}`)
      .join('|'),
  () => {
    if (!arrangingEnabled.value) return
    syncSketchToCoachPillars()
  },
)

function syncMetaDraftsFromProject(): void {
  const p = project.value
  titleDraft.value = p?.title ?? ''
  subtitleDraft.value = p?.subtitle ?? ''
  composerDraft.value = p?.composer ?? ''
  arrangerDraft.value = p?.arranger ?? ''
  sheetNoteDraft.value = p?.sheetNote ?? ''
}

function projectHasAdditionalDetails(): boolean {
  const p = project.value
  return !!(
    p?.subtitle?.trim() ||
    p?.composer?.trim() ||
    p?.arranger?.trim() ||
    p?.sheetNote?.trim()
  )
}

async function startTitleEdit(): Promise<void> {
  if (project.value?.view.mode === 'view') return
  syncMetaDraftsFromProject()
  titleDetailsOpen.value = projectHasAdditionalDetails()
  titleEditing.value = true
  await nextTick()
  const el = titleInputRef.value
  el?.focus()
  el?.select()
}

function cancelTitleEdit(): void {
  syncMetaDraftsFromProject()
  titleEditing.value = false
  titleDetailsOpen.value = false
}

function commitTitleEdit(): void {
  if (!project.value) {
    titleEditing.value = false
    titleDetailsOpen.value = false
    return
  }
  const title = (titleDraft.value.trim() || 'Untitled tag').slice(0, 120)
  titleDraft.value = title
  store.patchProject({
    title,
    subtitle: subtitleDraft.value.trim().slice(0, 120),
    composer: composerDraft.value.trim().slice(0, 120),
    arranger: arrangerDraft.value.trim().slice(0, 120),
    sheetNote: sheetNoteDraft.value.trim().slice(0, 400),
  })
  titleEditing.value = false
  titleDetailsOpen.value = false
}

function snapPlayheadToGrid(): void {
  const tick = store.current?.view.playheadTick ?? 0
  store.setPlayheadTick(tick, { snap: true })
}

const playbackOriginTick = ref(0)

async function runBlowPitchIntro(): Promise<boolean> {
  const p = project.value
  if (!p) return false
  const plan = planBlowPitch(p)
  if (!plan) return false
  const gen = ++blowPitchGen
  const tone = ensureBlowPitchPlayer()
  const clicker = ensureMetronome()
  void clicker.ensureLoaded(prefs.tagRollMetronomeSound)
  const voiceKey = 'blow-pitch'
  await tone.noteOn(plan.noteName, 0, { voiceKey, pan: 0, gain: 1 })
  if (gen !== blowPitchGen) {
    tone.noteOff(voiceKey, false)
    return false
  }
  const t0 = performance.now()
  let released = false
  let prevVirtual = plan.pitchStartTick
  // Opening downbeat of the pitch measure.
  if (metronomeClicksAudible()) void clicker.click(true)
  return new Promise((resolve) => {
    const tick = () => {
      if (gen !== blowPitchGen) {
        tone.noteOff(voiceKey, false)
        resolve(false)
        return
      }
      const elapsed = (performance.now() - t0) / 1000
      const frac = Math.min(1, elapsed / plan.measureSec)
      const virtual = plan.pitchStartTick + frac * plan.measureTicks
      if (metronomeClicksAudible()) {
        for (const h of beatsCrossedSigned(prevVirtual, virtual, p.timeSignature, p.ppq)) {
          void clicker.click(h.downbeat)
        }
      }
      prevVirtual = virtual
      if (plan.pitchStartTick >= 0) {
        store.setPlayheadTick(
          Math.min(plan.contentStartTick, Math.round(virtual)),
          { snap: false },
        )
      }
      if (!released && elapsed >= plan.holdSec) {
        released = true
        tone.noteOff(voiceKey, plan.releaseSec)
      }
      if (elapsed >= plan.measureSec) {
        blowPitchRaf = 0
        store.setPlayheadTick(plan.contentStartTick, { snap: false })
        resolve(true)
        return
      }
      blowPitchRaf = requestAnimationFrame(tick)
    }
    blowPitchRaf = requestAnimationFrame(tick)
  })
}

/** If every sounding strip is muted, unmute TTBB (and Sketch when it has locked spans). */
function ensureMixCanSound(): void {
  const cur = store.current
  if (!cur) return
  const mix = syncProjectMix(cur.parts, cur.mix)
  const notesAudible = cur.notes.some((n) => isPartAudible(n.partId, mix))
  const sketchHas = (cur.harmonySketch ?? []).some((s) => s.locked)
  const sketchAudible = sketchHas && isSketchAudible(mix)
  if (notesAudible || sketchAudible) return
  for (const part of cur.parts) {
    store.patchPartMix(part.id, { mute: false, solo: false }, { history: false })
  }
  if (sketchHas) {
    store.patchPartMix(TAG_ROLL_SKETCH_MIX_ID, { mute: false, solo: false }, { history: false })
  }
}

async function onPlay(): Promise<void> {
  // Keep compose/lyrics mode + selection; view-mode force was clearing edits mid-flow.
  const playhead = store.current?.view.playheadTick ?? 0
  const bounds = armInspectPlayback(playhead)
  playbackOriginTick.value = bounds?.rewindTick ?? playhead
  cancelBlowPitchIntro()
  ensureMixCanSound()
  // Resume the *main* engine on this user gesture before any awaited intro work.
  // Blow-pitch uses a separate AudioContext; without this, content stays suspended.
  // SoundFont warmUp unlocks audio + starts bank load — do not block the playhead
  // on the multi‑MB SF2 fetch (failures must not abort transport).
  const tone = ensurePlayer()
  try {
    await tone.warmUp?.()
  } catch (err) {
    console.error('[TagRoll] sound warmUp failed', err)
  }
  void ensureMetronome().ensureLoaded(prefs.tagRollMetronomeSound)
  rebuildScheduler()
  const from = bounds?.fromTick ?? playbackOriginTick.value
  const p = project.value
  store.transportPlaying = true
  if (!bounds && p && shouldBlowPitchOnPlay(p, from)) {
    const ok = await runBlowPitchIntro()
    if (!ok || !store.transportPlaying) return
    // Skip double metronome click after blow-pitch measure when clicker is on.
    scheduler?.play(planBlowPitch(p)?.contentStartTick ?? from, { metronomePrime: false })
    return
  }
  scheduler?.play(from, bounds ? { untilTick: bounds.untilTick } : undefined)
}

/** Pause and leave the playhead where playback stopped. */
function onPauseInPlace(): void {
  cancelBlowPitchIntro()
  scheduler?.pause()
  store.transportPlaying = false
  clearInspectPlaybackRewind()
  snapPlayheadToGrid()
}

/** Stop and jump the playhead back to where this play-through began. */
function onStopToOrigin(): void {
  cancelBlowPitchIntro()
  scheduler?.stop({ resetPlayhead: false })
  store.transportPlaying = false
  clearInspectPlaybackRewind()
  const tick = playbackOriginTick.value
  store.setPlayheadTick(tick, { snap: true })
  followTransportPlayhead(tick)
}

function onStop(): void {
  clearRollSelection()
  onStopToOrigin()
}

/**
 * Clear note / Sketch / inspect / expression selection.
 * Returns true when something was cleared (Escape can stop before closing docks).
 */
function onTupletEditorApply(draft: TupletEditorDraft): void {
  tupletHearGen += 1
  void previewPitch(null)
  store.applyTupletEditorDraft(draft)
  tupletEditorOpen.value = false
}

async function onTupletEditorHear(
  notes: { midi: number; durationTicks: number }[],
): Promise<void> {
  const p = project.value
  if (!p || !notes.length || store.transportPlaying) return
  const tone = ensurePlayer()
  const gen = ++tupletHearGen
  ++auditionGen
  if (previewNote) {
    tone.noteOff(previewNote, true)
    previewNote = null
  }
  tone.allNotesOff(false)
  const startTick =
    (store.selectedTupletId
      ? (p.tuplets ?? []).find((t) => t.id === store.selectedTupletId)?.startTick
      : undefined) ?? 0
  const bpm = bpmAtTick(startTick, p.tempoMarkers, p.expressions, p.bpm)
  for (let i = 0; i < notes.length; i++) {
    if (gen !== tupletHearGen) return
    const n = notes[i]!
    const name = midiToNote(n.midi)
    const holdMs = Math.max(80, ticksToSecondsAtBpm(n.durationTicks, bpm) * 1000)
    const voiceKey = `tuplet-hear-${gen}-${i}`
    await tone.noteOn(name, 0, { voiceKey, gain: 0.85 })
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, holdMs)
    })
    if (gen !== tupletHearGen) {
      tone.noteOff(voiceKey, true)
      return
    }
    tone.noteOff(voiceKey, true)
  }
}

function onTupletEditorClose(): void {
  tupletHearGen += 1
  void previewPitch(null)
  tupletEditorOpen.value = false
}

function openTupletEditor(id?: string | null): void {
  if (id) store.selectTuplet(id)
  if (store.selectedTupletId) {
    // Leave create tool so the next click edits, not another empty band.
    store.setTupletTool(false)
    tupletEditorOpen.value = true
  }
}

const selectedTuplet = computed(() => {
  const id = store.selectedTupletId
  if (!id || !project.value) return null
  return (project.value.tuplets ?? []).find((t) => t.id === id) ?? null
})

const tupletSelectionBarOpen = computed(
  () => !!selectedTuplet.value && !tupletEditorOpen.value && project.value?.view.mode !== 'view',
)

const noteTieSelection = computed(() => {
  const p = project.value
  if (!p || store.selectedNoteIds.length !== 2) {
    return { canTie: false, canUntie: false, reason: 'Select exactly two notes' }
  }
  return tieSelectionState(p.notes, store.selectedNoteIds)
})

const noteTieBarOpen = computed(
  () =>
    store.selectedNoteIds.length === 2 &&
    !tupletSelectionBarOpen.value &&
    project.value?.view.mode !== 'view',
)

const selectedTupletMemberCount = computed(() => {
  const t = selectedTuplet.value
  if (!t || !project.value) return 0
  return project.value.notes.filter((n) => n.tuplet?.groupId === t.id).length
})

const tupletSelectionLabel = computed(() => {
  const t = selectedTuplet.value
  if (!t || !project.value) return 'Tuplet'
  const part = project.value.parts.find((p) => p.id === t.partId)
  const kind = tupletKindLabel(t)
  const base = part?.name ? `${kind} · ${part.name}` : kind
  if (selectedTupletMemberCount.value === 0) {
    return `Empty ${kind.toLowerCase()} — Edit to add pitches`
  }
  // Reminder: roll shows a dim preview; pitches edit in the modal.
  return `${base} · preview on roll`
})

function onTupletSelectionClear(): void {
  store.selectTuplet(null)
}

function onTupletSelectionDelete(): void {
  store.deleteSelectedTuplet()
}

function clearRollSelection(): boolean {
  const had =
    store.selectedNoteIds.length > 0 ||
    store.selectedSketchSpanIds.length > 0 ||
    !!chordCursor.value ||
    !!store.selectedExpressionId ||
    !!store.selectedTupletId ||
    store.chordsLaneFocused
  if (!had) return false
  store.clearNoteSelection()
  store.clearSketchSelection()
  store.setChordsLaneFocused(false)
  // Drop declared lane chrome; keep panel open until a second Esc.
  if (laneChordSession.value?.variant === 'declared') {
    laneChordSession.value = syncLaneChordSessionToSelection(
      laneChordSession.value,
      store.selectedSketchSpanIds,
    )
  }
  releaseInspectRange()
  if (store.selectedExpressionId) store.selectExpression(null)
  if (store.selectedTupletId) store.selectTuplet(null)
  return true
}

function onReturnToZero(): void {
  if (store.transportPlaying) onPauseInPlace()
  clearRollSelection()
  store.setPlayheadTick(0, { snap: false })
  followTransportPlayhead(0)
}

function onReturnToOrigin(): void {
  if (store.transportPlaying) onPauseInPlace()
  clearRollSelection()
  const tick = playbackOriginTick.value
  store.setPlayheadTick(tick, { snap: true })
  followTransportPlayhead(tick)
}

function onPrevMeasure(): void {
  const p = project.value
  if (!p) return
  if (store.transportPlaying) onPauseInPlace()
  clearRollSelection()
  const tick = prevMeasureTick(p.view.playheadTick, p.timeSignature, p.ppq)
  store.setPlayheadTick(tick, { snap: false })
  followTransportPlayhead(tick)
}

function onNextMeasure(): void {
  const p = project.value
  if (!p) return
  if (store.transportPlaying) onPauseInPlace()
  clearRollSelection()
  const tick = nextMeasureTick(p.view.playheadTick, p.timeSignature, p.lengthTicks, p.ppq)
  store.setPlayheadTick(tick, { snap: false })
  followTransportPlayhead(tick)
}

/** Sketch + detect chord onsets so sheet stack steps land on empty chord columns too. */
function sheetStackExtraOnsets(): number[] {
  const out: number[] = []
  for (const s of project.value?.harmonySketch ?? []) {
    if (s.startTick >= 0) out.push(s.startTick)
  }
  for (const s of chordDetectSegments.value) {
    if (s.startTick >= 0 && s.rootPc != null) out.push(s.startTick)
  }
  return out
}

/** Sheet view: ←/→ step to the next note/chord stack and hear it. */
function onSheetStepStack(dir: -1 | 1): void {
  const p = project.value
  if (!p) return
  if (store.transportPlaying) onPauseInPlace()
  clearRollSelection()
  const from = p.view.playheadTick
  const opts = {
    notes: p.notes,
    extraOnsets: sheetStackExtraOnsets(),
    maxTick: p.lengthTicks,
  }
  const tick =
    dir < 0 ? prevStackOnsetTick(from, opts) : nextStackOnsetTick(from, opts)
  store.setPlayheadTick(tick, { snap: false })
  followTransportPlayhead(tick)
  void auditionTick(tick)
}

/** Transport ▶ / ⏸: play or pause in place. */
function onPlayPause(): void {
  clearRollSelection()
  if (store.transportPlaying) onPauseInPlace()
  else onPlay()
}

/** Space: play from cursor, or stop and restore the start cursor. */
function onSpaceTransport(): void {
  if (store.transportPlaying) onStopToOrigin()
  else onPlay()
}

/** Enter: pause in place while playing, or start from the cursor when stopped. */
function onEnterTransport(): void {
  if (store.transportPlaying) onPauseInPlace()
  else void onPlay()
}

let hearStackSeq = 0
/** Active Hear-stack / column-audition voice keys (cleared on retrigger or hold end). */
let hearStackKeys: string[] | null = null
let hearStackTimer: number | null = null
/** Very fast release when ←/→ or H cuts into a still-ringing stack. */
const HEAR_STACK_RETRIGGER_FADE_SEC = 0.05
const HEAR_STACK_HOLD_MS = 650
/** Sustained sketch-hear voice keys while pointer is held on a chord chip. */
let sketchHearKeys: string[] | null = null
let sketchHearTimer: number | null = null

function clearHearStackTimer(): void {
  if (hearStackTimer != null) {
    window.clearTimeout(hearStackTimer)
    hearStackTimer = null
  }
}

function stopHearStack(fade: boolean | number = true): void {
  clearHearStackTimer()
  if (!hearStackKeys?.length) {
    hearStackKeys = null
    return
  }
  const tone = ensurePlayer()
  for (const key of hearStackKeys) tone.noteOff(key, fade)
  hearStackKeys = null
}

function clearSketchHearTimer(): void {
  if (sketchHearTimer != null) {
    window.clearTimeout(sketchHearTimer)
    sketchHearTimer = null
  }
}

function stopSketchHear(): void {
  clearSketchHearTimer()
  if (!sketchHearKeys) return
  const tone = ensurePlayer()
  for (const key of sketchHearKeys) tone.noteOff(key, true)
  sketchHearKeys = null
}

type AuditionVoice = { voiceKey: string; midi: number; gain: number; pan: number }

/** Resolve Sketch / Detected concert midis at tick (matches transport lock-lead prefs). */
function chordLayerMidisAtTick(
  tick: number,
  lane: 'sketch' | 'detected',
): number[] | null {
  const p = project.value
  if (!p) return null
  if (lane === 'sketch') {
    const span =
      (p.harmonySketch ?? []).find((s) => s.locked && s.startTick <= tick && tick < s.endTick) ??
      chordDeclaredSegments.value.find((s) => s.startTick <= tick && tick < s.endTick)
    if (!span || span.rootPc == null) return null
    const rawQ = String(span.quality ?? 'major')
    const quality = isHarmonySketchQuality(rawQ) ? rawQ : natureToSketchQuality(rawQ)
    const leadMidi = prefs.tagRollSketchLockLeadVoicing ? harmonyLeadMidiAt(tick) : null
    return resolveSketchHearMidis({
      startTick: span.startTick,
      rootPc: span.rootPc,
      quality,
      leadMidi,
      mode: 'oneshot',
      tonality: p.tonality,
    })
  }
  const seg = chordDetectSegments.value.find(
    (s) => s.startTick <= tick && tick < s.endTick && s.rootPc != null,
  )
  if (!seg || seg.rootPc == null) return null
  const leadMidi = prefs.tagRollDetectedLockLeadVoicing ? harmonyLeadMidiAt(tick) : null
  return resolveSketchHearMidis({
    startTick: seg.startTick,
    rootPc: seg.rootPc,
    quality: natureToSketchQuality(seg.quality ?? 'major'),
    leadMidi,
    mode: 'oneshot',
    tonality: p.tonality,
  })
}

/**
 * Chord at tick — TTBB stack (ghosts when Harmonize/Coach preview) plus Sketch/Detected
 * when those mixer strips are audible. `forceDetected` hears Detected even if muted (alt cycle).
 */
async function auditionTick(
  tick: number,
  opts?: { forceDetected?: boolean },
): Promise<void> {
  const p = project.value
  if (!p) return
  stopSketchHear()
  // Cut the previous stack quickly so rapid ←/→ / H doesn't smear chords together.
  stopHearStack(HEAR_STACK_RETRIGGER_FADE_SEC)
  const melodyPartId = melodyPartAtTick(p, tick)
  const notes = notesForColumnAudition({
    notes: p.notes,
    tick,
    ghosts: ghostNotes.value,
    melodyPartId,
  })
  const tone = ensurePlayer()
  await tone.warmUp?.()
  const mix = syncProjectMix(p.parts, p.mix)
  const sounding = notes.filter((n) => !n.partId || isPartAudible(n.partId, mix))
  const batch = ++hearStackSeq
  const voices: AuditionVoice[] = []

  for (const n of sounding) {
    const { volume, pan } = n.partId
      ? mixForPart(n.partId, mix)
      : { volume: 0.9, pan: 0 }
    voices.push({
      voiceKey: `hear-${batch}-${n.id}`,
      midi: n.midi,
      gain: volume,
      pan,
    })
  }

  const skGain = sketchMixGain(mix)
  if (skGain > 0) {
    const midis = chordLayerMidisAtTick(tick, 'sketch')
    if (midis?.length) {
      const { pan } = mixForPart(TAG_ROLL_SKETCH_MIX_ID, mix)
      for (let i = 0; i < midis.length; i++) {
        voices.push({
          voiceKey: `hear-${batch}-sk-${i}`,
          midi: midis[i]!,
          gain: 0.55 * skGain,
          pan,
        })
      }
    }
  }

  let detGain = detectedMixGain(mix)
  if (opts?.forceDetected && !(detGain > 0)) {
    const vol = mixForPart(TAG_ROLL_DETECTED_MIX_ID, mix).volume
    detGain = vol > 0 ? vol : TAG_ROLL_DETECTED_VOLUME
  }
  if (detGain > 0) {
    const midis = chordLayerMidisAtTick(tick, 'detected')
    if (midis?.length) {
      const { pan } = mixForPart(TAG_ROLL_DETECTED_MIX_ID, mix)
      for (let i = 0; i < midis.length; i++) {
        voices.push({
          voiceKey: `hear-${batch}-hd-${i}`,
          midi: midis[i]!,
          gain: 0.5 * detGain,
          pan,
        })
      }
    }
  }

  if (!voices.length) return
  const keys = voices.map((v) => v.voiceKey)
  hearStackKeys = keys
  await Promise.all(
    voices.map((v) =>
      tone.noteOn(midiToNote(v.midi), 0, {
        voiceKey: v.voiceKey,
        gain: v.gain,
        pan: v.pan,
      }),
    ),
  )
  if (batch !== hearStackSeq) return
  clearHearStackTimer()
  hearStackTimer = window.setTimeout(() => {
    hearStackTimer = null
    if (batch !== hearStackSeq) return
    const off = ensurePlayer()
    for (const key of keys) off.noteOff(key, true)
    if (hearStackKeys === keys) hearStackKeys = null
  }, HEAR_STACK_HOLD_MS)
}

function onHearStack(): void {
  void auditionTick(project.value?.view.playheadTick ?? 0)
}

/** Cycle Detected-lane alt naming/quality at the playhead and hear the new voicing. */
function onCycleDetectedAltAtPlayhead(): void {
  const p = project.value
  if (!p) return
  const tick = p.view.playheadTick ?? 0
  const seg = chordDetectSegments.value.find(
    (s) => s.startTick <= tick && tick < s.endTick && s.rootPc != null,
  )
  if (!seg || (seg.altCount ?? 0) < 2) return
  cycleChordDetectAlt(seg.startTick)
  void auditionTick(tick, { forceDetected: true })
}

function harmonyLeadMidiAt(tick: number): number | null {
  const p = project.value
  if (!p) return null
  const leadId = melodyPartAtTick(p, tick)
  const note = p.notes.find(
    (n) =>
      (!leadId || n.partId === leadId) &&
      n.startTick <= tick &&
      tick < n.startTick + n.durationTicks,
  )
  return note?.midi ?? null
}

async function onHearHarmonySketch(
  startTick: number,
  _endTick: number,
  draft?: { rootPc: number; quality: import('../lib/tagRoll/types').HarmonySketchQuality },
): Promise<void> {
  if (store.transportPlaying) return
  const p = project.value
  if (!p) return
  const detectSegs = chordDetectSegments.value.filter((s) => s.rootPc != null)
  const declaredSegs = [...chordDeclaredSegments.value].sort(
    (a, b) => a.startTick - b.startTick,
  )
  const seg =
    declaredSegs.find((s) => s.startTick === startTick) ??
    detectSegs.find((s) => s.startTick === startTick) ??
    chordAnalysisSegments.value.find((s) => s.startTick === startTick)
  const stored =
    (p.harmonySketch ?? []).find((s) => s.startTick === startTick) ??
    (seg ? (p.harmonySketch ?? []).find((s) => s.id === seg.id) : undefined)

  type SeqItem = {
    startTick: number
    rootPc: number
    quality: string
    /** Sketch wins over Detected at the same tick (matches mixer path). */
    lane: 'sketch' | 'detected'
  }
  const byTick = new Map<number, SeqItem>()
  for (const s of detectSegs) {
    if (s.rootPc == null) continue
    byTick.set(s.startTick, {
      startTick: s.startTick,
      rootPc: s.rootPc,
      quality: natureToSketchQuality(s.quality ?? 'major'),
      lane: 'detected',
    })
  }
  for (const s of declaredSegs) {
    if (s.rootPc == null) continue
    byTick.set(s.startTick, {
      startTick: s.startTick,
      rootPc: s.rootPc,
      quality: natureToSketchQuality(s.quality ?? 'major'),
      lane: 'sketch',
    })
  }
  const sequence = [...byTick.values()]
    .sort((a, b) => a.startTick - b.startTick)
    .map((s) => {
      const lock =
        s.lane === 'sketch'
          ? prefs.tagRollSketchLockLeadVoicing
          : prefs.tagRollDetectedLockLeadVoicing
      return {
        startTick: s.startTick,
        rootPc: s.rootPc,
        quality: s.quality,
        leadMidi: lock ? harmonyLeadMidiAt(s.startTick) : null,
      }
    })

  const rootPc = draft?.rootPc ?? stored?.rootPc ?? seg?.rootPc
  const quality =
    draft?.quality ??
    stored?.quality ??
    (seg?.quality && isHarmonySketchQuality(seg.quality) ? seg.quality : 'major')
  if (rootPc == null) return

  // Dock / lane Hear: Detected uses its own Lead-lock pref; Sketch (default) uses Sketch's.
  const hearFromDetected =
    laneChordSession.value?.variant === 'detected' ||
    (!stored && !!detectSegs.find((s) => s.startTick === startTick))
  const targetLockLead = hearFromDetected
    ? prefs.tagRollDetectedLockLeadVoicing
    : prefs.tagRollSketchLockLeadVoicing
  const targetLeadMidi = targetLockLead ? harmonyLeadMidiAt(startTick) : null
  const midis = resolveSketchHearMidis({
    startTick,
    rootPc,
    quality,
    leadMidi: targetLeadMidi,
    mode: draft ? 'hold' : 'oneshot',
    sequence: sequence.length ? sequence : undefined,
    tonality: p.tonality,
  })

  const tone = ensurePlayer()
  tone.allNotesOff(false)
  clearSketchHearTimer()
  sketchHearKeys = null
  const keys = midis.map((_, i) => `hs:${startTick}:${i}`)
  await Promise.all(
    midis.map((m, i) => tone.noteOn(midiToNote(m), 0, { voiceKey: keys[i]!, gain: 0.7 })),
  )
  if (draft) {
    sketchHearKeys = keys
    return
  }
  sketchHearKeys = keys
  sketchHearTimer = window.setTimeout(() => {
    stopSketchHear()
  }, 700)
}

function onStopHearHarmonySketch(): void {
  stopSketchHear()
}

/** Hear declared sketch at playhead — ignores TTBB stacks (shortcut J). */
function onHearSketchAtPlayhead(): void {
  const p = project.value
  if (!p) return
  const tick = p.view.playheadTick ?? 0
  const span =
    (p.harmonySketch ?? []).find((s) => s.locked && s.startTick <= tick && tick < s.endTick) ??
    chordDeclaredSegments.value.find((s) => s.startTick <= tick && tick < s.endTick)
  if (!span) return
  void onHearHarmonySketch(span.startTick, span.endTick)
}

function syncSketchToCoachPillars(): void {
  const tag = project.value
  if (!tag || !arrangingEnabled.value) return
  const linkId = `arr_${tag.id}`
  if (arrStore.current?.id !== linkId) return
  const existing = arrStore.current.pillars
  const fromSketch = pillarsFromHarmonySketch(tag.harmonySketch ?? [], (prefix) =>
    getArrangingServices().idGen.next(prefix),
  ).map((p) => {
    const hit =
      existing.find((e) => e.startTick === p.startTick && e.endTick === p.endTick) ??
      existing.find((e) => e.startTick < p.endTick && p.startTick < e.endTick && e.rootPc === p.rootPc)
    return {
      id: hit?.id ?? p.id,
      rootPc: p.rootPc,
      startTick: p.startTick,
      endTick: p.endTick,
      source: p.source,
      confirmed: p.confirmed,
    }
  })
  // Keep unconfirmed Coach drafts that do not overlap locked Chords spans
  const drafts = existing.filter(
    (d) =>
      !d.confirmed &&
      !fromSketch.some((s) => d.startTick < s.endTick && s.startTick < d.endTick),
  )
  arrStore.setPillars([...fromSketch, ...drafts])
}

const {
  navigateSelectedNote,
  onAssignMelodyPart,
  noteRolesMap,
  assignRolesMelodyName,
} = useAssignNoteRoles({
  project,
  arrangingEnabled,
  auditionMidi,
})

function onSketchLaneChanged(): void {
  syncSketchToCoachPillars()
  clearLaneChordSession()
}

function onHarmonyPreview(draft: HarmonyPreviewDraft | null): void {
  harmonyPreview.value = draft
}

function detectedHolesForLock(): {
  id: string
  startTick: number
  endTick: number
  rootPc: number
  quality: string
}[] {
  return chordDetectSegments.value
    .filter((s) => s.rootPc != null)
    .map((s) => ({
      id: s.id,
      startTick: s.startTick,
      endTick: s.endTick,
      rootPc: s.rootPc!,
      quality: s.quality ?? 'unknown',
    }))
}

function completeScopeRange() {
  const p = project.value
  const selected = p
    ? store.selectedSketchSpanIds
        .map((id) => (p.harmonySketch ?? []).find((s) => s.id === id))
        .filter((s): s is NonNullable<typeof s> => !!s)
    : []
  return resolveCompleteFromPartsRange({
    sketchSpans: selected,
    inspectRange: chordCursor.value,
  })
}

const completeFromPartsResults = ref<{
  filled: number
  locked: number
  skipped: number
  items: CompleteFromPartsItem[]
} | null>(null)

const canFillFromParts = computed(() => {
  const p = project.value
  if (!p) return false
  return hasSparseHarmonyInScope({ project: p, range: completeScopeRange() })
})

function onLockAllDetected(segId?: string): void {
  const allHoles = detectedHolesForLock()
  const scoped = segId
    ? allHoles.filter((h) => h.id === segId)
    : filterLockableDetectedHoles(allHoles, completeScopeRange())
  const holes = scoped
    .map((h) => {
      const quality = trySketchQualityFromNature(h.quality)
      return quality
        ? {
            id: h.id,
            startTick: h.startTick,
            endTick: h.endTick,
            rootPc: h.rootPc,
            quality,
          }
        : null
    })
    .filter((h): h is NonNullable<typeof h> => !!h)
  if (!holes.length) {
    snackbar.show(
      segId ? 'Could not lock this detection' : 'No vocab-ok detections to lock in range',
      { tone: 'info', ms: 2200 },
    )
    return
  }
  const n = store.lockDetectedAsMyChords(holes)
  if (n > 0) syncSketchToCoachPillars()
}

function onCompleteFromParts(): void {
  const range = completeScopeRange()
  const result = store.completeFromParts({
    detectHoles: detectedHolesForLock(),
    range,
    profile: chordContestProfile.value,
  })
  if (result.items.length > 0) {
    completeFromPartsResults.value = {
      filled: result.filled,
      locked: result.locked,
      skipped: result.skipped,
      items: result.items,
    }
  } else {
    completeFromPartsResults.value = null
  }
  if (result.filled > 0 || result.locked > 0) syncSketchToCoachPillars()
  if (result.filled === 0 && result.locked === 0 && result.skipped === 0) {
    snackbar.show('Nothing to fill in range', { tone: 'info', ms: 2200 })
  }
}

function onCompleteFromPartsSeek(startTick: number, endTick: number): void {
  relayCoachFocusRange(startTick, endTick, 'none')
}

function onCycleDetectedAlt(seg: { startTick: number }): void {
  cycleChordDetectAlt(seg.startTick)
  void auditionTick(seg.startTick, { forceDetected: true })
}

function onHarmonyCommitAt(payload: {
  raw: string
  startTick: number
  endTick: number
  id?: string
  keepEditing?: boolean
}): void {
  const p = project.value
  if (!p) return
  const parsed = parseHarmonyEntry(payload.raw, {
    tonality: p.tonality,
    mode: p.tonalityMode ?? 'major',
    preferFlats: p.preferFlats,
    entryMode: chordDeclaredMode.value === 'roman' ? 'roman' : 'name',
  })
  if (!parsed) {
    snackbar.show('Could not parse chord', { tone: 'info', ms: 2000 })
    return
  }
  const id = store.upsertHarmonySketchSpan({
    id: payload.id,
    startTick: payload.startTick,
    endTick: Math.max(payload.startTick + 1, payload.endTick),
    rootPc: parsed.rootPc,
    quality: parsed.quality,
    source: 'user',
    locked: true,
  })
  syncSketchToCoachPillars()
  // New paint: select + open Chords in Sketch mode unless Tab-chaining / blank.
  if (
    shouldOpenChordsAfterSketchCommit({
      payloadId: payload.id,
      keepEditing: payload.keepEditing,
      quality: parsed.quality,
      writtenId: id,
    })
  ) {
    void nextTick(() => {
      const seg = chordDeclaredSegments.value.find((s) => s.id === id)
      if (seg) {
        onLaneChordEdit('declared', seg)
        return
      }
      // Analysis list lag — still open Chords on the new span id.
      store.selectSketchSpans([id!])
      setChordCursor(
        {
          startTick: payload.startTick,
          endTick: Math.max(payload.startTick + 1, payload.endTick),
        },
        { select: 'none' },
      )
      laneChordSession.value = { variant: 'declared', segId: id! }
      coachOpen.value = false
      harmonizeOpen.value = true
      void nextTick(() => harmonizeRef.value?.forceSketchApplyMode?.())
    })
  } else if (id) {
    store.selectSketchSpans([id])
  }
}

function onHarmonyGeometry(payload: { id: string; startTick: number; endTick: number }): void {
  const p = project.value
  if (!p) return
  const span = (p.harmonySketch ?? []).find((s) => s.id === payload.id)
  if (!span) return
  store.upsertHarmonySketchSpan({
    ...span,
    startTick: payload.startTick,
    endTick: Math.max(payload.startTick + 1, payload.endTick),
    locked: true,
    source: span.source === 'detect' ? 'user' : span.source,
  })
  syncSketchToCoachPillars()
}

function onHarmonyGeometryMany(
  payloads: Array<{ id: string; startTick: number; endTick: number }>,
): void {
  store.moveSketchSpansGeometry(payloads)
  syncSketchToCoachPillars()
}

function onAuditionColumn(payload: { tick: number; movePlayhead: boolean }): void {
  if (store.transportPlaying) {
    if (payload.movePlayhead) {
      store.setPlayheadTick(payload.tick)
      scheduler?.seek(payload.tick)
    }
    return
  }
  if (payload.movePlayhead) store.setPlayheadTick(payload.tick)
  void auditionTick(payload.tick)
}

function onExportMidi(mode: MidiExportMode): void {
  if (!project.value) return
  const { midiExporter } = getTagStudioServices()
  downloadMidi(midiExporter, project.value, mode)
}

function onExportMusicXml(): void {
  if (!project.value) return
  const { musicXmlExporter } = getTagStudioServices()
  downloadMusicXml(musicXmlExporter, project.value)
}

function onExportJson(): void {
  if (!project.value) return
  downloadTagRollProjectJson(project.value)
}

function onImportJsonClick(): void {
  if (importJsonBusy.value) return
  importJsonInput.value?.click()
}

function onImportMusicXmlClick(): void {
  if (importJsonBusy.value) return
  importMusicXmlInput.value?.click()
}

async function onImportJsonFile(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || importJsonBusy.value) return
  importJsonBusy.value = true
  try {
    const parsed = await readTagRollProjectJsonFile(file)
    if (!parsed.ok) {
      snackbar.show(parsed.error, { title: 'Import failed', tone: 'error', ms: 4000 })
      return
    }
    const p = await store.importProject(parsed.project, { replaceBlankCurrent: true })
    snackbar.show(`Imported “${p.title}”`, { title: 'Imported', tone: 'ok', ms: 2500 })
    if (String(route.params.id) !== p.id) {
      await router.push({ name: 'tag-studio-edit', params: { id: p.id } })
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to import project'
    snackbar.show(msg, { title: 'Import failed', tone: 'error', ms: 4000 })
    console.error('Failed to import project:', err)
  } finally {
    importJsonBusy.value = false
  }
}

async function onImportMusicXmlFile(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || importJsonBusy.value) return
  importJsonBusy.value = true
  try {
    const parsed = await readTagRollMusicXmlFile(file)
    if (!parsed.ok) {
      snackbar.show(parsed.error, { title: 'MusicXML import failed', tone: 'error', ms: 4500 })
      return
    }
    const p = await store.importProject(parsed.project, { replaceBlankCurrent: true })
    snackbar.show(`Imported “${p.title}” from MusicXML`, {
      title: 'Imported',
      tone: 'ok',
      ms: 2500,
    })
    if (String(route.params.id) !== p.id) {
      await router.push({ name: 'tag-studio-edit', params: { id: p.id } })
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to import MusicXML'
    snackbar.show(msg, { title: 'MusicXML import failed', tone: 'error', ms: 4500 })
    console.error('Failed to import MusicXML:', err)
  } finally {
    importJsonBusy.value = false
  }
}

async function onExportAudio(kind: 'mix' | 'parts' | 'partLeft'): Promise<void> {
  if (!project.value || exportBusy.value) return
  exportBusy.value = true
  exportBusyLabel.value = 'Rendering MP3…'
  try {
    const { audioBounce } = getTagStudioServices()
    await downloadAudio(audioBounce, project.value, {
      mix: kind === 'mix',
      perPart: kind === 'parts',
      partLeft: kind === 'partLeft',
      format: 'mp3',
      onProgress: (p) => {
        exportBusyLabel.value = p.label
      },
    })
    snackbar.show(
      kind === 'mix'
        ? 'Downloaded mix MP3'
        : kind === 'parts'
          ? 'Downloaded part MP3s'
          : 'Downloaded Mix + part-left MP3s',
    )
  } catch (e) {
    snackbar.show(e instanceof Error ? e.message : 'MP3 export failed', { tone: 'error' })
  } finally {
    exportBusy.value = false
    exportBusyLabel.value = ''
  }
}

async function onSaveLibrary(): Promise<void> {
  if (!project.value || saveBusy.value) return
  saveBusy.value = true
  try {
    const { entryId } = await saveTagRollToLibrary(project.value, {
      mix: true,
      perPart: true,
      updateLinked: true,
    })
    store.setLocalEntryId(entryId)
    snackbar.show('Saved to My Library', {
      action: {
        label: 'Open',
        onClick: () => {
          void router.push({ name: 'library-doc', params: { id: entryId } })
        },
      },
    })
  } catch (e) {
    snackbar.show(e instanceof Error ? e.message : 'Save to My Library failed', {
      tone: 'error',
    })
  } finally {
    saveBusy.value = false
  }
}

function onMove(payload: { id: string; midi: number; startTick: number }): void {
  store.updateNoteLive(payload.id, { midi: payload.midi, startTick: payload.startTick })
}

function onMoveGroup(
  updates: Array<{ id: string; midi: number; startTick: number }>,
): void {
  store.updateNotesLive(updates)
}

function onResize(payload: { id: string; startTick: number; durationTicks: number }): void {
  store.updateNoteLive(payload.id, {
    startTick: payload.startTick,
    durationTicks: payload.durationTicks,
  })
}

function onSelect(id: string | null, opts?: { additive?: boolean }): void {
  if (id == null) {
    // Empty piano-roll click — clear notes + Sketch (inspect already cleared by viewport).
    clearRollSelection()
    return
  }
  store.selectNote(id, opts)
}

function onSelectMany(ids: string[], opts?: { additive?: boolean }): void {
  store.selectNotes(ids, opts)
}

function onGhost(
  ghosts: { role?: string; midi: number; startTick: number; durationTicks: number; color: string; overlay?: boolean }[],
): void {
  ghostNotes.value = ghosts.map((g) => ({
    midi: g.midi, startTick: g.startTick, durationTicks: g.durationTicks, color: g.color, overlay: g.overlay,
  }))
}

function onHarmonizeClose(): void {
  if (isPopoutWindow.value) {
    onHarmonizeCloseFromPopout()
    return
  }
  clearLaneChordSession()
  harmonizeOpen.value = false
  ghostNotes.value = []
  if (harmonyPreview.value?.source === 'harmonize') harmonyPreview.value = null
}

function onChordsDeclared(): void {
  syncSketchToCoachPillars()
  // Detected promote → treat as Sketch cell for lane chrome.
  const id = store.selectedSketchSpanIds[0]
  if (id && laneChordSession.value?.variant === 'detected') {
    laneChordSession.value = { variant: 'declared', segId: id }
  } else if (id && laneChordSession.value?.variant === 'declared') {
    laneChordSession.value = { variant: 'declared', segId: id }
  }
}

function onChordsRemoveSketch(): void {
  const ids = store.selectedSketchSpanIds
  if (!ids.length) return
  const toNeighbor = (
    x: (typeof chordDeclaredSegments.value)[number],
  ): import('../lib/tagRoll/harmonySketch').HarmonyAbsorbNeighbor | null => {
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
    left?: import('../lib/tagRoll/harmonySketch').HarmonyAbsorbNeighbor | null
    right?: import('../lib/tagRoll/harmonySketch').HarmonyAbsorbNeighbor | null
  }> = []
  for (const list of [chordDeclaredSegments.value, chordDetectSegments.value]) {
    for (let i = 0; i < list.length; i++) {
      const cur = list[i]!
      if (!ids.includes(cur.id)) continue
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
  syncSketchToCoachPillars()
  clearLaneChordSession()
}

function onHarmonizeOpenInCoach(seed: CoachOpenChooseSeed): void {
  onHarmonizeClose()
  requestCoachUi({ type: 'openChoose', ...seed })
  ensureCoachOpen()
}

function onKeyChangeClose(): void {
  keyChangeOpen.value = false
}

function onTweaksClose(): void {
  tweaksOpen.value = false
}

function toggleHarmonize(): void {
  if (harmonizeOpen.value) onHarmonizeClose()
  else {
    clearLaneChordSession()
    coachOpen.value = false
    keyChangeOpen.value = false
    tweaksOpen.value = false
    store.assignNoteRolesActive = false
    if (sheetLayoutEdit.value) exitSheetLayoutEdit()
    harmonizeOpen.value = true
  }
}

function toggleKeyChange(): void {
  if (!betaFeatures.value) return
  if (keyChangeOpen.value) onKeyChangeClose()
  else {
    clearLaneChordSession()
    coachOpen.value = false
    if (harmonizeOpen.value) onHarmonizeClose()
    tweaksOpen.value = false
    store.assignNoteRolesActive = false
    keyChangeOpen.value = true
  }
}

function toggleTweaks(): void {
  if (!betaFeatures.value) return
  if (tweaksOpen.value) onTweaksClose()
  else {
    clearLaneChordSession()
    coachOpen.value = false
    if (harmonizeOpen.value) onHarmonizeClose()
    keyChangeOpen.value = false
    sheetFormatOpen.value = false
    store.assignNoteRolesActive = false
    tweaksOpen.value = true
  }
}

function exitSheetLayoutEdit(): void {
  if (!sheetLayoutEdit.value) return
  sheetLayoutEdit.value = false
  sheetFormatOpen.value = false
  sheetSelectedMeasures.value = []
  sheetViewportRef.value?.clearMarkSelection?.()
}

async function enterSheetLayoutEdit(): Promise<void> {
  if (!sheetViewActive.value) return
  sheetLayoutEdit.value = true
  clearLaneChordSession()
  coachOpen.value = false
  if (harmonizeOpen.value) onHarmonizeClose()
  keyChangeOpen.value = false
  tweaksOpen.value = false
  marksOpen.value = false
  partsOpen.value = false
  sheetPrintOpen.value = false
  store.assignNoteRolesActive = false
  sheetFormatOpen.value = true
  await nextTick()
  // Stay on the Format feature grid — don't auto-drill into Marks/Layout.
  sheetFormatPanelRef.value?.openFeature?.(null)
}

/** Format toolbar toggle = enter/exit layout editing. */
function toggleSheetFormat(): void {
  if (sheetLayoutEdit.value) exitSheetLayoutEdit()
  else void enterSheetLayoutEdit()
}

function onSheetFormatClose(): void {
  exitSheetLayoutEdit()
}

function openSheetPrint(): void {
  if (sheetLayoutEdit.value) exitSheetLayoutEdit()
  else sheetFormatOpen.value = false
  sheetPrintOpen.value = true
  if (project.value?.view.sheetLayout !== 'page') {
    store.setSheetLayout('page')
  }
}

function onSheetPrintClose(): void {
  sheetPrintOpen.value = false
}

function sheetExportOpts() {
  return { detectSegments: chordDetectSegments.value }
}

async function onExportSheetPng(): Promise<void> {
  const p = project.value
  if (!p) return
  try {
    const { exportSheetImage } = await import('../lib/tagRoll/sheetScoreExport')
    await exportSheetImage(p, 'png', sheetExportOpts())
  } catch (e) {
    snackbar.show(e instanceof Error ? e.message : 'PNG export failed', { tone: 'error' })
  }
}

async function onExportSheetWebp(): Promise<void> {
  const p = project.value
  if (!p) return
  try {
    const { exportSheetImage } = await import('../lib/tagRoll/sheetScoreExport')
    await exportSheetImage(p, 'webp', sheetExportOpts())
  } catch (e) {
    snackbar.show(e instanceof Error ? e.message : 'WebP export failed', { tone: 'error' })
  }
}

async function onExportSheetPdf(): Promise<void> {
  const p = project.value
  if (!p) return
  try {
    const { exportSheetPdfRaster } = await import('../lib/tagRoll/sheetScoreExport')
    await exportSheetPdfRaster(p, sheetExportOpts())
  } catch (e) {
    snackbar.show(e instanceof Error ? e.message : 'PDF export failed', { tone: 'error' })
  }
}

async function onExportSheetPdfVector(): Promise<void> {
  const p = project.value
  if (!p) return
  try {
    const { exportSheetPdfVector } = await import('../lib/tagRoll/sheetScoreExport')
    await exportSheetPdfVector(p, sheetExportOpts())
  } catch (e) {
    snackbar.show(e instanceof Error ? e.message : 'Vector PDF export failed', { tone: 'error' })
  }
}

const sheetViewActive = computed(
  () =>
    !!project.value &&
    project.value.view.mode === 'view' &&
    project.value.view.scoreSurface === 'sheet',
)

watch(sheetViewActive, (on) => {
  if (!on) {
    if (sheetLayoutEdit.value) exitSheetLayoutEdit()
    sheetFormatOpen.value = false
    sheetPrintOpen.value = false
    sheetSelectedMeasures.value = []
    sheetTroubleMeasures.value = []
  } else {
    marksOpen.value = false
  }
})

/** Layout lane / Format measure selection → keep those bars on-screen. */
watch(
  sheetSelectedMeasures,
  (indices) => {
    if (!sheetViewActive.value || !indices.length) return
    // Prefer measure Delete/nudge over a leftover mark selection.
    sheetViewportRef.value?.clearMarkSelection?.()
    void nextTick(() => {
      sheetViewportRef.value?.ensureMeasuresIntoView?.(indices)
    })
  },
)

function toggleRoles(): void {
  if (store.assignNoteRolesActive) {
    store.assignNoteRolesActive = false
    return
  }
  clearLaneChordSession()
  coachOpen.value = false
  marksOpen.value = false
  keyChangeOpen.value = false
  tweaksOpen.value = false
  if (harmonizeOpen.value) onHarmonizeClose()
  store.assignNoteRolesActive = true
  // Show role chrome only — melody stripes stay off until Marks toggles them.
  if (project.value?.view.roleDisplay === 'off' || project.value?.view.roleDisplay === 'roles' || project.value?.view.roleDisplay === 'both') {
    store.setRoleDisplay('melody')
  }
  const arr = arrStore.current
  if (arr && project.value && arr.id === `arr_${project.value.id}`) {
    store.importMelodyRolesFromArrangement(arr.melody)
  }
}

function toggleMarks(): void {
  if (marksOpen.value) {
    marksOpen.value = false
    return
  }
  marksOpen.value = true
  partsOpen.value = false
  mixerOpen.value = false
}

function toggleParts(): void {
  if (partsOpen.value) {
    partsOpen.value = false
    return
  }
  partsOpen.value = true
  marksOpen.value = false
  mixerOpen.value = false
}

function onToggleMixer(): void {
  mixerOpen.value = !mixerOpen.value
  if (mixerOpen.value) {
    partsOpen.value = false
    marksOpen.value = false
  }
}

function nudgePlayhead(dir: -1 | 1): void {
  const p = project.value
  if (!p) return
  const snap = p.snapTicks || 120
  store.setPlayheadTick(p.view.playheadTick + dir * snap)
}

function nudgeSelectedNotes(deltaMidi: number, deltaTicks: number): void {
  const p = project.value
  const ids = store.selectedNoteIds
  if (!p || !ids.length) return

  const selected = ids
    .map((id) => p.notes.find((n) => n.id === id))
    .filter((n): n is NonNullable<typeof n> => !!n)
  if (!selected.length) return

  let dMidi = deltaMidi
  let dTicks = deltaTicks
  for (const n of selected) {
    if (n.midi + dMidi > TAG_ROLL_MIDI_MAX) dMidi = TAG_ROLL_MIDI_MAX - n.midi
    if (n.midi + dMidi < TAG_ROLL_MIDI_MIN) dMidi = TAG_ROLL_MIDI_MIN - n.midi
    if (n.startTick + dTicks < 0) dTicks = -n.startTick
  }
  if (dMidi === 0 && dTicks === 0) return

  store.pushHistoryCheckpoint()
  const primaryId = store.selectedNoteId
  let audition: number | null = null
  const updates = selected.map((n) => {
    const midi = n.midi + dMidi
    const startTick = n.startTick + dTicks
    if (n.id === primaryId) audition = midi
    return { id: n.id, midi, startTick }
  })
  store.updateNotesLive(updates)
  if (audition != null) void auditionMidi(audition)
  else if (updates[0]) void auditionMidi(updates[0].midi)
}

function applyEnteringDuration(ticks: number, opts?: { applyToSelection?: boolean }): void {
  const next = Math.max(1, Math.round(ticks))
  store.addDurationTicks = next
  if (opts?.applyToSelection === false) return
  const ids = store.selectedNoteIds
  if (!ids.length) return
  store.pushHistoryCheckpoint()
  for (const id of ids) {
    store.updateNoteLive(id, { durationTicks: next })
  }
}

function setDurationPreset(index: number): void {
  const preset = TAG_ROLL_DURATION_PRESETS[index]
  if (!preset) return
  applyEnteringDuration(preset.ticks)
}

function nudgeDuration(dir: -1 | 1): void {
  const base = store.selectedNote?.durationTicks ?? store.addDurationTicks
  applyEnteringDuration(stepDurationTicks(base, dir))
}

/** Toggle a rhythmic dot on selected notes (and the entering duration). */
function toggleDottedDuration(): void {
  const ids = store.selectedNoteIds
  if (ids.length) {
    store.pushHistoryCheckpoint()
    const notes = store.current?.notes ?? []
    for (const id of ids) {
      const n = notes.find((x) => x.id === id)
      if (n) {
        store.updateNoteLive(id, {
          durationTicks: toggleDottedDurationTicks(n.durationTicks),
        })
      }
    }
  }
  store.addDurationTicks = toggleDottedDurationTicks(store.addDurationTicks)
}

/** Chord Walk / dialogs own the keyboard — Note Entry keys step aside. */
const noteEntrySuspended = computed(
  () =>
    (((coachOpen.value || coachDetached.value) && coachRollNavState.value.chordMode) ||
      harmonizeOpen.value) ||
    shortcutsOpen.value ||
    tupletEditorOpen.value,
)

const { runNoteEntryAction, handleNoteEntryKey } = useTagRollNoteEntry({
  store,
  project,
  suspended: noteEntrySuspended,
  overlayOpen: () =>
    partsOpen.value ||
    marksOpen.value ||
    mixerOpen.value ||
    keyChangeOpen.value ||
    tweaksOpen.value ||
    sheetFormatOpen.value ||
    coachOpen.value ||
    coachDetached.value ||
    !!store.expressionTool ||
    store.tupletTool ||
    store.assignNoteRolesActive,
  auditionMidi,
  ensureSelectedNoteInView,
  followTransportPlayhead,
  onPrevMeasure,
  onNextMeasure,
})

function onKeyDown(e: KeyboardEvent): void {
  if (isTypingTarget(e.target)) return
  if (!project.value) return

  const mod = matchModKey(e)
  const key = e.key
  const readOnly = project.value.view.mode === 'view'
  const sheetSurface =
    readOnly && project.value.view.scoreSurface === 'sheet'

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
    if (harmonizeOpen.value) store.undo()
    else store.cancelLastEdit()
    return
  }

  if (handleNoteEntryKey(e, readOnly)) return

  if (sheetSurface && sheetLayoutEdit.value) {
    const markSel = sheetViewportRef.value?.getMarkSelection?.() ?? null
    const ctx = sheetLayoutHotkeyContextFromEvent(e, {
      markSelected: !!markSel,
      measuresSelected: sheetSelectedMeasures.value.length > 0,
    })
    const action = resolveSheetLayoutHotkey(e, ctx)
    if (sheetLayoutHotkeyShouldPrevent(action)) {
      e.preventDefault()
      if (action.type === 'clearMark') {
        sheetViewportRef.value?.clearMarkSelection?.()
        return
      }
      if (action.type === 'nudgeMark') {
        sheetViewportRef.value?.nudgeSelected?.(action.dx, action.dy)
        return
      }
      if (!sheetFormatPanelRef.value?.handleLayoutHotkeyAction?.(action)) {
        sheetMeasureLaneRef.value?.handleLayoutHotkeyAction?.(action)
      }
      return
    }
  }

  if (mod && (key.toLowerCase() === 'c' || key.toLowerCase() === 'x')) {
    if (readOnly) return
    e.preventDefault()
    if (store.chordsLaneFocused) {
      if (key.toLowerCase() === 'x') {
        if (store.cutSelectedSketchSpans()) syncSketchToCoachPillars()
      } else store.copySelectedSketchSpans()
    } else if (key.toLowerCase() === 'x') store.cutSelectedNotes()
    else store.copySelectedNotes()
    return
  }
  if (mod && key.toLowerCase() === 'v') {
    if (readOnly) return
    e.preventDefault()
    if (store.chordsLaneFocused) {
      if (store.pasteSketchSpansAtPlayhead()) syncSketchToCoachPillars()
    } else store.pasteNotesAtPlayhead()
    return
  }
  // Sketch split at playhead (blade) — `|` when one span is selected.
  if (!readOnly && (key === '|' || (key === '\\' && e.shiftKey))) {
    if (store.selectedSketchSpanIds.length === 1) {
      e.preventDefault()
      if (store.splitSelectedSketchAtPlayhead()) syncSketchToCoachPillars()
      return
    }
  }
  if (mod && key.toLowerCase() === 'a') {
    if (readOnly) return
    e.preventDefault()
    if (store.chordsLaneFocused) {
      store.selectSketchSpans((project.value.harmonySketch ?? []).filter((s) => s.locked).map((s) => s.id))
      return
    }
    const p = project.value
    if (!p) return
    const focus = p.view.focusActivePart ? p.view.activePartId : null
    const ids = p.notes
      .filter((n) => !focus || n.partId === focus)
      .map((n) => n.id)
    store.selectNotes(ids)
    return
  }

  if (mod) return

  if (key === ' ' || key === 'Spacebar') {
    e.preventDefault()
    onSpaceTransport()
    return
  }
  if (key === 'Enter') {
    // Chords / Coach: Enter = Apply. Else play / pause in place.
    const chordWalkActive =
      ((coachOpen.value || coachDetached.value) && coachRollNavState.value.chordMode) ||
      harmonizeOpen.value
    if (
      matchChordWalkKey({
        chordWalkActive,
        typingTarget: false,
        rolesAssignActive: !!store.assignNoteRolesActive,
        shiftKey: e.shiftKey,
        key,
      }) === 'apply'
    ) {
      e.preventDefault()
      if (harmonizeOpen.value) harmonizeRef.value?.applySelectedSuggest?.()
      else coachRollTransportPrimary()
      return
    }
    if (store.selectedTupletId && !chordWalkActive) {
      e.preventDefault()
      tupletEditorOpen.value = true
      return
    }
    e.preventDefault()
    onEnterTransport()
    return
  }
  if (key === 'Escape') {
    e.preventDefault()
    // Roles stays open on Esc — only clear the note selection (exit via Roles toggle or ✕).
    if (store.assignNoteRolesActive) {
      store.selectNote(null)
      return
    }
    if (tupletEditorOpen.value) {
      onTupletEditorClose()
      return
    }
    if (shortcutsOpen.value) {
      shortcutsOpen.value = false
      return
    }
    if (titleEditing.value) {
      cancelTitleEdit()
      return
    }
    // Selection first — keep Chords / Coach open until Esc with nothing selected.
    if (clearRollSelection()) return
    if (sheetLayoutEdit.value) {
      exitSheetLayoutEdit()
      return
    }
    if (harmonizeOpen.value) {
      onHarmonizeClose()
      return
    }
    if (coachOpen.value || coachDetached.value) {
      onCoachClose()
      return
    }
    if (partsOpen.value) {
      partsOpen.value = false
      return
    }
    if (marksOpen.value) {
      marksOpen.value = false
      return
    }
    if (mixerOpen.value) {
      mixerOpen.value = false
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
    shortcutsOpen.value = !shortcutsOpen.value
    return
  }
  if (key === 'Home') {
    e.preventDefault()
    onReturnToZero()
    return
  }

  // Chord Walk: ↑↓ suggests, [/] inversion, W closed/wide, F/Enter apply,
  // Tab apply+next Sketch / Shift+Tab previous Sketch, H hear, Q empty.
  // ←→ move notes on the selected part (like a note click) and sync the edit chord below.
  {
    const chordWalkActive =
      ((coachOpen.value || coachDetached.value) && coachRollNavState.value.chordMode) ||
      harmonizeOpen.value
    const walk = matchChordWalkKey({
      chordWalkActive,
      typingTarget: isTypingTarget(e.target),
      rolesAssignActive: !!store.assignNoteRolesActive,
      shiftKey: e.shiftKey,
      key,
    })
    if (walk) {
      // Sketch Tab walk is Chords-panel-only — do not steal Tab from Coach / browser focus.
      if (
        (walk === 'applyNextSketch' || walk === 'prevSketch') &&
        !harmonizeOpen.value
      ) {
        // fall through
      } else {
        e.preventDefault()
        if (walk === 'prevSuggest' || walk === 'nextSuggest') {
          const dir = walk === 'prevSuggest' ? -1 : 1
          if (harmonizeOpen.value) harmonizeRef.value?.stepSuggest?.(dir)
          else coachRollNavStepSuggest(dir)
          return
        }
        if (walk === 'prevVoicing' || walk === 'nextVoicing') {
          const dir = walk === 'prevVoicing' ? -1 : 1
          if (harmonizeOpen.value) harmonizeRef.value?.stepVoicing?.(dir)
          else coachRollNavStepVoicing(dir)
          return
        }
        if (walk === 'toggleSpread') {
          if (harmonizeOpen.value) harmonizeRef.value?.toggleSpread?.()
          else coachRollNavToggleSpread()
          return
        }
        if (walk === 'apply') {
          if (harmonizeOpen.value) harmonizeRef.value?.applySelectedSuggest?.()
          else coachRollTransportPrimary()
          return
        }
        if (walk === 'applyNextSketch') {
          harmonizeRef.value?.applyNextSketch?.()
          return
        }
        if (walk === 'prevSketch') {
          harmonizeRef.value?.prevSketch?.()
          return
        }
        if (walk === 'hear') {
          if (coachOpen.value || coachDetached.value) coachRollTransportHear()
          else if (harmonizeOpen.value) harmonizeRef.value?.hearSelectedSuggest?.()
          else onHearStack()
          return
        }
        if (walk === 'nextEmpty') {
          if (harmonizeOpen.value) harmonizeRef.value?.stepNextEmpty?.()
          else coachRollTransportSecondary()
          return
        }
        return
      }
    }
  }

  if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown') {
    e.preventDefault()
    const mode = project.value.view.mode
    const hasSel = store.selectedNoteIds.length > 0
    // Sheet view: ←/→ step stacks (+ hear); Shift+←/→ jump measure starts (silent).
    if (sheetSurface && (key === 'ArrowLeft' || key === 'ArrowRight')) {
      if (e.shiftKey) {
        if (key === 'ArrowLeft') onPrevMeasure()
        else onNextMeasure()
      } else {
        onSheetStepStack(key === 'ArrowLeft' ? -1 : 1)
      }
      return
    }
    if (hasSel && e.shiftKey && mode !== 'view') {
      const snap = project.value.snapTicks || 120
      if (key === 'ArrowLeft') nudgeSelectedNotes(0, -snap)
      else if (key === 'ArrowRight') nudgeSelectedNotes(0, snap)
      else if (key === 'ArrowUp') nudgeSelectedNotes(1, 0)
      else nudgeSelectedNotes(-1, 0)
      return
    }
    // Same-part note nav (including while Coach/Harmonize are open). Selection syncs
    // the edit chord; playhead-only moves below do not.
    if (hasSel && navigateSelectedNote(key)) {
      ensureSelectedNoteInView()
      return
    }
    if (key === 'ArrowLeft') nudgePlayhead(-1)
    else if (key === 'ArrowRight') nudgePlayhead(1)
    return
  }
  if (key === ',') {
    e.preventDefault()
    nudgePlayhead(-1)
    return
  }
  if (key === '.') {
    e.preventDefault()
    // With notes selected: toggle dotted length. Otherwise nudge the playhead.
    if (!readOnly && store.selectedNoteIds.length) toggleDottedDuration()
    else nudgePlayhead(1)
    return
  }
  if (key === 'Delete' || key === 'Backspace') {
    if (tupletEditorOpen.value) return
    if (readOnly) return
    const exprId = store.selectedExpressionId
    if (exprId) {
      e.preventDefault()
      const marker = project.value.tempoMarkers.find((m) => m.id === exprId)
      if (marker?.tick === 0) return // never delete the start tempo via keyboard
      if (marker) store.deleteTempoMarker(exprId)
      else store.deleteExpression(exprId)
      return
    }
    if (store.selectedSketchSpanIds.length) {
      e.preventDefault()
      const toNeighbor = (
        x: (typeof chordDetectSegments.value)[number],
      ): import('../lib/tagRoll/harmonySketch').HarmonyAbsorbNeighbor | null => {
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
        left?: import('../lib/tagRoll/harmonySketch').HarmonyAbsorbNeighbor | null
        right?: import('../lib/tagRoll/harmonySketch').HarmonyAbsorbNeighbor | null
      }> = []
      for (const list of [chordDeclaredSegments.value, chordDetectSegments.value]) {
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
      syncSketchToCoachPillars()
      clearLaneChordSession()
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
    nudgeDuration(-1)
    return
  }
  if (key === ']') {
    if (readOnly) return
    e.preventDefault()
    nudgeDuration(1)
    return
  }
  if (key === '>') {
    if (readOnly) return
    e.preventDefault()
    toggleDottedDuration()
    return
  }

  const lower = key.toLowerCase()
  if (project.value && !mod) {
    const part = findPartByHotkey(project.value.parts, lower)
    if (part) {
      e.preventDefault()
      const sheet =
        project.value.view.mode === 'view' &&
        project.value.view.scoreSurface === 'sheet'
      if (sheet) {
        store.patchPartMix(
          part.id,
          sheetPartVisibilityMixPatch(part.id, project.value.mix),
        )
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
    onStop()
    return
  }
  if (lower === 'm') {
    e.preventDefault()
    if (store.assignNoteRolesActive) onAssignMelodyPart()
    else toggleHarmonize()
    return
  }
  if (lower === 'h') {
    e.preventDefault()
    onHearStack()
    return
  }
  if (lower === 'j') {
    e.preventDefault()
    onHearSketchAtPlayhead()
    return
  }
  if (lower === 'a') {
    e.preventDefault()
    onCycleDetectedAltAtPlayhead()
    return
  }
  if (key >= '1' && key <= '6') {
    if (readOnly) return
    e.preventDefault()
    setDurationPreset(Number(key) - 1)
  }
}
</script>

<template>
  <section
    v-if="project"
    class="tr-ed"
    aria-label="Tag Roll editor"
  >
    <header class="top">
      <RouterLink class="back" to="/tag-studio" :title="tagRollTip('Back to projects')">
        ← Projects
      </RouterLink>
      <div class="title-row" :class="{ editing: titleEditing }">
        <template v-if="titleEditing">
          <div class="title-edit-block">
            <div class="title-edit-main">
              <input
                ref="titleInputRef"
                v-model="titleDraft"
                class="title-input"
                maxlength="120"
                aria-label="Arrangement name"
                :title="tagRollTip('Arrangement name')"
                @keydown.enter.prevent="commitTitleEdit"
                @keydown.escape.prevent="cancelTitleEdit"
              />
              <label class="title-confirm" :title="tagRollTip('Apply title and details')">
                <input
                  type="checkbox"
                  class="title-confirm-box"
                  aria-label="Apply title and details"
                  @change="commitTitleEdit"
                />
                <span class="title-confirm-mark" aria-hidden="true">✓</span>
              </label>
            </div>
            <button
              type="button"
              class="title-details-toggle"
              :aria-expanded="titleDetailsOpen"
              :title="tagRollTip('Subtitle, composer, arranger, footer')"
              @click="titleDetailsOpen = !titleDetailsOpen"
            >
              Additional details
              <span class="title-details-chevron" aria-hidden="true">{{
                titleDetailsOpen ? '▾' : '▸'
              }}</span>
            </button>
            <div v-if="titleDetailsOpen" class="title-details">
              <label class="title-detail-field">
                <span>Subtitle</span>
                <input
                  v-model="subtitleDraft"
                  type="text"
                  maxlength="120"
                  aria-label="Subtitle"
                  @keydown.enter.prevent="commitTitleEdit"
                  @keydown.escape.prevent="cancelTitleEdit"
                />
              </label>
              <label class="title-detail-field">
                <span>Composer</span>
                <input
                  v-model="composerDraft"
                  type="text"
                  maxlength="120"
                  aria-label="Composer"
                  @keydown.enter.prevent="commitTitleEdit"
                  @keydown.escape.prevent="cancelTitleEdit"
                />
              </label>
              <label class="title-detail-field">
                <span>Arranger</span>
                <input
                  v-model="arrangerDraft"
                  type="text"
                  maxlength="120"
                  aria-label="Arranger"
                  @keydown.enter.prevent="commitTitleEdit"
                  @keydown.escape.prevent="cancelTitleEdit"
                />
              </label>
              <label class="title-detail-field">
                <span>Footer note</span>
                <input
                  v-model="sheetNoteDraft"
                  type="text"
                  maxlength="400"
                  aria-label="Footer note"
                  @keydown.enter.prevent="commitTitleEdit"
                  @keydown.escape.prevent="cancelTitleEdit"
                />
              </label>
            </div>
          </div>
        </template>
        <template v-else>
          <h1 class="title-text" :title="project.title">{{ project.title || 'Untitled tag' }}</h1>
          <button
            v-if="project.view.mode !== 'view'"
            type="button"
            class="title-edit"
            :title="tagRollTip('Edit title and details')"
            aria-label="Edit title and details"
            @click="startTitleEdit"
          >
            ✎
          </button>
        </template>
      </div>
      <button
        type="button"
        class="shortcuts-btn"
        :title="tipByShortcutId('shortcuts', 'Keyboard shortcuts overview')"
        @click="shortcutsOpen = true"
      >
        Keyboard Shortcuts
      </button>
    </header>

    <TagRollToolbar
      :harmonize-open="harmonizeOpen"
      :key-change-open="keyChangeOpen"
      :tweaks-open="tweaksOpen"
      :roles-open="store.assignNoteRolesActive"
      :marks-open="marksOpen"
      :parts-open="partsOpen"
      :coach-open="coachOpen"
      :sheet-format-open="sheetFormatOpen"
      :arranging-enabled="arrangingEnabled"
      :voicing-ranges-open="prefs.tagRollVoicingRangesOpen"
      @export-midi="onExportMidi"
      @export-music-xml="onExportMusicXml"
      @export-audio="onExportAudio"
      @export-json="onExportJson"
      @import-json="onImportJsonClick"
      @import-music-xml="onImportMusicXmlClick"
      @save-library="onSaveLibrary"
      @open-harmonize="toggleHarmonize"
      @open-key-change="toggleKeyChange"
      @open-tweaks="toggleTweaks"
      @open-roles="toggleRoles"
      @open-marks="toggleMarks"
      @open-parts="toggleParts"
      @open-coach="openCoachFromToolbar"
      @toggle-voicing-ranges="prefs.toggleTagRollVoicingRangesOpen()"
      @open-sheet-format="toggleSheetFormat"
      @open-sheet-print="openSheetPrint"
      @export-sheet-png="onExportSheetPng"
      @export-sheet-webp="onExportSheetWebp"
      @export-sheet-pdf="onExportSheetPdf"
      @export-sheet-pdf-vector="onExportSheetPdfVector"
    />
    <input
      ref="importJsonInput"
      class="sr-only"
      type="file"
      accept="application/json,.json"
      aria-label="Import SingTags JSON project"
      @change="onImportJsonFile"
    />
    <input
      ref="importMusicXmlInput"
      class="sr-only"
      type="file"
      accept=".musicxml,.xml,.mxl,application/vnd.recordare.musicxml+xml,application/xml,text/xml"
      aria-label="Import MusicXML project"
      @change="onImportMusicXmlFile"
    />

    <p v-if="store.error" class="err" role="alert">{{ store.error }}</p>
    <p v-if="saveBusy" class="hint">Saving to My Library…</p>
    <p v-if="exportBusy" class="hint">{{ exportBusyLabel || 'Exporting…' }}</p>
    <p v-if="popoutHint || showDetachedBanner" class="hint" role="status">
      <template v-if="popoutHint">{{ popoutHint }}</template>
      <template v-if="showDetachedBanner">
        {{ detachedBannerLabel }} is on another window.
        <button type="button" class="linkish-inline" @click="onCoachPopIn">Pop in</button>
      </template>
    </p>

    <div class="stage" :class="{ 'dock-popout': isPopoutWindow }">
      <div class="stage-main">
        <div v-if="!isPopoutWindow" class="stage-left">
          <div class="stage-stack">
          <div class="stage-body">
            <div
              v-if="showPianoTote"
              class="tote-col"
              :style="{ width: `${TOTE_W}px`, flex: `0 0 ${TOTE_W}px` }"
            >
              <div
                class="ruler-gutter"
                :style="{ height: `${headerBandH}px` }"
                aria-hidden="true"
              />
              <TagRollTote
                :project="project"
                :viewport-height="toteViewportH"
                @scroll-y="(y) => project && store.setScroll(project.view.scrollX, y)"
              />
            </div>
            <TagRollVoicingRangePanel
              v-if="prefs.tagRollVoicingRangesOpen"
              :project="project"
              :viewport-height="toteViewportH"
              :header-band-h="headerBandH"
            />
            <div class="roll-col">
              <TagRollAssignRolesHud
                :active="store.assignNoteRolesActive"
                :melody-part-name="assignRolesMelodyName"
                :role-display="project.view.roleDisplay ?? 'off'"
                @close="store.assignNoteRolesActive = false"
                @update:role-display="(d) => store.setRoleDisplay(d)"
                @open-marks="toggleMarks"
              />
              <TagRollSheetViewport
                v-if="project.view.mode === 'view' && project.view.scoreSurface === 'sheet'"
                ref="sheetViewportRef"
                :project="project"
                :playing="store.transportPlaying"
                :detect-segments="chordDetectSegments"
                :selected-measure-indices="sheetSelectedMeasures"
                :layout-edit="sheetLayoutEdit"
                @scroll="(x, y) => store.setSheetScroll(x, y)"
                @playhead="onUserPlayhead"
                @sheet-zoom="(z) => store.setSheetZoom(z)"
                @sheet-page-view-zoom="(z) => store.setSheetPageViewZoom(z)"
                @update:selected-measure-indices="(v) => (sheetSelectedMeasures = v)"
                @update:trouble-measure-indices="(v) => (sheetTroubleMeasures = v)"
                @auto-fix-status="(msg) => sheetFormatPanelRef?.showAutoFixStatus?.(msg)"
                @audition-column="onAuditionColumn"
              />
              <TagRollSheetMeasureLane
                v-if="sheetLayoutEdit"
                ref="sheetMeasureLaneRef"
                :project="project"
                :selected-indices="sheetSelectedMeasures"
                :trouble-indices="sheetTroubleMeasures"
                :detect-segments="chordDetectSegments"
                @update:selected-indices="(v) => (sheetSelectedMeasures = v)"
                @auto-fix="(idxs) => sheetViewportRef?.runAutoFixOverlaps?.(idxs)"
              />
              <TagRollViewport
                v-if="!(project.view.mode === 'view' && project.view.scoreSurface === 'sheet')"
                ref="viewportRef"
                :project="project"
                :selected-note-ids="store.selectedNoteIds"
                :selected-sketch-span-ids="store.selectedSketchSpanIds"
                :ghost-notes="ghostNotes"
                :chord-cursor="chordCursor"
                :header-extra-h="0"
                :note-roles="noteRolesMap"
                @chord-cursor-change="onChordCursorChange"
                @scroll="(x, y) => store.setScroll(x, y)"
                @playhead="onUserPlayhead"
                @select="onSelect"
                @select-many="onSelectMany"
                @move="onMove"
                @move-group="onMoveGroup"
                @resize="onResize"
                @begin-gesture="store.pushHistoryCheckpoint()"
                @cell-size="(p) => store.setCellSize(p.cellW, p.cellH)"
                @audition-column="onAuditionColumn"
                @audition-note="(m) => void auditionMidi(m)"
                @preview-pitch="(m) => void previewPitch(m)"
                @pointer-hud="(p) => (pointerHud = p)"
                @open-tuplet-editor="openTupletEditor"
              />
              <div
                v-if="!(project.view.mode === 'view' && project.view.scoreSurface === 'sheet')"
                class="roll-hud"
                aria-live="polite"
              >
                {{ rollHudLabel }}
              </div>
              <ArrangingCoachRollNav v-if="showCoachRollNav" />
            </div>
          </div>
          <TagRollDeclaredLane
            v-if="showPianoTote && !prefs.tagRollChordsLaneCollapsed"
            :project="project"
            :segments="chordDeclaredSegments"
            :detect-segments="chordDetectSegments"
            :mode="chordDeclaredMode"
            :read-only="project.view.mode === 'view'"
            :left-gutter-px="leftGutterPx"
            :preview-draft="harmonyPreview"
            :edit-seg-id="
              laneChordSession?.variant === 'declared' ? laneChordSession.segId : null
            "
            @update:mode="setChordDeclaredMode"
            @focus-range="(a, b) => relayCoachFocusRange(a, b, 'none')"
            @hear="onHearHarmonySketch"
            @hear-stop="onStopHearHarmonySketch"
            @sketch-changed="onSketchLaneChanged"
            @edit="(seg) => onLaneChordEdit('declared', seg)"
            @commit-at="onHarmonyCommitAt"
            @geometry="onHarmonyGeometry"
            @geometry-many="onHarmonyGeometryMany"
            @begin-gesture="store.pushHistoryCheckpoint()"
            @realized="onSketchRealized"
          />
          <TagRollDetectedLane
            v-if="showPianoTote && !prefs.tagRollDetectedLaneCollapsed"
            :project="project"
            :segments="chordDetectSegments"
            :mode="chordDetectedMode"
            :left-gutter-px="leftGutterPx"
            :can-fill-from-parts="canFillFromParts"
            :edit-seg-id="
              laneChordSession?.variant === 'detected' ? laneChordSession.segId : null
            "
            @update:mode="setChordDetectedMode"
            @focus-range="(a, b) => relayCoachFocusRange(a, b, 'none')"
            @edit="(seg) => onLaneChordEdit('detected', seg)"
            @cycle-alt="onCycleDetectedAlt"
            @lock-all="onLockAllDetected"
            @complete-from-parts="onCompleteFromParts"
          />
          <TagRollCompleteFromPartsResults
            v-if="completeFromPartsResults && project"
            :items="completeFromPartsResults.items"
            :filled="completeFromPartsResults.filled"
            :locked="completeFromPartsResults.locked"
            :skipped="completeFromPartsResults.skipped"
            :time-signature="project.timeSignature"
            :ppq="project.ppq"
            @dismiss="completeFromPartsResults = null"
            @seek="onCompleteFromPartsSeek"
          />
          <TagRollExpressionLane
            v-if="showPianoTote && !prefs.tagRollExpressionLaneCollapsed"
            :project="project"
            :read-only="project.view.mode === 'view'"
            :left-gutter-px="leftGutterPx"
          />
          <ArrangingCoachLane
            v-if="showPianoTote && betaFeatures && !prefs.tagRollCoachLaneCollapsed"
            :project="project"
            :left-gutter-px="leftGutterPx"
            @select-tick="relayCoachFocusTick"
            @focus-range="relayCoachFocusRange"
            @open-panel="onCoachLaneOpenPanel"
          />
          <TagRollLyricsLane
            v-if="showPianoTote && !prefs.tagRollLyricsLaneCollapsed"
            :left-gutter-px="leftGutterPx"
            @note-focused="ensureSelectedNoteInView"
          />
          </div>
          <TagRollNoteEntryDock
            v-if="store.noteEntryActive && project.view.mode !== 'view'"
            :suspended="noteEntrySuspended"
            @action="runNoteEntryAction"
            @shortcuts="shortcutsOpen = true"
          />
          <TagRollMediaBar
            :playing="store.transportPlaying" :mixer-open="mixerOpen"
            @beginning="onReturnToZero" @prev-measure="onPrevMeasure" @next-measure="onNextMeasure"
            @return-origin="onReturnToOrigin" @play-pause="onPlayPause" @stop="onStop"
            @hear-stack="onHearStack" @mixer="onToggleMixer" @nudge-time="onNudgeCellW"
            @nudge-pitch="(d) => store.nudgeCellH(d)"
          />
        </div>
        <ArrangingCoachDock
          v-if="coachOpen && coachFeaturesEnabled"
          :inspect-range="chordCursor" :is-popout-window="isPopoutWindow"
          :detect-segments="chordDetectSegments"
          :post-transport-state="isPopoutWindow ? postTransportState : undefined"
          @close="onCoachClose" @preview-ghost="onGhost" @clear-ghost="ghostNotes = []"
          @update:preview="onHarmonyPreview" @release-inspect="releaseInspectRange"
          @focus-tick="relayCoachFocusTick" @focus-range="relayCoachFocusRange"
          @focus-part="onCoachFocusPart" @pop-out="onCoachPopOut"
        />
        <TagRollChordsPanel
          v-else-if="harmonizeOpen && project.view.mode !== 'view'"
          ref="harmonizeRef" :open="true" :allow-pop-out="!isPopoutWindow"
          :arranging-enabled="coachFeaturesEnabled"
          :detect-segments="chordDetectSegments"
          :inspect-range="chordCursor"
          @close="onHarmonizeClose" @pop-out="onHarmonizePopOut"
          @open-in-coach="onHarmonizeOpenInCoach"
          @preview-ghost="onGhost" @clear-ghost="ghostNotes = []"
          @update:preview="onHarmonyPreview" @declared="onChordsDeclared"
          @focus-range="(a, b) => relayCoachFocusRange(a, b, 'none')"
          @remove-sketch="onChordsRemoveSketch"
        />
        <aside
          v-else-if="keyChangeOpen && betaFeatures && project.view.mode !== 'view'"
          class="keychange-dock"
          aria-label="Key change"
        >
          <TagRollKeyChangePanel @close="onKeyChangeClose" @preview="onGhost" />
        </aside>
        <aside
          v-else-if="tweaksOpen && betaFeatures && project.view.mode !== 'view'"
          class="tweaks-dock"
          aria-label="Detected Tweaks"
        >
          <TagRollDetectedTweaksPanel @close="onTweaksClose" />
        </aside>
        <aside
          v-else-if="sheetFormatOpen && sheetViewActive"
          class="sheet-format-dock"
          aria-label="Sheet format"
        >
          <TagRollSheetFormatPanel
            ref="sheetFormatPanelRef"
            :project="project"
            :selected-measure-indices="sheetSelectedMeasures"
            :trouble-measure-indices="sheetTroubleMeasures"
            :detect-segments="chordDetectSegments"
            :get-mark-selection="() => sheetViewportRef?.getMarkSelection?.() ?? null"
            :clear-mark-selection="() => sheetViewportRef?.clearMarkSelection?.()"
            @close="onSheetFormatClose"
            @update:selected-measure-indices="(v) => (sheetSelectedMeasures = v)"
            @auto-fix="(idxs) => sheetViewportRef?.runAutoFixOverlaps?.(idxs)"
          />
        </aside>
      </div>
    </div>

    <TagRollPartsPanel v-if="project.view.mode !== 'view'" :open="partsOpen" @close="partsOpen = false" />
    <TagRollViewFiltersPanel :open="marksOpen" @close="marksOpen = false" />
    <TagRollMixerPanel :open="mixerOpen" @close="mixerOpen = false" />
    <TagRollShortcutsOverlay :open="shortcutsOpen" @close="shortcutsOpen = false" />
    <SelectionBar
      :count="tupletSelectionBarOpen ? 1 : 0"
      :count-text="tupletSelectionLabel"
      toolbar-label="Selected tuplet"
      @clear="onTupletSelectionClear"
    >
      <button
        type="button"
        class="btn"
        :title="
          selectedTupletMemberCount === 0
            ? tagRollTip('Add pitches in the tuplet editor', 'Enter')
            : tagRollTip('Edit pitches — roll shows a dim preview', 'Enter')
        "
        aria-label="Edit tuplet"
        @click="openTupletEditor()"
      >
        <span class="label-long">Edit</span>
        <span class="label-short">Edit</span>
      </button>
      <button
        type="button"
        class="btn btn-remove-icon"
        :title="tipByShortcutId('delete', 'Delete tuplet and its notes')"
        aria-label="Delete tuplet"
        @click="onTupletSelectionDelete"
      >
        ×
      </button>
    </SelectionBar>
    <SelectionBar
      :count="noteTieBarOpen ? 2 : 0"
      count-text="2 notes"
      toolbar-label="Selected notes"
      @clear="store.clearNoteSelection()"
    >
      <button
        type="button"
        class="btn"
        :disabled="!noteTieSelection.canTie"
        :title="
          noteTieSelection.canTie
            ? tagRollTip('Tie selected notes', 'Shift+T')
            : noteTieSelection.reason || 'Cannot tie'
        "
        aria-label="Tie notes"
        @click="store.tieSelectedNotes()"
      >
        <span class="label-long">Tie</span>
        <span class="label-short">Tie</span>
      </button>
      <button
        type="button"
        class="btn"
        :disabled="!noteTieSelection.canUntie"
        :title="
          noteTieSelection.canUntie
            ? tagRollTip('Untie selected notes', 'Shift+T')
            : 'Notes are not tied'
        "
        aria-label="Untie notes"
        @click="store.untieSelectedNotes()"
      >
        <span class="label-long">Untie</span>
        <span class="label-short">Untie</span>
      </button>
    </SelectionBar>
    <TagRollTupletEditor
      v-if="project"
      :open="tupletEditorOpen && !!store.selectedTupletId"
      :project="project"
      :tuplet-id="store.selectedTupletId"
      @close="onTupletEditorClose"
      @apply="onTupletEditorApply"
      @hear="(notes) => void onTupletEditorHear(notes)"
      @audition-note="(m) => void auditionMidi(m)"
      @preview-pitch="(m) => void previewPitch(m)"
    />
    <ConfirmDialog
      :open="!!pendingInspectDeleteMessage"
      title="Delete notes in selection?"
      :message="pendingInspectDeleteMessage ?? ''"
      confirm-label="Delete"
      @close="cancelInspectRangeDelete"
      @confirm="confirmInspectRangeDelete"
    />
    <ConfirmDialog
      :open="pendingClearSketchAfterRealize"
      title="Clear Sketch?"
      message="Stacks are on the roll. Clear the Sketch chord map? You can keep it for further edits if you Cancel."
      confirm-label="Clear Sketch"
      cancel-label="Keep Sketch"
      @close="cancelClearSketchAfterRealize"
      @confirm="confirmClearSketchAfterRealize"
    />
    <TagRollSheetPrintPreview
      v-if="sheetPrintOpen && project"
      :project="project"
      :detect-segments="chordDetectSegments"
      @close="onSheetPrintClose"
    />
  </section>
  <p v-else class="loading">Loading…</p>
</template>

<style scoped>
.tr-ed {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.55rem 0.7rem 0;
  overflow: hidden;
  background: var(--bg, var(--surface));
  min-height: 100dvh;
}
.top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
  flex: 0 0 auto;
}
.back {
  color: var(--accent);
  text-decoration: none;
  font-weight: 600;
  font-size: 0.9rem;
}
.title-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex: 1 1 12rem;
  min-width: 0;
  max-width: min(36rem, 70vw);
}
.title-row.editing {
  align-items: flex-start;
  max-width: min(28rem, 100%);
  flex: 1 1 18rem;
  z-index: 5;
}
.title-edit-block {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  flex: 1 1 auto;
  min-width: 0;
  width: 100%;
  padding: 0.35rem 0.4rem 0.45rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  box-shadow: 0 8px 22px color-mix(in srgb, #000 12%, transparent);
}
.title-edit-main {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
}
.title-text {
  margin: 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: inherit;
  font-weight: 700;
  font-size: 1.05rem;
  color: var(--text);
  line-height: 1.25;
}
.title-edit {
  flex: 0 0 auto;
  width: 2rem;
  height: 2rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 1rem;
  cursor: pointer;
  padding: 0;
}
.title-edit:hover {
  border-color: var(--border);
  background: var(--surface);
  color: var(--text);
}
.title-input {
  flex: 1 1 auto;
  min-width: 0;
  width: 100%;
  min-height: 40px;
  padding: 0.35rem 0.55rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg, var(--surface));
  color: var(--text);
  font: inherit;
  font-weight: 650;
  font-size: 1.05rem;
}
.title-details-toggle {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  padding: 0.15rem 0.2rem;
  border: none;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
}
.title-details-toggle:hover {
  color: var(--text);
}
.title-details-chevron {
  font-size: 0.72rem;
  line-height: 1;
}
.title-details {
  display: grid;
  gap: 0.4rem;
  padding-top: 0.15rem;
  border-top: 1px solid var(--border);
}
.title-detail-field {
  display: grid;
  gap: 0.15rem;
  font-size: 0.72rem;
  color: var(--muted);
}
.title-detail-field input {
  font: inherit;
  font-size: 0.88rem;
  color: var(--text);
  min-height: 2rem;
  padding: 0.3rem 0.45rem;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--bg, var(--surface));
}
.title-confirm {
  position: relative;
  flex: 0 0 auto;
  width: 2.25rem;
  height: 2.25rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid color-mix(in srgb, #2a8c5a 45%, var(--border));
  border-radius: 8px;
  background: color-mix(in srgb, #2a8c5a 14%, var(--surface));
  cursor: pointer;
}
.title-confirm-box {
  position: absolute;
  inset: 0;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}
.title-confirm-mark {
  font-weight: 800;
  font-size: 1rem;
  color: #1f6b45;
  pointer-events: none;
}
.title-confirm:hover {
  background: color-mix(in srgb, #2a8c5a 22%, var(--surface));
}
.shortcuts-btn {
  margin-left: auto;
  min-height: 36px;
  padding: 0.3rem 0.7rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 650;
  cursor: pointer;
  white-space: nowrap;
}
.shortcuts-btn:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
}
.stage {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  border: 1px solid var(--border);
  border-radius: 12px;
  overflow: hidden;
  background: var(--surface);
}
.stage-main {
  display: flex;
  flex-direction: row;
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
}
.stage-left {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
}
.stage-stack {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.stage-body {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
}
.tote-col {
  display: flex;
  flex-direction: column;
  flex: 0 0 auto;
  min-height: 0;
}
.ruler-gutter {
  flex: 0 0 auto;
  background: color-mix(in srgb, var(--surface) 92%, transparent);
  border-right: 1px solid #b8b0a4;
  border-bottom: 1px solid var(--border);
}
.roll-col {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 18rem;
  min-height: 0;
}
.stage.dock-popout :deep(.coach-shell),
.stage.dock-popout :deep(.tr-hz),
.stage.dock-popout :deep(.chord-edit-dock),
.stage.dock-popout :deep(.keychange-dock) {
  width: 100% !important;
  max-width: none;
  min-width: 0;
  border-left: 0;
}
.stage.dock-popout :deep(.coach-dock) {
  flex: 1 1 auto;
  width: auto !important;
  max-width: none; min-width: 0;
  border-left: 0;
}
.stage.dock-popout :deep(.learn-drawer) {
  position: relative; right: auto; top: auto; bottom: auto;
  width: min(24rem, 46%); max-width: none; box-shadow: none;
}
.keychange-dock,
.tweaks-dock,
.sheet-format-dock {
  flex: 0 0 auto;
  width: min(26rem, 100%);
  max-width: 100%;
  min-width: 0;
  overflow: auto;
  padding: 0.35rem;
  border-left: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface) 94%, var(--bg, var(--surface)));
}
.keychange-dock {
  display: flex; flex-direction: column; align-self: stretch; min-height: 0; overflow: hidden;
}
.stage-main > :deep(.coach-shell),
.stage-main > :deep(.tr-hz),
.stage-main > :deep(.chord-edit-dock) {
  align-self: stretch;
  height: auto;
  max-height: none;
}
.stage-left > :deep(.media-bar) {
  flex: 0 0 auto;
  border-top: 1px solid var(--border);
  border-radius: 0;
}
.linkish-inline {
  border: 0;
  background: transparent;
  color: var(--accent);
  font: inherit;
  font-weight: 650;
  cursor: pointer;
  text-decoration: underline;
  padding: 0;
}
.roll-col :deep(.viewport) { flex: 1 1 auto; }
/* Keep Melody roles HUD above Coach transport when both sit on the roll. */
.roll-col:has(.roll-nav) :deep(.hud) {
  bottom: 3.1rem;
}
.roll-hud {
  position: absolute; right: 0.55rem; top: 0.45rem; z-index: 5; pointer-events: none;
  padding: 0.2rem 0.45rem; border-radius: 6px;
  background: color-mix(in srgb, var(--surface) 82%, transparent);
  border: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
  color: var(--text); font-size: 0.78rem; font-weight: 700; font-variant-numeric: tabular-nums;
  box-shadow: 0 1px 4px color-mix(in srgb, #000 10%, transparent);
}
.err { margin: 0; color: var(--danger, #b42318); }
.hint, .loading { margin: 0; color: var(--muted); font-size: 0.9rem; }
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
