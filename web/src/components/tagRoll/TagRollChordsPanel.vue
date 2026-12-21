<script setup lang="ts">
/** Melody-anchored chord entry dock: pick/hold to preview, Apply commits. */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { midiToNote } from '../../audio/pianoSamples'
import { createPitchTonePlayer, type PitchTonePlayer } from '../../audio/pitchTone'
import { resolvePitchPipeVoiceById } from '../../audio/pitchPipeVoice'
import {
  planTagRollPassingStacks,
  proposalToCandidate,
  type TagRollPassingApply,
} from '../../application/arranging/CoachResolvePassing'
import { DEFAULT_CONTEST_PROFILE } from '../../domain/arranging/contestProfile'
import { createChordAudition } from '../../lib/tagRoll/chordAudition'
import { formatWalkDockStatus, useChordsWalk } from '../../composables/useChordsWalk'
import { useTagRollAudio } from '../../composables/useTagRollAudio'
import InfoTips from '../InfoTips.vue'
import HarmonyHowToSections from './HarmonyHowToSections.vue'
import {
  BARBERSHOP_CHORDS,
  leadRoleInChord,
  orderVoicingsClosedHighRing,
  placeVoicingConcert,
  pcName,
  VOICINGS_BY_CHORD,
  voicingFitsLead,
  type BarbershopChordNature,
  type VoicingPitches,
  type VoicingRegister,
} from '../../lib/tagRoll/harmonizer/chords'
import {
  buildHarmonizeChordOptions,
  optionKey,
  rankHintsFromCandidates,
  type ChordRankHint,
  type HarmonizeChordOption,
} from '../../lib/tagRoll/harmonizer/chordPickOptions'
import { chordsHowTo } from '../../lib/tagRoll/harmonyHowTo'
import { melodyPartAtTick } from '../../lib/tagRoll/melodyPass'
import { resolveChordsMelodyNote } from '../../lib/tagRoll/chordsMelodyNote'
import { useChordPickLabelMode } from '../../composables/useChordPickLabelMode'
import {
  loadChordsApplyMode,
  saveChordsApplyMode,
  loadChordsWorkspace,
  saveChordsWorkspace,
  loadChordsMelodyFilter,
  saveChordsMelodyFilter,
  type ChordsApplyMode,
  type ChordsWorkspace,
} from '../../lib/tagRoll/chordsPrefs'
import {
  ensureChordsCoachSession,
  melodyEventFromTagNote,
} from '../../composables/useChordsCoachSession'
import {
  chordsSuggestAnchorTick,
  resolveChordsSuggestMoment,
  suggestApplyWindow,
  suggestTargetFromMoment,
} from '../../lib/arranging/chordsSuggestTarget'
import type { HarmonicMoment } from '../../domain/arranging/harmonicMoments'
import { TAG_ROLL_PPQ } from '../../lib/tagRoll/types'
import type { HarmonyPreviewDraft } from '../../lib/tagRoll/harmonyPreviewDraft'
import { previewDraftDirty } from '../../lib/tagRoll/harmonyPreviewDraft'
import {
  authoritativeSketch,
  isBlankSketchQuality,
  natureToSketchQuality,
  resolveSketchApplyTarget,
  sketchQualityToChordId,
  type SketchApplyTarget,
} from '../../lib/tagRoll/harmonySketch'
import { chordsWalkMarks, chordsWalkMarkTick } from '../../lib/tagRoll/chordsWalkMarks'
import { measureTicks } from '../../lib/tagRoll/tempoMap'
import { resolveSketchHearMidis } from '../../lib/tagRoll/hearSketchSpan'
import { recoverChordsSelection } from '../../lib/tagRoll/recoverChordsSelection'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import {
  coachOpenSeedFromSelection,
  matchSuggestCandidate,
} from '../../lib/tagRoll/chordsSuggest'
import type { HarmonySketchQuality, TagRollNote } from '../../lib/tagRoll/types'
import type { HarmonizeCandidate } from '../../domain/arranging/harmonize'
import type { ChordAnalysisSegment } from '../../domain/arranging/chordAnalysisBar'
import { clearCoachHighlight, setCoachHighlight } from '../../lib/arranging/coachHighlight'
import type { CoachOpenChooseSeed } from '../../lib/arranging/coachUiIntent'
import { useArrangementStore } from '../../stores/arrangement'
import { midiFitsPartBands } from '../../domain/arranging/voicingProfile'
import { usePreferencesStore } from '../../stores/preferences'
import { useTagRollStore } from '../../stores/tagRoll'
import UiSwitch from '../UiSwitch.vue'
import TagRollChordsVoicingRow from './TagRollChordsVoicingRow.vue'
import { useChordsVoicingList } from '../../composables/useChordsVoicingList'
import TagRollChordPickList from './TagRollChordPickList.vue'
import TagRollChordsPassingList from './TagRollChordsPassingList.vue'
import TagRollChordsWalkStrip from './TagRollChordsWalkStrip.vue'

export type TagRollGhostNote = {
  role: 'tenor' | 'bari' | 'bass'
  midi: number
  startTick: number
  durationTicks: number
  color: string
}

const props = defineProps<{
  open: boolean
  /** Hide ↗ when this panel is already the pop-out window. */
  allowPopOut?: boolean
  /** When false, hide Open in Coach (arranging feature flag). */
  arrangingEnabled?: boolean
  /** Detected holes — soft home-root fallback for Suggest. */
  detectSegments?: readonly ChordAnalysisSegment[]
  /** Timeline inspect / chord cursor — Suggest anchors at its start when set. */
  inspectRange?: { startTick: number; endTick: number } | null
}>()

const emit = defineEmits<{
  close: []
  popOut: []
  previewGhost: [ghosts: TagRollGhostNote[]]
  clearGhost: []
  /** Fired after a successful declare (Sketch or Stack) so editor can sync Coach. */
  declared: []
  /** Live sketch preview for Sketch lane + transport audition. */
  'update:preview': [draft: HarmonyPreviewDraft | null]
  /** Switch to Coach Choose for the same melody tick / chord. */
  openInCoach: [seed: CoachOpenChooseSeed]
  /** Drop the L/R inspect range (walk cursor must not own Apply as a forced Sketch range). */
  releaseInspect: []
  /** Delete / absorb the selected Sketch span (lane parity). */
  removeSketch: []
  /** Promote every Detected chord in scope into Sketch (Lock All). */
  adoptDetected: []
}>()

const showPopOut = computed(() => props.allowPopOut !== false)
const coachUiEnabled = computed(() => props.arrangingEnabled !== false)
const howToSections = computed(() => chordsHowTo(coachUiEnabled.value))
const showOpenInCoach = computed(
  () => props.arrangingEnabled !== false && props.allowPopOut !== false,
)

const store = useTagRollStore()
const prefs = usePreferencesStore()
const arrStore = useArrangementStore()
const rootOffset = ref(0)
const chordId = ref<string | null>(null)
const voicing = ref<string | null>(null)
const register = ref<VoicingRegister>('closed')
const spread = computed({
  get: () => register.value === 'spread',
  set: (on: boolean) => {
    register.value = on ? 'spread' : 'closed'
  },
})
const applyMode = ref<ChordsApplyMode>(loadChordsApplyMode('stack'))
const workspace = ref<ChordsWorkspace>(
  props.arrangingEnabled === false ? 'pick' : loadChordsWorkspace('suggest'),
)
const melodyFilter = ref(loadChordsMelodyFilter(true))
const { chordLabelMode, setChordLabelMode } = useChordPickLabelMode()
const suggestBusy = ref(false)
/** Active Suggest harmonic moment (sounding lead under the timeline anchor). */
const suggestMoment = ref<HarmonicMoment | null>(null)
/** Measure / inspect start used for ranking + Apply (not Lead note onset). */
const suggestAnchorTick = ref(0)
const sketchMatchLabel = ref<string | null>(null)
/** The shown chord came from Detected (not Sketch) — Apply adds it to Sketch. */
const seededFromDetected = ref(false)
/** When neither Sketch nor a valid TTBB stack is under the cursor. */
const noValidChordMessage = ref<string | null>(null)
/** Baseline sketch under the current melody note (Reset target). */
const baseline = ref<{ rootPc: number; quality: HarmonySketchQuality } | null>(null)
const holding = ref(false)
/** Suppress preview emit while syncing UI from an existing sketch span. */
const syncingFromSketch = ref(false)
/** When set, Stack Apply writes TTBB only (no Sketch mutate) for a passing NCT. */
const passingFocusNoteId = ref<string | null>(null)
/** Melody ids already stack-resolved this session (Sketch membership still fails). */
const passingResolvedIds = ref<Set<string>>(new Set())

const shared = useTagRollAudio()
let localPlayer: PitchTonePlayer | null = null
/** Bumped on each hold-start and hold-stop so async noteOn can detect release. */
let holdSession = 0
/** Bumped to cancel an in-flight Play alternates sequence. */
let alternateSession = 0
const playingAlternates = ref(false)

const project = computed(() => store.current)

const melodyPartId = computed(() => {
  const p = project.value
  if (!p) return null
  return (
    p.view.melodyPartId ??
    p.parts.find((x) => x.name === 'Lead')?.id ??
    p.parts[0]?.id ??
    null
  )
})

const melodyNotesSorted = computed((): TagRollNote[] => {
  const p = project.value
  if (!p) return []
  return p.notes
    .filter((n) => n.partId === melodyPartAtTick(p, n.startTick))
    .slice()
    .sort((a, b) => a.startTick - b.startTick || a.midi - b.midi)
})

const melodyNote = computed((): TagRollNote | null => {
  const p = project.value
  if (!p) return null
  return resolveChordsMelodyNote({
    project: p,
    melodyNotes: melodyNotesSorted.value,
    selectedNote: store.selectedNote,
    selectedSketch: store.selectedSketchSpans[0] ?? null,
    inspectRange: props.inspectRange,
  })
})

const melodyPart = computed(() => {
  const p = project.value
  const note = melodyNote.value
  if (note && p) return p.parts.find((part) => part.id === note.partId) ?? null
  return p?.parts.find((part) => part.id === melodyPartId.value) ?? null
})

const rootPc = computed(() => {
  const tonality = project.value?.tonality ?? 0
  return (((tonality + rootOffset.value) % 12) + 12) % 12
})

const preferFlats = computed(() => project.value?.preferFlats ?? false)

const selectedChord = computed(
  (): BarbershopChordNature | null =>
    BARBERSHOP_CHORDS.find((c) => c.id === chordId.value) ?? null,
)

/** Next locked Sketch root after the current apply window / melody — V7/V labels. */
const resolvesToRoot = computed((): number | null => {
  const p = project.value
  if (!p) return null
  const target = resolveApplyTarget()
  const afterTick =
    target?.endTick ??
    (melodyNote.value ? melodyNote.value.startTick + melodyNote.value.durationTicks : null)
  if (afterTick == null) return null
  const next = authoritativeSketch(p.harmonySketch ?? []).find(
    (s) => s.startTick >= afterTick,
  )
  return next?.rootPc ?? null
})

const chordPickLists = computed(() =>
  buildHarmonizeChordOptions({
    tonality: project.value?.tonality ?? 0,
    mode: project.value?.tonalityMode ?? 'major',
    preferFlats: preferFlats.value,
    leadMidi: melodyNote.value?.midi ?? null,
    // Melody chords on → only chords containing the lead (empty until a melody note
    // is known — never fall open to the full catalog). Off → SAI-11 full browse.
    chordOnly: !melodyFilter.value,
    resolvesToRoot: resolvesToRoot.value,
  }),
)

function setMelodyFilter(on: boolean): void {
  melodyFilter.value = on
  saveChordsMelodyFilter(on)
}

const primaryChordOptions = computed(() => chordPickLists.value.primary)
const moreChordOptions = computed(() => chordPickLists.value.more)

const suggestCandidates = computed(() => {
  const list = arrStore.candidates
  if (!prefs.tagRollVoicingRangeFilter) return list
  const profile = prefs.tagRollPathOptimizePrefs.voicingProfile
  if (!profile) return list
  return list.filter((c) => c.midi && midiFitsPartBands(c.midi, profile))
})

const coachRankHints = computed((): ChordRankHint[] => {
  const seen = new Set<string>()
  const unique: { rootPc: number; natureId: string; label?: string }[] = []
  for (const c of suggestCandidates.value) {
    const k = `${c.rootPc}:${c.natureId}`
    if (seen.has(k)) continue
    seen.add(k)
    unique.push({ rootPc: c.rootPc, natureId: c.natureId, label: c.label })
  }
  return rankHintsFromCandidates(unique)
})

/** Coach ranks when Suggest is open; Pick is a plain catalog (no implied highlights). */
const chordRankHints = computed((): ChordRankHint[] | null => {
  if (workspace.value !== 'suggest') return null
  const hints = coachRankHints.value
  return hints.length ? hints : null
})

const selectedOptionKey = computed(() =>
  chordId.value != null ? optionKey({ rootOffset: rootOffset.value, chordId: chordId.value }) : null,
)

const walkMarks = computed(() => {
  const p = project.value, mel = melodyNote.value
  if (!p || !mel) return []
  const spans = store.selectedSketchSpans
  return chordsWalkMarks({
    notes: p.notes, parts: p.parts, sketch: p.harmonySketch ?? [], detectSegments: props.detectSegments ?? [],
    tick: chordsWalkMarkTick({ playheadTick: p.view.playheadTick, melodyStartTick: mel.startTick, melodyDurationTicks: mel.durationTicks, inspectRange: props.inspectRange, sketchSpan: spans.length === 1 ? spans[0]! : null }),
    leadMidi: mel.midi, preferFlats: preferFlats.value, clefFamily: p.clefFamily ?? 'ttbb',
    melodyStaff: melodyPart.value?.midiGroup ?? 'upper',
    selected: chordId.value != null ? { rootPc: rootPc.value, natureId: chordId.value } : null,
  })
})

const leadRole = computed(() => {
  const chord = selectedChord.value
  const mel = melodyNote.value
  if (!chord || !mel) return null
  return leadRoleInChord(chord, rootPc.value, mel.midi)
})

const useRangeFilter = computed({
  get: () => prefs.tagRollVoicingRangeFilter,
  set: (on: boolean) => prefs.setTagRollVoicingRangeFilter(on),
})

const { availableVoicings, registerOptions, nextRegister, voicingChips, alternatesQueue, placeFor } =
  useChordsVoicingList({
    selectedChord,
    rootPc,
    melodyNote,
    leadRole,
    clefFamily: () => project.value?.clefFamily ?? 'ttbb',
    melodyStaff: () => melodyPart.value?.midiGroup ?? 'upper',
    register,
    voicing,
    rangeProfile: () =>
      useRangeFilter.value ? (prefs.tagRollPathOptimizePrefs.voicingProfile ?? null) : null,
  })

function ghostsFromPlaced(pitches: VoicingPitches, mel: TagRollNote): TagRollGhostNote[] {
  const parts = project.value?.parts ?? []
  const colorFor = (name: string, fallback: string) =>
    parts.find((p) => p.name === name)?.color ?? fallback
  const base = { startTick: mel.startTick, durationTicks: mel.durationTicks }
  return [
    { role: 'tenor', midi: pitches.tenor, ...base, color: colorFor('Tenor', '#c45c26') },
    { role: 'bari', midi: pitches.bari, ...base, color: colorFor('Bari', '#2f7d4a') },
    { role: 'bass', midi: pitches.bass, ...base, color: colorFor('Bass', '#5b3d8f') },
  ]
}

function ensurePlayer(): PitchTonePlayer {
  if (shared) return shared.ensurePlayer()
  if (!localPlayer) {
    const engine = project.value?.soundEngine ?? 'synth'
    localPlayer = createPitchTonePlayer(engine, {
      polyphony: true,
      soundfontId: project.value?.soundfontId,
      soundfontPatch: project.value?.soundfontPatch,
    })
  }
  if ((project.value?.soundEngine ?? 'synth') === 'synth') {
    localPlayer.setVoice(resolvePitchPipeVoiceById(project.value?.pitchPipeSoundId))
  }
  if ((project.value?.soundEngine ?? 'synth') === 'soundfont' && project.value?.soundfontPatch) {
    localPlayer.setSoundfontPatch?.(project.value.soundfontPatch)
  }
  return localPlayer
}

/** Silence whatever the panel (or any other audition) is holding on the shared player. */
function silenceAudition(): void {
  if (shared?.isTransportPlaying?.()) return
  if (shared) shared.allNotesOff(true)
  else localPlayer?.allNotesOff(true)
}

/** The one audition path for this panel — see `lib/tagRoll/chordAudition`. */
const audition = createChordAudition({
  getPlayer: ensurePlayer,
  midiToNote,
  silence: silenceAudition,
  isTransportPlaying: () => !!shared?.isTransportPlaying?.(),
  onHolding: (on) => {
    holding.value = on
  },
})
const stopStab = audition.stop
const playMidis = audition.play

function pulseSuggestHighlight(tick: number): void {
  setCoachHighlight({
    tick,
    kind: 'moment',
    projectId: project.value?.id,
  })
}

function soundPitches(pitches: VoicingPitches, hold = false): Promise<void> {
  return playMidis([pitches.bass, pitches.bari, pitches.lead, pitches.tenor], hold)
}

function soundCandidate(c: HarmonizeCandidate): Promise<void> {
  return playMidis([c.midi.bass, c.midi.bari, c.midi.lead, c.midi.tenor])
}

function clearPreview(): void {
  emit('update:preview', null)
  emit('clearGhost')
}

function publishPreview(): void {
  if (syncingFromSketch.value) return
  const chord = selectedChord.value
  const target = resolveApplyTarget()
  if (!chord || !target) {
    clearPreview()
    return
  }
  const mel = melodyNote.value
  const quality = natureToSketchQuality(chord.id)
  // Prefer real Sketch span id so the lane can chrome the cell (incl. blank → filled).
  emit('update:preview', {
    id: target.spanId ?? `harm:${mel?.id ?? 'span'}:${target.startTick}`,
    startTick: target.startTick,
    endTick: target.endTick,
    rootPc: rootPc.value,
    quality,
    baseline: baseline.value,
    source: 'harmonize',
  })

  if (applyMode.value === 'stack' && voicing.value && mel) {
    const pitches = placeVoicingConcert({
      chord,
      rootPc: rootPc.value,
      leadMidi: mel.midi,
      voicing: voicing.value,
      register: register.value,
      clefFamily: project.value?.clefFamily ?? 'ttbb',
      melodyStaff: melodyPart.value?.midiGroup ?? 'upper',
    })
    if (pitches) {
      emit(
        'previewGhost',
        ghostsFromPlaced(pitches, {
          ...mel,
          startTick: target.startTick,
          durationTicks: target.durationTicks,
        }),
      )
      if (workspace.value === 'suggest') pulseSuggestHighlight(target.startTick)
    } else emit('clearGhost')
  } else {
    emit('clearGhost')
    if (workspace.value === 'suggest') pulseSuggestHighlight(target.startTick)
  }
}

function resolveApplyTarget(): SketchApplyTarget | null {
  const p = project.value
  if (!p) return null
  const moment =
    workspace.value === 'suggest' && suggestMoment.value != null
      ? suggestApplyWindow(suggestMoment.value, suggestAnchorTick.value)
      : null
  return resolveSketchApplyTarget({
    playheadTick: p.view.playheadTick,
    measureTicks: measureTicks(p.timeSignature, p.ppq || TAG_ROLL_PPQ),
    selectedSpans: store.selectedSketchSpans.map((s) => ({
      id: s.id,
      startTick: s.startTick,
      endTick: s.endTick,
    })),
    inspectRange: props.inspectRange,
    momentWindow: moment,
    melodyNote: melodyNote.value,
  })
}

/** Sketch selection or L/R inspect → Sketch write; otherwise Stack (melody/moment). */
const preferSketchApplyMode = computed(() => {
  if (store.selectedSketchSpanIds.length > 0) return true
  const r = props.inspectRange
  return !!(r && r.endTick > r.startTick)
})

const draftDirty = computed(() => {
  if (!chordId.value || !selectedChord.value) return false
  const quality = natureToSketchQuality(selectedChord.value.id)
  const draft: HarmonyPreviewDraft = {
    id: 'x',
    startTick: 0,
    endTick: 1,
    rootPc: rootPc.value,
    quality,
    baseline: baseline.value,
    source: 'harmonize',
  }
  return previewDraftDirty(draft)
})

const canApply = computed(() => {
  if (!selectedChord.value || !resolveApplyTarget()) return false
  if (applyMode.value === 'sketch') return true
  // Stack needs a melody note + inversion; without melody, Apply writes Sketch only.
  if (!melodyNote.value) return true
  return !!voicing.value
})

const canPlayAlternates = computed(
  () => !!melodyNote.value && !!selectedChord.value && availableVoicings.value.length > 0,
)

function matchingSuggestCandidate(opts?: { exact?: boolean }): HarmonizeCandidate | null {
  const id = chordId.value
  if (id == null) return null
  if (applyMode.value === 'sketch') {
    return matchSuggestCandidate(suggestCandidates.value, {
      rootPc: rootPc.value,
      natureId: id,
    })
  }
  return matchSuggestCandidate(
    suggestCandidates.value,
    {
      rootPc: rootPc.value,
      natureId: id,
      voicing: voicing.value,
      spread: spread.value,
    },
    opts?.exact ? { exact: true } : undefined,
  )
}

const canOpenInCoach = computed(
  () => showOpenInCoach.value && !!melodyNote.value && !!chordId.value,
)

/** Lead under Sketch that is not a chord tone — proposed stack fixes (Sketch stays). */
const passingOps = computed((): TagRollPassingApply[] => {
  if (!props.open) return []
  const p = project.value
  if (!p) return []
  const sketch = authoritativeSketch(p.harmonySketch ?? [])
  if (!sketch.length || !melodyNotesSorted.value.length) return []
  const resolved = passingResolvedIds.value
  return planTagRollPassingStacks({
    sketch,
    melody: melodyNotesSorted.value.map((n) => ({
      id: n.id,
      midi: n.midi,
      startTick: n.startTick,
      durationTicks: n.durationTicks,
      role: n.role === 'pmn' || n.role === 'smn' || n.role === 'unknown' ? n.role : null,
    })),
    tonality: p.tonality ?? 0,
    mode: p.tonalityMode ?? 'major',
    profile: arrStore.current?.contestProfile ?? DEFAULT_CONTEST_PROFILE,
  }).filter((op) => !resolved.has(op.melodyNoteId))
})

watch(
  () => {
    const p = project.value
    if (!p) return ''
    return authoritativeSketch(p.harmonySketch ?? [])
      .map((s) => `${s.id}:${s.startTick}:${s.endTick}:${s.rootPc}:${s.quality}`)
      .join('|')
  },
  () => {
    passingResolvedIds.value = new Set()
    passingFocusNoteId.value = null
  },
)

function applyCandidateToLocalUi(c: HarmonizeCandidate): void {
  const tonality = project.value?.tonality ?? 0
  rootOffset.value = (((c.rootPc - tonality) % 12) + 12) % 12
  chordId.value = c.natureId
  voicing.value = applyMode.value === 'sketch' ? null : c.voicing
  spread.value = c.spread
  sketchMatchLabel.value = null
  seededFromDetected.value = false
  publishPreview()
}

function selectPassingOp(op: TagRollPassingApply): void {
  setApplyMode('stack')
  passingFocusNoteId.value = op.melodyNoteId
  store.selectNote(op.melodyNoteId)
  store.setPlayheadTick(op.mismatch.startTick)
  applyCandidateToLocalUi(proposalToCandidate(op.mismatch.proposal))
  briefHearSelection()
}

function applyPassingStacks(ops: readonly TagRollPassingApply[]): void {
  if (!ops.length) return
  stopHoldHear()
  const applied = store.applyPassingSketchAndStacks(
    ops.map((op) => ({
      melodyNoteId: op.melodyNoteId,
      pitches: op.pitches,
      rootPc: op.rootPc,
      natureId: op.natureId,
      startTick: op.mismatch.startTick,
      endTick: op.mismatch.endTick,
    })),
  )
  if (!applied) return
  // Sketch carve makes Lead fit the new span; session resolved set is a backup.
  const next = new Set(passingResolvedIds.value)
  for (const op of ops) next.add(op.melodyNoteId)
  passingResolvedIds.value = next
  passingFocusNoteId.value = null
  clearPreview()
  emit('declared')
}

function applyAllPassingStacks(): void {
  applyPassingStacks(passingOps.value)
}

/** Carve Sketch + realize stack for the focused NCT row (or current UI pitches). */
function commitPassingStackOnly(): boolean {
  const id = passingFocusNoteId.value
  const op = id ? passingOps.value.find((o) => o.melodyNoteId === id) : null
  if (op) {
    applyPassingStacks([op])
    return true
  }
  const mel = melodyNote.value
  const chord = selectedChord.value
  const v = voicing.value
  if (!mel || !chord || !v) {
    passingFocusNoteId.value = null
    return false
  }
  const pitches = placeVoicingConcert({
    chord,
    rootPc: rootPc.value,
    leadMidi: mel.midi,
    voicing: v,
    register: register.value,
    clefFamily: project.value?.clefFamily ?? 'ttbb',
    melodyStaff: melodyPart.value?.midiGroup ?? 'upper',
  })
  if (!pitches) {
    passingFocusNoteId.value = null
    return false
  }
  store.applyPassingSketchAndStacks([
    {
      melodyNoteId: mel.id,
      pitches,
      rootPc: rootPc.value,
      natureId: chord.id,
      startTick: mel.startTick,
      endTick: mel.startTick + Math.max(1, mel.durationTicks),
    },
  ])
  const next = new Set(passingResolvedIds.value)
  next.add(mel.id)
  passingResolvedIds.value = next
  passingFocusNoteId.value = null
  clearPreview()
  emit('declared')
  return true
}

function onClose(): void {
  stopHoldHear()
  clearCoachHighlight()
  clearPreview()
  passingFocusNoteId.value = null
  emit('close')
}

function openInCoach(): void {
  const mel = melodyNote.value
  if (!mel || !canOpenInCoach.value) return
  stopStab()
  clearPreview()
  store.selectNote(mel.id)
  const tick = currentEditTick()
  // Keep playhead on the measure/column being edited (not Lead onset).
  store.setPlayheadTick(tick)
  const match = matchingSuggestCandidate()
  emit(
    'openInCoach',
    coachOpenSeedFromSelection({
      tick,
      match,
      rootPc: rootPc.value,
      natureId: chordId.value,
      voicing: voicing.value,
    }),
  )
}

function currentEditTick(): number {
  const p = project.value
  if (!p) return 0
  const inspect = props.inspectRange
  if (inspect && inspect.endTick > inspect.startTick) {
    return Math.max(0, Math.round(inspect.startTick))
  }
  // Note click / ←→ define the edit chord. Playhead alone must not move it.
  const sel = store.selectedNote
  if (sel) return sel.startTick
  if (suggestMoment.value) return suggestAnchorTick.value
  return chordsSuggestAnchorTick({
    playheadTick: p.view.playheadTick,
    timeSignature: p.timeSignature,
    ppq: p.ppq || TAG_ROLL_PPQ,
    inspectRange: null,
  })
}

function setApplyMode(mode: ChordsApplyMode, opts?: { persist?: boolean }): void {
  if (applyMode.value === mode) {
    if (mode === 'sketch') voicing.value = null
    publishPreview()
    return
  }
  applyMode.value = mode
  // Auto-switches (range / Sketch selection) must not overwrite the user's own choice.
  if (opts?.persist !== false) saveChordsApplyMode(mode)
  if (mode === 'sketch') voicing.value = null
  publishPreview()
}

watch(
  preferSketchApplyMode,
  (wantSketch) => {
    setApplyMode(wantSketch ? 'sketch' : loadChordsApplyMode('stack'), { persist: false })
  },
  { immediate: true },
)

// Beta flag turned off while open: leave Coach ranking behind.
watch(coachUiEnabled, (on) => {
  if (on || workspace.value !== 'suggest') return
  workspace.value = 'pick'
  clearCoachHighlight()
  publishPreview()
})

async function setWorkspace(mode: ChordsWorkspace): Promise<void> {
  if (mode === 'suggest' && !coachUiEnabled.value) return
  workspace.value = mode
  saveChordsWorkspace(mode)
  if (mode !== 'suggest') clearCoachHighlight()
  if (mode === 'suggest') await refreshSuggest()
  else publishPreview()
}

async function refreshSuggest(): Promise<void> {
  const mel = melodyNote.value
  const tag = project.value
  if (!mel || !tag) {
    suggestMoment.value = null
    suggestAnchorTick.value = 0
    arrStore.setCandidateTarget(null)
    return
  }
  suggestBusy.value = true
  try {
    const ok = await ensureChordsCoachSession()
    if (!ok) return
    const sketch = tag.harmonySketch ?? []
    arrStore.setSoftSuggestContext({
      sketchSpans: sketch.map((s) => ({
        startTick: s.startTick,
        endTick: s.endTick,
        rootPc: s.rootPc,
        locked: s.locked,
        natureId: s.quality || undefined,
      })),
      detectedSpans: (props.detectSegments ?? [])
        .filter((s): s is ChordAnalysisSegment & { rootPc: number } => s.rootPc != null)
        .map((s) => ({
          startTick: s.startTick,
          endTick: s.endTick,
          rootPc: s.rootPc,
          natureId: s.quality || undefined,
        })),
    })
    const tick = currentEditTick()
    suggestAnchorTick.value = tick
    const melody = arrStore.current?.melody ?? []
    const moment =
      resolveChordsSuggestMoment({ tag, melody, tick }) ??
      resolveChordsSuggestMoment({
        tag,
        melody: melody.length ? melody : [melodyEventFromTagNote(mel)],
        tick,
      })
    suggestMoment.value = moment
    const target = moment
      ? suggestTargetFromMoment(moment, tick)
      : {
          ...melodyEventFromTagNote(mel),
          startTick: tick,
          durationTicks: Math.max(1, mel.startTick + mel.durationTicks - tick),
        }
    arrStore.setCandidateTarget(target)
    const top = arrStore.candidates[0]
    if (top) applyCandidateToLocalUi(top)
  } finally {
    suggestBusy.value = false
  }
}

function applySelectedSuggest(): void {
  // Chord Walk Apply (F) — same write path as the Apply button.
  commitHarmony()
}

/** Best closed/high-ring catalog shell for the current chord + melody (Sketch or Stack). */
function bestClosedVoicing(): string | null {
  return availableVoicings.value[0] ?? voicing.value
}

/** Best closed shell for a chord + melody (Stack default / Hear fallback). */
function defaultVoicingFor(
  chord: BarbershopChordNature,
  root: number,
  leadMidi: number,
): string | null {
  const role = leadRoleInChord(chord, root, leadMidi)
  const list = (VOICINGS_BY_CHORD[chord.id] ?? []).filter((v) =>
    role != null ? voicingFitsLead(v, role) : true,
  )
  if (!list.length) return null
  return (
    orderVoicingsClosedHighRing({
      chord,
      rootPc: root,
      leadMidi,
      voicings: list,
      spread: false,
      clefFamily: project.value?.clefFamily ?? 'ttbb',
      melodyStaff: melodyPart.value?.midiGroup ?? 'upper',
    })[0] ?? null
  )
}

function briefHearSelection(): void {
  const mel = melodyNote.value
  const chord = selectedChord.value
  // Need a chord; melody is preferred for TTBB placement but Sketch stab can use it too.
  if (!chord) return
  if (applyMode.value === 'stack' && workspace.value === 'suggest') {
    const match = matchingSuggestCandidate({ exact: true })
    if (match) {
      void soundCandidate(match)
      return
    }
  }
  if (mel) {
    // Stack with no inversion picked yet still hears — use the best closed shell.
    const v =
      applyMode.value === 'stack'
        ? (voicing.value ?? bestClosedVoicing() ?? defaultVoicingFor(chord, rootPc.value, mel.midi))
        : (bestClosedVoicing() ?? defaultVoicingFor(chord, rootPc.value, mel.midi))
    if (v) {
      const pitches = placeVoicingConcert({
        chord,
        rootPc: rootPc.value,
        leadMidi: mel.midi,
        voicing: v,
        register: applyMode.value === 'stack' ? register.value : 'closed',
        clefFamily: project.value?.clefFamily ?? 'ttbb',
        melodyStaff: melodyPart.value?.midiGroup ?? 'upper',
      })
      if (pitches) {
        void soundPitches(pitches)
        return
      }
    }
    // Placement failed (range / voicing) — still hear a Sketch-style stab so H is never mute.
    void soundSketchStab(mel)
    return
  }
  // No melody note (range / Sketch-only): still sound a root pad so H is never mute.
  const target = resolveApplyTarget()
  if (!target) return
  void playMidis(
    resolveSketchHearMidis({
      startTick: target.startTick,
      rootPc: rootPc.value,
      quality: natureToSketchQuality(chord.id),
      leadMidi: null,
      mode: 'oneshot',
      tonality: project.value?.tonality ?? 0,
    }),
  )
}

function stepSuggest(dir: -1 | 1): void {
  const list = suggestCandidates.value
  // Without Coach ranking, ↑↓ cycle the dock's own (melody-filtered) chord list.
  if (workspace.value !== 'suggest' || !list.length) {
    walk.cycleChord(dir)
    return
  }
  const cur = matchingSuggestCandidate()
  let idx = cur ? list.indexOf(cur) : 0
  if (idx < 0) idx = 0
  const next = list[(idx + dir + list.length) % list.length]!
  applyCandidateToLocalUi(next)
  briefHearSelection()
}

function stepVoicing(dir: -1 | 1): void {
  if (applyMode.value === 'sketch') return
  const list = availableVoicings.value
  if (!list.length) return
  const cur = voicing.value
  let idx = cur ? list.indexOf(cur) : -1
  if (idx < 0) idx = dir > 0 ? -1 : 0
  const next = list[(idx + dir + list.length) % list.length]!
  selectVoicing(next)
  briefHearSelection()
}

/** W: cycle Closed → Spread → Low bass → Low pair → High tenor (skipping registers that sound the same). */
function toggleSpread(): void {
  if (applyMode.value === 'sketch') return
  const next = nextRegister()
  if (next == null) return
  setRegister(next)
  briefHearSelection()
}

function hearSelectedSuggest(): void {
  // Hear what is *selected*. Only fall back to the top ranked candidate when
  // nothing is picked yet (never replace a pick with a different Coach chord).
  const c =
    workspace.value === 'suggest'
      ? (matchingSuggestCandidate({ exact: true }) ??
        (selectedChord.value ? null : (suggestCandidates.value[0] ?? null)))
      : null
  if (c) void soundCandidate(c)
  else briefHearSelection()
}

function selectChordOption(opt: HarmonizeChordOption): void {
  passingFocusNoteId.value = null
  // Allow empty-range / sketch-only charts: inspect or measure target is enough.
  const mel = melodyNote.value
  const target = resolveApplyTarget()
  if (!mel && !target) return
  if (mel && workspace.value === 'suggest') {
    const match = suggestCandidates.value.find(
      (c) => c.rootPc === opt.rootPc && c.natureId === opt.chordId,
    )
    if (match) {
      applyCandidateToLocalUi(match)
      return
    }
  }
  rootOffset.value = opt.rootOffset
  chordId.value = opt.chordId
  sketchMatchLabel.value = null
  // Empty hole (no prior Sketch) → dirty preview until Apply / Reset.
  if (!baseline.value) {
    const hit = (project.value?.harmonySketch ?? []).find(
      (s) =>
        s.locked &&
        target != null &&
        s.startTick < target.endTick &&
        target.startTick < s.endTick,
    )
    if (!hit) baseline.value = null
  }
  const chord = BARBERSHOP_CHORDS.find((c) => c.id === opt.chordId)
  if (!chord) return
  if (applyMode.value === 'sketch' || !mel) {
    // Sketch mode, or no melody under the range: preview/declare Sketch only.
    voicing.value = null
  } else {
    const role = leadRoleInChord(chord, opt.rootPc, mel.midi)
    const list = (VOICINGS_BY_CHORD[opt.chordId] ?? []).filter((v) =>
      role != null ? voicingFitsLead(v, role) : true,
    )
    const ordered = orderVoicingsClosedHighRing({
      chord,
      rootPc: opt.rootPc,
      leadMidi: mel.midi,
      voicings: list,
      spread: false,
      clefFamily: project.value?.clefFamily ?? 'ttbb',
      melodyStaff: melodyPart.value?.midiGroup ?? 'upper',
    })
    spread.value = false
    voicing.value = ordered[0] ?? null
  }
  noValidChordMessage.value = null
  publishPreview()
}

function selectVoicing(v: string): void {
  if (applyMode.value === 'sketch') return
  voicing.value = v
  publishPreview()
}

function setRegister(r: VoicingRegister): void {
  register.value = r
  publishPreview()
}

function onRegisterPointerDown(r: VoicingRegister, e: PointerEvent): void {
  if (e.button !== 0 || applyMode.value === 'sketch') return
  e.preventDefault()
  ;(e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId)
  setRegister(r)
  void holdHearChord()
}

function onVoicingPointerDown(v: string, e: PointerEvent): void {
  if (e.button !== 0 || applyMode.value === 'sketch') return
  e.preventDefault()
  ;(e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId)
  selectVoicing(v)
  void holdHearChord()
}

function onReset(): void {
  stopHoldHear()
  passingFocusNoteId.value = null
  const mel = melodyNote.value
  const b = baseline.value
  if (!b) {
    // Empty-range preview — back out the uncommitted insert.
    chordId.value = null
    voicing.value = null
    clearPreview()
    sketchMatchLabel.value = null
    noValidChordMessage.value = null
    return
  }
  if (!mel) {
    // Restore Sketch under the inspect range (no melody).
    const tonality = project.value?.tonality ?? 0
    syncingFromSketch.value = true
    rootOffset.value = (((b.rootPc - tonality) % 12) + 12) % 12
    chordId.value = sketchQualityToChordId(b.quality)
    voicing.value = null
    sketchMatchLabel.value = `${pcName(b.rootPc, preferFlats.value)}${BARBERSHOP_CHORDS.find((c) => c.id === chordId.value)?.notation || ''}`
    void nextTick(() => {
      syncingFromSketch.value = false
      publishPreview()
    })
    return
  }
  const tonality = project.value?.tonality ?? 0
  syncingFromSketch.value = true
  rootOffset.value = (((b.rootPc - tonality) % 12) + 12) % 12
  chordId.value = sketchQualityToChordId(b.quality)
  voicing.value = null
  sketchMatchLabel.value = `${pcName(b.rootPc, preferFlats.value)}${BARBERSHOP_CHORDS.find((c) => c.id === chordId.value)?.notation || ''}`
  void nextTick(() => {
    syncingFromSketch.value = false
    publishPreview()
  })
}

function commitHarmony(opts?: { skipAutoAdvance?: boolean }): void {
  // Always release hold audio first — Apply click often steals the pointerup
  // from a chord/voicing chip and left notes hanging.
  stopHoldHear()
  // Passing NCT focus: carve Sketch + realize stack (home remnants kept).
  if (passingFocusNoteId.value && applyMode.value === 'stack') {
    if (commitPassingStackOnly()) return
  }
  // Suggest ranks only the catalog. Apply always writes the panel's selected
  // chord / voicing / spread via placeVoicingConcert — never a different Coach MIDI.
  const chord = selectedChord.value
  const target = resolveApplyTarget()
  if (!chord || !target) {
    emit('clearGhost')
    return
  }
  const mel = melodyNote.value
  const window = {
    startTick: target.startTick,
    durationTicks: target.durationTicks,
  }
  // Auto-advance (pref): step to the next chord moment once the chord is written.
  const autoAdvance = (): void => {
    if (opts?.skipAutoAdvance || !prefs.tagRollChordWalkAutoAdvance) return
    walk.advanceAfterApply({ tick: target.startTick, id: null })
  }

  if (applyMode.value === 'sketch') {
    // Prefer Detected hole id when promoting into Sketch from a lane click.
    const promoteId = target.spanId ?? detectHitForTarget(target)?.id
    let writtenId: string | null | undefined = promoteId
    if (mel) {
      store.commitHarmonizeAtMelody({
        melodyNoteId: mel.id,
        rootPc: rootPc.value,
        quality: chord.id,
        mode: 'chord',
        window,
        spanId: promoteId,
      })
    } else {
      writtenId = store.declareHarmonySpan({
        startTick: target.startTick,
        endTick: target.endTick,
        rootPc: rootPc.value,
        quality: chord.id,
        id: promoteId,
        windowKind: 'freeSpan',
      })
    }
    if (writtenId) store.selectSketchSpans([writtenId])
    baseline.value = {
      rootPc: rootPc.value,
      quality: natureToSketchQuality(chord.id),
    }
    sketchMatchLabel.value = `${pcName(rootPc.value, preferFlats.value)}${chord.notation || ''}`
    seededFromDetected.value = false
    noValidChordMessage.value = null
    clearPreview()
    emit('declared')
    // No audition on Apply — hold-to-hear already covers preview; playing here
    // races stolen pointerups and leaves notes hanging.
    if (workspace.value === 'suggest') void refreshSuggest()
    autoAdvance()
    return
  }

  if (!mel) {
    // Stack mode but no melody in range — declare Sketch for the inspect window.
    const promoteId = target.spanId ?? detectHitForTarget(target)?.id
    const writtenId = store.declareHarmonySpan({
      startTick: target.startTick,
      endTick: target.endTick,
      rootPc: rootPc.value,
      quality: chord.id,
      id: promoteId,
      windowKind: 'freeSpan',
    })
    if (writtenId) store.selectSketchSpans([writtenId])
    baseline.value = {
      rootPc: rootPc.value,
      quality: natureToSketchQuality(chord.id),
    }
    sketchMatchLabel.value = `${pcName(rootPc.value, preferFlats.value)}${chord.notation || ''}`
    seededFromDetected.value = false
    noValidChordMessage.value = null
    clearPreview()
    emit('declared')
    autoAdvance()
    return
  }
  const v = voicing.value
  if (!v) {
    emit('clearGhost')
    return
  }
  const pitches = placeVoicingConcert({
    chord,
    rootPc: rootPc.value,
    leadMidi: mel.midi,
    voicing: v,
    register: register.value,
    clefFamily: project.value?.clefFamily ?? 'ttbb',
    melodyStaff: melodyPart.value?.midiGroup ?? 'upper',
  })
  if (!pitches) return
  store.commitHarmonizeAtMelody({
    melodyNoteId: mel.id,
    rootPc: rootPc.value,
    quality: chord.id,
    mode: 'chord+stack',
    pitches,
    window,
    spanId: target.spanId,
  })
  baseline.value = {
    rootPc: rootPc.value,
    quality: natureToSketchQuality(chord.id),
  }
  sketchMatchLabel.value = `${pcName(rootPc.value, preferFlats.value)}${chord.notation || ''}`
  seededFromDetected.value = false
  noValidChordMessage.value = null
  clearPreview()
  emit('declared')
  // No audition on Apply (see sketch path above).
  if (workspace.value === 'suggest') void refreshSuggest()
  autoAdvance()
}

async function holdHearChord(opt?: HarmonizeChordOption): Promise<void> {
  // Arm synchronously so a fast pointerup can't race past holding===false.
  alternateSession += 1
  playingAlternates.value = false
  holdSession += 1
  const session = holdSession
  holding.value = true
  if (opt) selectChordOption(opt)
  const mel = melodyNote.value
  if (!mel) {
    stopHoldHear()
    return
  }

  const chord = selectedChord.value
  if (!chord) {
    stopHoldHear()
    return
  }
  // Sketch and Stack: concert closed/high-ring (avoids muddy bass under sung lead).
  const v =
    applyMode.value === 'stack'
      ? (voicing.value ?? bestClosedVoicing() ?? defaultVoicingFor(chord, rootPc.value, mel.midi))
      : (bestClosedVoicing() ?? defaultVoicingFor(chord, rootPc.value, mel.midi))
  if (v) {
    const hear = placeVoicingConcert({
      chord,
      rootPc: rootPc.value,
      leadMidi: mel.midi,
      voicing: v,
      register: applyMode.value === 'stack' ? register.value : 'closed',
      clefFamily: project.value?.clefFamily ?? 'ttbb',
      melodyStaff: melodyPart.value?.midiGroup ?? 'upper',
    })
    if (hear) {
      await soundPitches(hear, true)
      if (session !== holdSession) return
      return
    }
  }
  await soundSketchStab(mel, true)
  if (session !== holdSession) return
}

function stopHoldHear(): void {
  alternateSession += 1
  playingAlternates.value = false
  holdSession += 1
  holding.value = false
  stopStab()
}

/** Cycle closed, spread and octave-register inversions for the selected chord (preview only). */
async function playAlternates(): Promise<void> {
  stopHoldHear()
  const mel = melodyNote.value
  const chord = selectedChord.value
  if (!mel || !chord) return
  const queue = alternatesQueue()
  if (!queue.length) return

  alternateSession += 1
  const session = alternateSession
  playingAlternates.value = true
  try {
    for (const item of queue) {
      if (session !== alternateSession) return
      const pitches = placeFor(item.voicing, item.register)
      if (!pitches) continue
      // Reflect the shell being auditioned in Stack mode.
      if (applyMode.value === 'stack') {
        voicing.value = item.voicing
        register.value = item.register
        publishPreview()
      }
      await soundPitches(pitches, false)
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 520)
      })
    }
  } finally {
    if (session === alternateSession) playingAlternates.value = false
  }
}

function harmonyLeadMidiAt(tick: number): number | null {
  const p = project.value
  const mid = melodyPartId.value
  if (!p || !mid) return null
  const hit = p.notes.find(
    (n) =>
      n.partId === melodyPartAtTick(p, tick) &&
      n.startTick <= tick &&
      tick < n.startTick + n.durationTicks,
  )
  return hit?.midi ?? null
}

async function soundSketchStab(mel: TagRollNote, hold = false): Promise<void> {
  if (shared?.isTransportPlaying?.()) return
  const chord = selectedChord.value
  if (!chord) return
  const sketch = [...(project.value?.harmonySketch ?? [])]
    .filter((s) => s.locked)
    .sort((a, b) => a.startTick - b.startTick)
  const sequence = sketch.map((s) => ({
    startTick: s.startTick,
    rootPc: s.rootPc,
    quality: s.quality,
    leadMidi: harmonyLeadMidiAt(s.startTick),
  }))
  const midis = resolveSketchHearMidis({
    startTick: mel.startTick,
    rootPc: rootPc.value,
    quality: natureToSketchQuality(chord.id),
    leadMidi: mel.midi,
    mode: hold ? 'hold' : 'oneshot',
    sequence: sequence.length ? sequence : undefined,
    tonality: project.value?.tonality ?? 0,
  })
  await playMidis(midis, hold)
}

/** Locked Sketch under the apply target — blank placeholders count as empty. */
function sketchHitForTarget(
  target: SketchApplyTarget | null,
): { id: string; rootPc: number; quality: string; blank: boolean } | null {
  if (!target) return null
  const p = project.value
  if (!p) return null
  const hit =
    (target.spanId
      ? (p.harmonySketch ?? []).find((s) => s.id === target.spanId)
      : null) ??
    (p.harmonySketch ?? []).find(
      (s) =>
        s.locked && s.startTick < target.endTick && target.startTick < s.endTick,
    )
  if (!hit?.locked) return null
  return {
    id: hit.id,
    rootPc: hit.rootPc,
    quality: hit.quality,
    blank: isBlankSketchQuality(hit.quality),
  }
}

function armEmptyRangePick(target: SketchApplyTarget | null): void {
  sketchMatchLabel.value = null
  baseline.value = null
  if (!chordId.value) {
    noValidChordMessage.value = target
      ? 'Empty range — pick a chord below, then Apply.'
      : 'Select a range or melody note, then pick a chord.'
    clearPreview()
  }
}

/** Detected hole overlapping the apply target (lane edit / soft context). */
function detectHitForTarget(
  target: SketchApplyTarget | null,
): { id: string; rootPc: number; quality: string } | null {
  if (!target) return null
  const overlapping = (props.detectSegments ?? []).filter(
    (s) =>
      s.rootPc != null &&
      s.startTick < target.endTick &&
      target.startTick < s.endTick,
  )
  // Prefer the guess sounding where the edit starts (not a later one in a long range).
  const editAt = !melodyNote.value || !project.value ? target.startTick : chordsWalkMarkTick({ playheadTick: project.value.view.playheadTick, melodyStartTick: melodyNote.value.startTick, melodyDurationTicks: melodyNote.value.durationTicks, inspectRange: props.inspectRange, sketchSpan: store.selectedSketchSpans.length === 1 ? store.selectedSketchSpans[0]! : null })
  const hit =
    overlapping.find((s) => s.startTick <= editAt && editAt < s.endTick) ??
    overlapping[0]
  if (!hit || hit.rootPc == null) return null
  return {
    id: hit.id,
    rootPc: hit.rootPc,
    quality: hit.quality ?? 'major',
  }
}

function seedPanelFromChord(opts: {
  rootPc: number
  quality: string
  label?: string | null
  /** Chord is only a Detected guess — Apply promotes it into Sketch. */
  fromDetected?: boolean
}): boolean {
  const natureId = sketchQualityToChordId(opts.quality)
  if (!natureId) return false
  const tonality = project.value?.tonality ?? 0
  baseline.value = {
    rootPc: opts.rootPc,
    quality: natureToSketchQuality(opts.quality),
  }
  syncingFromSketch.value = true
  seededFromDetected.value = !!opts.fromDetected
  rootOffset.value = (((opts.rootPc - tonality) % 12) + 12) % 12
  chordId.value = natureId
  const chord = BARBERSHOP_CHORDS.find((c) => c.id === natureId)
  const mel = melodyNote.value
  // Detected / Sketch seeds used to clear voicing and leave Stack Hear silent.
  voicing.value =
    applyMode.value === 'stack' && chord && mel
      ? defaultVoicingFor(chord, opts.rootPc, mel.midi)
      : null
  sketchMatchLabel.value =
    opts.label ??
    `${pcName(opts.rootPc, preferFlats.value)}${BARBERSHOP_CHORDS.find((c) => c.id === natureId)?.notation || ''}`
  noValidChordMessage.value = null
  void nextTick(() => {
    syncingFromSketch.value = false
    publishPreview()
  })
  return true
}

const canRemoveSketch = computed(() => store.selectedSketchSpanIds.length > 0)

const canSplitSketch = computed(() => {
  if (store.selectedSketchSpanIds.length !== 1) return false
  const id = store.selectedSketchSpanIds[0]!
  const p = project.value
  if (!p) return false
  const span = (p.harmonySketch ?? []).find((s) => s.id === id && s.locked)
  if (!span) return false
  const tick = p.view.playheadTick
  return span.startTick < tick && tick < span.endTick
})

function onRemoveSketch(): void {
  if (!canRemoveSketch.value) return
  stopHoldHear()
  clearPreview()
  emit('removeSketch')
}

function onSplitSketchAtPlayhead(): void {
  if (!canSplitSketch.value) return
  stopHoldHear()
  clearPreview()
  if (store.splitSelectedSketchAtPlayhead()) emit('declared')
}

function preselectFromSketch(): void {
  const mel = melodyNote.value
  const p = project.value
  const target = resolveApplyTarget()
  if (!p) {
    sketchMatchLabel.value = null
    noValidChordMessage.value = null
    baseline.value = null
    clearPreview()
    return
  }
  const hit = sketchHitForTarget(target)
  seededFromDetected.value = false
  // Blank / missing Sketch under inspect or selection → Detected seed, else wait for pick.
  if (hit?.blank || (!mel && !hit)) {
    const det = !hit || hit.blank ? detectHitForTarget(target) : null
    if (det && seedPanelFromChord({ ...det, fromDetected: true })) return
    armEmptyRangePick(target)
    return
  }
  // Empty inspect/measure range with no melody: recover from Sketch or Detected.
  if (!mel) {
    if (hit) {
      if (seedPanelFromChord({ rootPc: hit.rootPc, quality: hit.quality })) return
      armEmptyRangePick(target)
      return
    }
    const det = detectHitForTarget(target)
    if (det && seedPanelFromChord({ ...det, fromDetected: true })) return
    armEmptyRangePick(target)
    return
  }
  const tick = chordsWalkMarkTick({ playheadTick: p.view.playheadTick, melodyStartTick: mel.startTick, melodyDurationTicks: mel.durationTicks, inspectRange: props.inspectRange, sketchSpan: store.selectedSketchSpans.length === 1 ? store.selectedSketchSpans[0]! : null })
  const melodyStaff = melodyPart.value?.midiGroup ?? 'upper'
  const recovered = recoverChordsSelection({
    notes: p.notes,
    parts: p.parts,
    sketch: p.harmonySketch ?? [],
    tick,
    leadMidi: mel.midi,
    preferFlats: preferFlats.value,
    clefFamily: p.clefFamily ?? 'ttbb',
    melodyStaff,
    pcName,
  })
  if (!recovered) {
    sketchMatchLabel.value = null
    baseline.value = null
    // Nothing in Sketch and no recognizable stack — but Detect may already have a
    // guess here (often the one the user cycled with Alt). Start from that.
    const det = detectHitForTarget(target)
    if (det && seedPanelFromChord({ ...det, fromDetected: true })) return
    // Don't wipe an in-progress empty-range pick when the melody moves.
    if (!chordId.value) {
      chordId.value = null
      voicing.value = null
      noValidChordMessage.value =
        'No chord here yet — pick one below, then Apply to add it to Sketch.'
      clearPreview()
    }
    return
  }
  const tonality = p.tonality ?? 0
  const offset = (((recovered.rootPc - tonality) % 12) + 12) % 12
  baseline.value = { rootPc: recovered.rootPc, quality: recovered.quality }
  syncingFromSketch.value = true
  rootOffset.value = offset
  chordId.value = recovered.natureId
  voicing.value =
    applyMode.value === 'stack' ? recovered.voicing : null
  register.value = recovered.register
  sketchMatchLabel.value = recovered.label
  noValidChordMessage.value = null
  void nextTick(() => {
    syncingFromSketch.value = false
    publishPreview()
  })
}

const walk = useChordsWalk({
  store,
  hearOnArrival: () => prefs.tagRollChordWalkHear,
  detected: () => props.detectSegments ?? [],
  editTick: () => { const p = project.value, mel = melodyNote.value; if (!p || !mel) return currentEditTick(); const spans = store.selectedSketchSpans; return chordsWalkMarkTick({ playheadTick: p.view.playheadTick, melodyStartTick: mel.startTick, melodyDurationTicks: mel.durationTicks, inspectRange: props.inspectRange, sketchSpan: spans.length === 1 ? spans[0]! : null }) },
  melodyNotes: () => melodyNotesSorted.value,
  leadMidi: () => melodyNote.value?.midi ?? null,
  melodyFilter: () => melodyFilter.value,
  picked: () => ({ rootPc: rootPc.value, rootOffset: rootOffset.value, chordId: chordId.value }),
  tonality: () => project.value?.tonality ?? 0,
  hasApplyTarget: () => !!resolveApplyTarget(),
  commit: () => commitHarmony({ skipAutoAdvance: true }),
  select: selectChordOption,
  primaryOptions: () => primaryChordOptions.value,
  selectedKey: () => selectedOptionKey.value,
  clearPick: () => {
    chordId.value = null
    voicing.value = null
  },
  hear: briefHearSelection,
  busy: () => suggestBusy.value,
  releaseInspect: () => emit('releaseInspect'),
  adoptDetected: () => emit('adoptDetected'),
})

const walkPos = walk.position
const walkMeasureTicks = computed(() => {
  const p = project.value
  return p ? measureTicks(p.timeSignature, p.ppq || TAG_ROLL_PPQ) : 1920
})

watch(
  () =>
    [
      store.selectedNoteId,
      store.selectedNote?.startTick ?? null,
      props.open ? (props.inspectRange?.startTick ?? null) : null,
      props.open ? (props.inspectRange?.endTick ?? null) : null,
      // Sketch selection (incl. blank placeholders) retargets Apply / preview.
      props.open ? store.selectedSketchSpanIds.join(',') : '',
      // Sketch content (Apply, undo / redo, lane edits) re-seeds the dock from what is there now.
      props.open ? `${walk.sketchFingerprint.value}|${walk.position.value.current?.startTick ?? ''}` : '',
    ] as const,
  async ([selId, selTick, inspectStart, inspectEnd, sketchIds, sketchPrint], prev) => {
    if (!props.open) return
    const prevSelId = prev?.[0] ?? null
    const prevSelTick = prev?.[1] ?? null
    const prevInspectStart = prev?.[2] ?? null
    const prevInspectEnd = prev?.[3] ?? null
    const prevSketchIds = prev?.[4] ?? ''
    const posChanged = selId !== prevSelId || selTick !== prevSelTick
    const inspectChanged =
      inspectStart !== prevInspectStart || inspectEnd !== prevInspectEnd
    const sketchChanged = sketchIds !== prevSketchIds || sketchPrint !== (prev?.[5] ?? '')
    if (posChanged || inspectChanged || sketchChanged) {
      chordId.value = null
      voicing.value = null
      stopStab()
      clearPreview()
      preselectFromSketch()
      if (workspace.value === 'suggest') await refreshSuggest()
    }
  },
)

// Playhead / scrub must not retarget the edit chord — only stop a held hear.
watch(
  () =>
    props.open && workspace.value === 'suggest' ? (project.value?.view.playheadTick ?? null) : null,
  (tick, prev) => {
    if (tick !== prev && holding.value) stopHoldHear()
  },
)

watch(
  () => props.open,
  async (on) => {
    if (!on) {
      clearPreview()
      clearCoachHighlight()
      suggestMoment.value = null
      stopStab()
      return
    }
    if (
      applyMode.value === 'stack' &&
      chordId.value &&
      !primaryChordOptions.value.some(
        (o) => o.chordId === chordId.value && o.rootOffset === rootOffset.value,
      )
    ) {
      voicing.value = null
    }
    await nextTick()
    preselectFromSketch()
    if (workspace.value === 'suggest') await refreshSuggest()
  },
)

watch(primaryChordOptions, (list) => {
  if (applyMode.value === 'sketch') return
  if (
    chordId.value &&
    !list.some((o) => o.chordId === chordId.value && o.rootOffset === rootOffset.value)
  ) {
    // Stack mode: lead ∉ chord — keep declaration id for chip; clear voicing only.
    voicing.value = null
  }
})

watch(availableVoicings, (list) => {
  if (!list.length) {
    voicing.value = null
    return
  }
  if (voicing.value && list.includes(voicing.value)) return
  // New chord / filter: default to the best closed high-ring shell.
  if (applyMode.value === 'stack') voicing.value = list[0] ?? null
})

onMounted(() => {
  if (props.open) preselectFromSketch()
})

onUnmounted(() => {
  stopStab()
  clearCoachHighlight()
  clearPreview()
  localPlayer?.dispose()
  localPlayer = null
})

defineExpose({
  /** Cut anything the dock is sounding (another Hear is about to play). */
  stopAudition: stopHoldHear,
  stepSuggest,
  stepVoicing,
  toggleSpread,
  applySelectedSuggest,
  hearSelectedSuggest,
  runWalk: walk.run,
  getWalkStatus: () =>
    formatWalkDockStatus(walk.position.value, {
      measureTicks: walkMeasureTicks.value,
      preferFlats: project.value?.preferFlats ?? false,
    }),
  /** Lane / paint open — force Sketch write depth even if Stack was last used. */
  forceSketchApplyMode: () => setApplyMode('sketch'),
})
</script>

<template>
  <aside
    v-if="open"
    class="tr-hz"
    role="complementary"
    aria-label="Chords"
  >
    <header class="hz-top">
      <div class="hz-title-row">
        <h2 class="title">Chords</h2>
        <InfoTips
          label="How to use Chords"
          title="How to use Chords — flows and philosophy"
          @pointerdown.stop
        >
          <HarmonyHowToSections :sections="howToSections" />
        </InfoTips>
        <div class="hz-top-right">
          <button v-if="showPopOut" type="button" class="btn ghost" title="Pop out" aria-label="Pop out" @click="emit('popOut')">↗</button>
          <button type="button" class="btn ghost" :aria-label="tagRollTip('Close', 'Esc')" :title="tagRollTip('Close', 'Esc')" @click="onClose">✕</button>
        </div>
      </div>

      <div class="hz-toolbar">
        <div class="seg" role="group" aria-label="Write depth">
          <button
            type="button"
            class="seg-btn"
            :class="{ on: applyMode === 'sketch' }"
            title="Write chord to Sketch only"
            @click="setApplyMode('sketch')"
          >Sketch</button>
          <button
            type="button"
            class="seg-btn"
            :class="{ on: applyMode === 'stack' }"
            :disabled="preferSketchApplyMode"
            :title="
              preferSketchApplyMode
                ? 'Stack writes TTBB under one melody note — select a single note (not a range or Sketch chord) to use it'
                : 'Write Sketch and realize TTBB'
            "
            @click="setApplyMode('stack')"
          >Stack</button>
        </div>
        <div class="hz-actions">
          <button
            type="button"
            class="btn primary"
            :disabled="!canApply"
            :class="{ dirty: draftDirty }"
            :title="
              tagRollTip(
                applyMode === 'sketch'
                  ? 'Apply — declare into Sketch'
                  : 'Apply — Sketch + TTBB with the selected inversion/spread',
              )
            "
            @pointerdown="stopHoldHear"
            @click="() => commitHarmony()"
          >Apply</button>
          <button
            type="button"
            class="btn"
            :disabled="!draftDirty"
            :title="tagRollTip('Reset — restore the Sketch chord under this note')"
            @click="onReset"
          >Reset</button>
          <button
            v-if="canRemoveSketch"
            type="button"
            class="btn"
            :title="tagRollTip('Delete Sketch chord — leave empty space', '⌫')"
            @pointerdown="stopHoldHear"
            @click="onRemoveSketch"
          >Delete</button>
          <button
            v-if="canSplitSketch"
            type="button"
            class="btn"
            :title="tagRollTip('Split Sketch chord at playhead — same chord left + right', '|')"
            @pointerdown="stopHoldHear"
            @click="onSplitSketchAtPlayhead"
          >Split</button>
        </div>
      </div>

      <div class="hz-secondary">
        <div v-if="coachUiEnabled" class="hz-tabs" role="tablist" aria-label="Harmonize workspace">
          <button
            type="button"
            role="tab"
            class="tab"
            :class="{ on: workspace === 'pick' }"
            :aria-selected="workspace === 'pick'"
            title="Full catalog — no Coach ranking"
            @click="setWorkspace('pick')"
          >Catalog</button>
          <button
            type="button"
            role="tab"
            class="tab"
            :class="{ on: workspace === 'suggest' }"
            :aria-selected="workspace === 'suggest'"
            title="Same catalog with Coach ranking at the playhead moment"
            @click="setWorkspace('suggest')"
          >Coach</button>
        </div>
        <div class="hz-opts" role="group" aria-label="Chord filters">
          <div
            class="hz-opt"
            :class="{ on: useRangeFilter }"
            :title="
              tagRollTip(
                coachUiEnabled
                  ? 'When on, Coach ranks and Stack inversions stay inside the Ranges strip bands'
                  : 'When on, Stack inversions stay inside the Ranges strip bands',
              )
            "
          >
            <span>Ranges</span>
            <UiSwitch v-model="useRangeFilter" aria-label="Use ranges" />
          </div>
          <div
            class="hz-opt"
            :class="{ on: melodyFilter }"
            :title="
              tagRollTip(
                melodyNote
                  ? 'When on, list only chords that contain the current melody note'
                  : 'When on, list only chords that contain the melody note (select a melody note first)',
              )
            "
          >
            <span>Melody</span>
            <UiSwitch
              :model-value="melodyFilter"
              aria-label="Melody chords"
              @update:model-value="setMelodyFilter"
            />
          </div>
        </div>
        <div class="hz-more">
          <button
            type="button"
            class="btn ghost sm"
            :disabled="!canPlayAlternates"
            :class="{ on: playingAlternates }"
            :title="
              tagRollTip(
                'Play alternates — hear other closed/spread inversions for this chord',
              )
            "
            @pointerdown="stopHoldHear"
            @click="playAlternates"
          >{{ playingAlternates ? 'Playing…' : 'Alternates' }}</button>
          <button
            v-if="showOpenInCoach"
            type="button"
            class="btn ghost sm"
            :disabled="!canOpenInCoach"
            :title="
              tagRollTip(
                canOpenInCoach
                  ? 'Open in Coach — Choose at this chord'
                  : 'Open in Coach — select a chord first',
              )
            "
            @click="openInCoach"
          >Open Coach</button>
        </div>
      </div>
    </header>

    <div class="panel-body">
      <TagRollChordsWalkStrip
        :index="walkPos.index"
        :total="walkPos.total"
        :current="walkPos.current"
        :prev="walkPos.prev"
        :next="walkPos.next"
        :empty="walkPos.empty"
        :prefer-flats="preferFlats"
        :measure-ticks="walkMeasureTicks"
        :hear="prefs.tagRollChordWalkHear"
        :auto-advance="prefs.tagRollChordWalkAutoAdvance"
        @step="(d) => walk.stepMoment(d)"
        @jump="(m) => walk.goTo(m)"
        @next-empty="walk.nextGap()"
        @update:hear="prefs.setTagRollChordWalkHear"
        @update:auto-advance="prefs.setTagRollChordWalkAutoAdvance"
      />

      <p v-if="!melodyNote" class="warn">
        Add a {{ melodyPart?.name ?? 'melody' }} note or move the playhead onto one.
        Lead carries the tune until a Melody handoff.
      </p>

      <template v-else>
        <p v-if="noValidChordMessage" class="empty" role="status">{{ noValidChordMessage }}</p>
        <p class="meta">
          <template v-if="workspace === 'suggest'">
            Coach-ranked chords
            <span v-if="suggestMoment?.heldLead" class="sec-note"> · post (held lead)</span>
            <span v-if="suggestBusy" class="sec-note"> · loading…</span>
            <span v-else-if="suggestCandidates.length" class="sec-note">
              · {{ coachRankHints.length }} highlighted
            </span>
            <span v-else class="sec-note"> · no ranks yet — full catalog still works</span>
          </template>
          <template v-else>
            {{ coachUiEnabled ? 'Catalog (no ranking)' : 'All chords' }}
            <span v-if="selectedChord" class="root-chip">
              {{ pcName(rootPc, preferFlats) }}{{ selectedChord.notation || 'maj' }}
            </span>
          </template>
          <span
            v-if="sketchMatchLabel"
            class="sketch-chip"
            :title="seededFromDetected ? 'Detected guess under this note' : 'Chord under this note'"
          >
            {{ seededFromDetected ? 'Detected' : 'Current' }}: {{ sketchMatchLabel }}
          </span>
        </p>
        <p v-if="seededFromDetected" class="detected-note" role="status">
          This is a Detected guess, not in your Sketch yet. Apply adds it to Sketch.
          <button
            type="button"
            class="btn sm"
            title="Lock every Detected chord in scope into Sketch so you can edit them here"
            @click="emit('adoptDetected')"
          >Adopt all Detected</button>
        </p>

        <section class="block" aria-label="Chords">
          <div class="sec-row">
            <h3 class="sec">
              Chords
              <span class="sec-note">
                {{
                  melodyFilter && melodyNote
                    ? `(contains ${midiToNote(melodyNote.midi)} · More = chromatic · hold to hear)`
                    : melodyFilter && !melodyNote
                      ? '(melody filter needs a melody note)'
                      : applyMode === 'sketch'
                        ? '(declare any · hold to hear)'
                        : '(full catalog · hold to hear)'
                }}
              </span>
            </h3>
            <div class="seg" role="group" aria-label="Chord label view">
              <button
                type="button"
                class="seg-btn"
                :class="{ on: chordLabelMode === 'name' }"
                :aria-pressed="chordLabelMode === 'name'"
                title="Letter names (G7)"
                @click="setChordLabelMode('name')"
              >
                Chord
              </button>
              <button
                type="button"
                class="seg-btn"
                :class="{ on: chordLabelMode === 'roman' }"
                :aria-pressed="chordLabelMode === 'roman'"
                title="Roman numerals (V7)"
                @click="setChordLabelMode('roman')"
              >
                Number
              </button>
            </div>
          </div>
          <TagRollChordPickList
            :primary="primaryChordOptions"
            :more="moreChordOptions"
            :selected-key="selectedOptionKey"
            :label-mode="chordLabelMode"
            :lead-label="melodyNote ? midiToNote(melodyNote.midi) : null"
            :rank-hints="chordRankHints"
            :marks="walkMarks"
            :tonality="project?.tonality ?? 0"
            interaction="hold"
            :section-by-lead="false"
            :disable-non-melody="false"
            :more-toggle-label="
              melodyFilter && melodyNote
                ? (n, open) => (open ? 'Hide chromatic' : `Chromatic (${n})`)
                : undefined
            "
            :empty-primary-text="
              melodyFilter && melodyNote
                ? 'No chords contain this melody tone.'
                : melodyFilter && !melodyNote
                  ? 'Select a melody note to filter chords.'
                  : 'No matching chords'
            "
            @pick="selectChordOption"
            @hold-start="(o) => void holdHearChord(o)"
            @hold-stop="stopHoldHear"
          />
        </section>

        <TagRollChordsVoicingRow
          :stack-mode="applyMode !== 'sketch'"
          :register="register"
          :register-options="registerOptions"
          :chips="voicingChips"
          :voicing="voicing"
          :show-empty="!!chordId && applyMode === 'stack' && !availableVoicings.length"
          :range-filter-on="useRangeFilter"
          :tag-preset="prefs.tagRollPathOptimizePrefs.voicingProfile?.presetId === 'tag'"
          @pick-register="onRegisterPointerDown"
          @pick-voicing="onVoicingPointerDown"
          @stop-hear="stopHoldHear"
        />
      </template>

      <TagRollChordsPassingList
        :ops="passingOps"
        :focus-id="passingFocusNoteId"
        :prefer-flats="preferFlats"
        @select="selectPassingOp"
        @apply-all="applyAllPassingStacks"
        @stop-hear="stopHoldHear"
      />

      <p class="credit">
        <template v-if="coachUiEnabled">
          Catalog = plain chord list · Coach = same list ranked for this moment · Sketch = map only ·
          Stack = map + TTBB · Open in Coach = full Choose dock.
        </template>
        <template v-else>Sketch = harmony map only · Stack = map + TTBB under the melody note.</template>
        Undo is global (Ctrl+Z).
      </p>
    </div>
  </aside>
</template>

<style scoped>
.tr-hz {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  width: min(28rem, 40vw);
  min-width: min(18rem, 100%);
  max-width: min(36rem, 92vw);
  height: 100%;
  padding: 0.55rem 0.7rem 0.75rem;
  border-left: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface) 94%, var(--bg));
  overflow: hidden;
  flex: 0 0 auto;
}
.hz-top {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  flex: 0 0 auto;
  padding-bottom: 0.45rem;
  border-bottom: 1px solid color-mix(in srgb, var(--border) 75%, transparent);
}
.hz-title-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
}
.hz-title-row .title {
  flex: 0 0 auto;
}
.hz-top-right {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  margin-left: auto;
  flex: none;
}
.hz-toolbar {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
  flex-wrap: wrap;
}
.hz-actions {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  flex: 1 1 auto;
  min-width: 0;
  flex-wrap: wrap;
}
.hz-actions .btn {
  min-height: 1.85rem;
  padding: 0.15rem 0.55rem;
  font-size: 0.8rem;
}
.hz-actions .btn.primary {
  min-width: 4.2rem;
}
.hz-secondary {
  display: flex;
  align-items: center;
  gap: 0.45rem 0.65rem;
  flex-wrap: wrap;
}
.hz-tabs {
  display: inline-grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.15rem;
  flex: 0 0 auto;
  min-width: 8.5rem;
  padding: 0.12rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: color-mix(in srgb, var(--bg) 70%, var(--surface));
}
.tab {
  min-height: 1.55rem;
  padding: 0 0.45rem;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 0.72rem;
  font-weight: 650;
  cursor: pointer;
}
.tab.on {
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--border) 80%, transparent);
}
.hz-opts {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  flex: 0 1 auto;
  min-width: 0;
}
.hz-opt {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.7rem;
  font-weight: 650;
  color: var(--muted);
  white-space: nowrap;
}
.hz-opt.on {
  color: var(--text);
}
.hz-opt :deep(.ui-switch) {
  width: 2.1rem;
  height: 1.2rem;
}
.hz-opt :deep(.ui-switch::after) {
  width: calc(1.2rem - 5px);
  height: calc(1.2rem - 5px);
}
.hz-opt :deep(.ui-switch.on::after) {
  transform: translateX(0.9rem);
}
.hz-more {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  margin-left: auto;
}
.hz-more .btn.sm {
  min-height: 1.55rem;
  padding: 0.1rem 0.45rem;
  font-size: 0.72rem;
}
.seg {
  display: inline-flex;
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
  flex: none;
}
.seg-btn {
  min-height: 1.85rem;
  padding: 0 0.55rem;
  border: none;
  border-right: 1px solid var(--border);
  background: var(--surface);
  color: var(--muted);
  font: inherit;
  font-size: 0.72rem;
  font-weight: 650;
  cursor: pointer;
}
.seg-btn:last-child { border-right: none; }
.seg-btn.on {
  background: color-mix(in srgb, var(--accent, #1d6a9f) 16%, var(--surface));
  color: var(--text);
}

.panel-body {
  display: grid;
  gap: 0.55rem;
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  align-content: start;
}


.sketch-chip {
  display: inline-block;
  margin-left: 0.35rem;
  padding: 0.05rem 0.35rem;
  border-radius: 999px;
  border: 1px solid var(--border);
  font-size: 0.68rem;
  font-weight: 650;
  color: var(--text);
  background: color-mix(in srgb, var(--accent, #1d6a9f) 12%, var(--surface));
}
.block.dimmed {
  opacity: 0.45;
}
.sec-note {
  font-weight: 500;
  text-transform: none;
  letter-spacing: 0;
  color: var(--muted);
  font-size: 0.7rem;
}
.title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 700;
}
.field {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}
.lbl {
  font-size: 0.72rem;
  font-weight: 650;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
.sel {
  min-height: 34px;
  padding: 0.2rem 0.4rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg, var(--surface));
  color: var(--text);
  font: inherit;
  font-size: 0.9rem;
}
.meta,
.warn,
.empty,
.credit {
  margin: 0;
  font-size: 0.82rem;
  color: var(--muted);
}
.warn {
  color: var(--danger, #b42318);
}
.detected-note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem 0.5rem;
  margin: 0;
  padding: 0.35rem 0.5rem;
  border: 1px dashed color-mix(in srgb, var(--accent) 45%, var(--border));
  border-radius: 8px;
  background: color-mix(in srgb, var(--accent) 7%, transparent);
  font-size: 0.82rem;
  color: var(--text);
}
.block {
  display: grid;
  gap: 0.35rem;
}
.sec-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.35rem 0.55rem;
}
.sec {
  margin: 0;
  font-size: 0.72rem;
  font-weight: 650;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
.grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}
.cell {
  min-height: 34px;
  min-width: 2.4rem;
  padding: 0.2rem 0.45rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg, var(--surface));
  color: var(--text);
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}
.cell.mono {
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
}
.chord-opt {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.05rem;
  min-width: 2.8rem;
  padding: 0.25rem 0.4rem;
  line-height: 1.1;
}
.chord-opt .cn {
  font-weight: 700;
  font-size: 0.85rem;
}
.chord-opt .cr {
  font-size: 0.65rem;
  font-weight: 600;
  color: var(--muted);
}
.chord-opt.on .cr {
  color: inherit;
  opacity: 0.85;
}
.more-chords {
  justify-self: start;
}
.grid.chord-pick.more {
  opacity: 0.92;
}
.root-chip {
  font-weight: 650;
}
.cell.on,
.btn.on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
  color: var(--accent);
}

.btn {
  min-height: 36px;
  padding: 0.25rem 0.7rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-weight: 650;
  font-size: 0.9rem;
  cursor: pointer;
}
.btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.btn.primary {
  border-color: color-mix(in srgb, var(--accent) 50%, var(--border));
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
  font-weight: 750;
}
.btn.primary.dirty {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 28%, var(--surface));
  color: var(--accent);
  font-weight: 800;
}
.btn.sm {
  min-height: 32px;
  padding: 0.15rem 0.55rem;
  font-size: 0.85rem;
}
.btn.ghost {
  border-color: transparent;
  background: transparent;
  color: var(--muted);
}
.credit {
  font-size: 0.72rem;
  line-height: 1.35;
}
</style>
