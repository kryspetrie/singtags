/**
 * Shared UI preferences: multi-part audio mix/solo, pitch pipe, browse welcome,
 * and library audio part selection. Most fields persist to localStorage; pitch pipe
 * also round-trips through offline cache zip snapshots.
 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  type PitchPipeAHz,
  type PitchPipeLayout,
  type PitchPipePianoDefaultOctave,
  type PitchPipeRange,
} from '../audio/pitchUiLabels'
import { type PitchPipeSoundId } from '../audio/pitchPipeVoice'
import { type PianoSoundEngineId } from '../audio/pianoSamples'
import {
  DEFAULT_METRONOME_SOUND_ID,
  isMetronomeSoundId,
  type MetronomeSoundId,
} from '../audio/metronomeSamples'
import { loadDetectedInterest, type DetectedInterestLevel } from '../lib/tagRoll/detectedInterestPrefs'
import { loadDetectedLockLeadVoicing, loadSketchLockLeadVoicing } from '../lib/tagRoll/leadLockVoicingPrefs'
import { loadDetectedScoreTweaks } from '../lib/tagRoll/detectedScoreTweaksPrefs'
import { type DetectedScoreTweaks } from '../domain/arranging/detectedScoreTweaks'
import { resolveInitialUiScale } from '../lib/uiScale'
import { resolveInitialAppTheme, type AppTheme } from '../lib/theme'
import { resolveInitialEmbolden } from '../lib/embolden'
import {
  isZipExportQueueEnabled,
  preferredPinCountForLayout,
  type PrimaryNavLayouts,
} from '../lib/primaryNav'
import type { LibraryAudioPartsMode } from '../lib/audioParts'
import { type MixPanSetting } from '../audio/multiPartMix'
import {
  APPLY_DETUNE_GLOBAL_KEY,
  AUDIO_RECORDER_ENABLED_KEY,
  BROWSE_WELCOME_KEY,
  LIBRARY_PARTS_KEY,
  LOCAL_LIBRARY_ENABLED_KEY,
  OPTICAL_TRANSFER_ENABLED_KEY,
  OS_SHARE_TRANSFER_ENABLED_KEY,
  PRIMARY_NAV_DESKTOP_SIDEBAR_COLLAPSED_KEY,
  PRIMARY_NAV_DESKTOP_SIDEBAR_KEY,
  type PartSide,
  SING_MODE_KEY,
  SING_TOGETHER_ENABLED_KEY,
  SOLO_IN_FILE_KEY,
  TAG_ROLL_CELL_H_KEY,
  TAG_ROLL_CELL_W_KEY,
  TAG_ROLL_CHORDS_LANE_COLLAPSED_KEY,
  TAG_ROLL_CHORD_WALK_HEAR_KEY,
  TAG_ROLL_COACH_GUIDED_STEP_KEY,
  TAG_ROLL_COACH_LANE_COLLAPSED_KEY,
  TAG_ROLL_NOTE_ENTRY_DOCK_COLLAPSED_KEY,
  TAG_ROLL_CHORD_WALK_DOCK_COLLAPSED_KEY,
  TAG_ROLL_DECLARED_LANE_COLLAPSED_KEY,
  TAG_ROLL_DETECTED_LANE_COLLAPSED_KEY,
  TAG_ROLL_BETA_FEATURES_KEY,
  TAG_ROLL_ENABLED_KEY,
  TAG_ROLL_EXPRESSION_LANE_COLLAPSED_KEY,
  TAG_ROLL_LYRICS_LANE_COLLAPSED_KEY,
  TAG_ROLL_METRONOME_SOUND_KEY,
  TAG_ROLL_METRONOME_SAME_SAMPLE_KEY,
  TAG_ROLL_METRONOME_MEASURE_GAIN_KEY,
  TAG_ROLL_METRONOME_BEAT_GAIN_KEY,
  TAG_ROLL_OVERALL_VOLUME_DEFAULT,
  TAG_ROLL_OVERALL_VOLUME_KEY,
  TAG_ROLL_OVERALL_VOLUME_MAX,
  TAG_ROLL_METRONOME_VOLUME_DEFAULT,
  TAG_ROLL_METRONOME_VOLUME_KEY,
  TAG_ROLL_METRONOME_VOLUME_MAX,
  TAG_ROLL_MIX_NORMALIZE_KEY,
  TAG_ROLL_VOICING_RANGES_OPEN_KEY,
  TAG_ROLL_VOICING_RANGE_FILTER_KEY,
  WEBRTC_TRANSFER_ENABLED_KEY,
  DIGITAL_TUNER_ENABLED_KEY,
  loadBool,
  loadMixPanMap,
  loadMixSelectedMap,
  loadNumber,
  loadPartsMode,
  loadPathOptimizePrefs,
  loadPitchPipePrefs,
  loadPrimaryNavLayouts,
  loadSideMap,
  loadSoundfontFavoriteKeys,
  loadString,
  loadStringArray,
  migrateLegacyTagStudioLabsKeys,
} from './preferences/storage'
import { type StoreDeps } from './preferences/deps'
import { createMixAndUiActions } from './preferences/mixAndUi'
import { createPitchPipeActions } from './preferences/pitchPipeActions'
import { createLabsFlagActions } from './preferences/labsFlags'
import { createDigitalTunerActions } from './preferences/digitalTunerActions'
import { createTagRollChromeActions } from './preferences/tagRollChrome'
import { createOpticalRecorderActions } from './preferences/opticalRecorder'
import { createOpticalRecorderState } from './preferences/opticalRecorderState'
import { loadDigitalTunerPrefs } from '../lib/preferences/digitalTuner'

export type {
  PartSide,
  MixPanSetting,
  SheetFsPageMode,
  PitchPipePrefs,
  TagRollBottomLaneId,
  TagRollPathOptimizeTaste,
  TagRollPathOptimizePrefs,
} from './preferences/storage'
export {
  TAG_ROLL_OVERALL_VOLUME_DEFAULT,
  TAG_ROLL_OVERALL_VOLUME_MAX,
  TAG_ROLL_METRONOME_VOLUME_DEFAULT,
  TAG_ROLL_METRONOME_VOLUME_MAX,
  defaultPitchPipePrefs,
  parsePitchPipePrefs,
  loadPitchPipePrefs,
  savePitchPipePrefs,
  pitchPipePrefsSnapshot,
  applyPitchPipePrefsSnapshot,
  defaultPathOptimizePrefs,
  normalizeSheetFsPageMode,
} from './preferences/storage'
export const usePreferencesStore = defineStore('preferences', () => {
  migrateLegacyTagStudioLabsKeys()

  const initialPipe = loadPitchPipePrefs()
  const partSoloInFile = ref<Record<string, PartSide>>(loadSideMap(SOLO_IN_FILE_KEY))
  const partMixPan = ref<Record<string, MixPanSetting>>(loadMixPanMap())
  const partMixSelected = ref<Record<string, boolean>>(loadMixSelectedMap())
  /** Which learning-track parts to include in the full-library audio pack. */
  const libraryAudioPartsMode = ref<LibraryAudioPartsMode>(loadPartsMode())
  const libraryAudioParts = ref<string[]>(
    loadStringArray(LIBRARY_PARTS_KEY, ['lead']),
  )
  const pitchPipeRange = ref<PitchPipeRange>(initialPipe.range)
  const pitchPipeLayout = ref<PitchPipeLayout>(initialPipe.layout)
  const pitchPipeAHz = ref<PitchPipeAHz | null>(initialPipe.aHz)
  const pitchPipeDetuneCents = ref(initialPipe.detuneCents)
  const pitchPipeShowOctave = ref(initialPipe.showOctave)
  const pitchPipeSound = ref<PitchPipeSoundId>(initialPipe.sound)
  const pitchPipeGridScale = ref(initialPipe.gridScale)
  const pitchPipeShowFullKeyboard = ref(initialPipe.showFullKeyboard)
  const pitchPipePianoDefaultOctave = ref<PitchPipePianoDefaultOctave>(
    initialPipe.pianoDefaultOctave,
  )
  const pitchPipePianoEngine = ref<PianoSoundEngineId>(initialPipe.pianoEngine)
  const pitchPipePianoLockPosition = ref(initialPipe.pianoLockPosition)
  const pitchPipeShowPcKeyRange = ref(initialPipe.showPcKeyRange)
  const pitchPipeAttackSec = ref(initialPipe.attackSec)
  /** App-wide Display size (70–130%, step 5). */
  const uiScalePercent = ref(resolveInitialUiScale())
  /** App color theme (light / dark / high-contrast). */
  const appTheme = ref<AppTheme>(resolveInitialAppTheme())
  /** Slightly heavier text weight for low-vision reading. */
  const emboldenText = ref(resolveInitialEmbolden())
  /**
   * When true, pitch-pipe concert A / fine detune also applies to tag pay-the-key
   * (and any other app pitches that consult this preference).
   */
  const applyDetuneGlobally = ref(loadBool(APPLY_DETUNE_GLOBAL_KEY, false))
  /** When false, browse shows the one-time welcome / offline prompt. */
  const browseWelcomeDismissed = ref(loadBool(BROWSE_WELCOME_KEY, false))
  /**
   * When true, Browse/Recent/Favorites open tags into sheet fullscreen (`?fullscreen`).
   * When false, list taps open the normal tag page (default).
   */
  const singMode = ref(loadBool(SING_MODE_KEY, false))
  const {
    shareFullscreen,
    shareBarbershopTags,
    sheetFsPageMode,
    sheetPianoKeyScale,
    sheetPianoHeightPx,
    sheetInvert,
    sheetErode,
    recorderCapturePrefs,
    quickRecordPrefs,
    opticalTransferFrameBytes,
    opticalTransferAutoDensity,
    opticalTransferGridCodes,
    opticalTransferTxFps,
    opticalTransferDisplayScale,
    opticalTransferPreset,
    opticalTransferCameraDeviceId,
    pdfRasterCacheMaxMb,
  } = createOpticalRecorderState()
  /**
   * Optical transfer (More → Optical transfer). Always on; legacy Labs key forced on.
   */
  const opticalTransferEnabled = ref(true)
  /**
   * Labs: when true, Local Library (More → Local Library, /library routes) is available.
   * Existing on-device data is kept; the UI and routes stay hidden while off.
   */
  const localLibraryEnabled = ref(loadBool(LOCAL_LIBRARY_ENABLED_KEY, false))
  /**
   * Labs: when true, Wireless (WebRTC) transfer mode is available on Optical transfer.
   * Same Wi‑Fi / personal hotspot; no SingTags servers.
   */
  const webrtcTransferEnabled = ref(loadBool(WEBRTC_TRANSFER_ENABLED_KEY, false))
  /**
   * Digital Tuner (More → Digital Tuner, /tuner). Always on; legacy Labs key forced on.
   * Mic analysis stays on-device; rings clear on leave.
   */
  const digitalTunerEnabled = ref(true)
  /** Digital Tuner settings (no f0 history). */
  const digitalTunerPrefs = ref(loadDigitalTunerPrefs())
  /**
   * @deprecated OS Share / Quick Share / AirDrop removed from product surface.
   * Legacy key retained so old settings do not throw.
   */
  const osShareTransferEnabled = ref(false)
  /**
   * Audio Recorder (More → Recorder). Always on; legacy Labs key forced on.
   */
  const audioRecorderEnabled = ref(true)
  /**
   * Labs: when true, Sing Together (More → Sing Together, /matcher) is available.
   * Repertoire + QR correlation stay on-device.
   */
  const singTogetherEnabled = ref(loadBool(SING_TOGETHER_ENABLED_KEY, false))
  /**
   * Tag Studio (More → Tag Studio, /tag-studio). Always on; legacy Labs key forced on.
   * Coach / Key change / learning tips / Detected Tweaks use tagRollBetaFeaturesEnabled.
   */
  const tagRollEnabled = ref(true)
  /** Always mirrors Tag Studio — kept for callers that still check arrangingEnabled. */
  const arrangingEnabled = computed(() => tagRollEnabled.value)
  /** In-editor beta: Coach, Key change, learning help, Detected Tweaks. Default off. */
  const tagRollBetaFeaturesEnabled = ref(loadBool(TAG_ROLL_BETA_FEATURES_KEY, false))
  const tagRollCellW = ref(loadNumber(TAG_ROLL_CELL_W_KEY, 28))
  const tagRollCellH = ref(loadNumber(TAG_ROLL_CELL_H_KEY, 14))
  const tagRollMetronomeSound = ref<MetronomeSoundId>(
    (() => {
      const raw = loadString(TAG_ROLL_METRONOME_SOUND_KEY, DEFAULT_METRONOME_SOUND_ID)
      return isMetronomeSoundId(raw) ? raw : DEFAULT_METRONOME_SOUND_ID
    })(),
  )
  const tagRollMetronomeSameSample = ref(loadBool(TAG_ROLL_METRONOME_SAME_SAMPLE_KEY, false))
  const tagRollMetronomeMeasureGain = ref(
    Math.min(1, Math.max(0, loadNumber(TAG_ROLL_METRONOME_MEASURE_GAIN_KEY, 1))),
  )
  const tagRollMetronomeBeatGain = ref(
    Math.min(1, Math.max(0, loadNumber(TAG_ROLL_METRONOME_BEAT_GAIN_KEY, 1))),
  )
  const tagRollMetronomeVolume = ref(
    Math.min(
      TAG_ROLL_METRONOME_VOLUME_MAX,
      Math.max(0, loadNumber(TAG_ROLL_METRONOME_VOLUME_KEY, TAG_ROLL_METRONOME_VOLUME_DEFAULT)),
    ),
  )
  /** Mixer Overall Volume fader (persists across projects). */
  const tagRollOverallVolume = ref(
    Math.min(
      TAG_ROLL_OVERALL_VOLUME_MAX,
      Math.max(0, loadNumber(TAG_ROLL_OVERALL_VOLUME_KEY, TAG_ROLL_OVERALL_VOLUME_DEFAULT)),
    ),
  )
  /** Scale strip faders so the loudest audible music strip hits 100% before Overall Volume. */
  const tagRollMixNormalize = ref(loadBool(TAG_ROLL_MIX_NORMALIZE_KEY, true))
  /** Favorited SoundFont instruments (persists across projects). */
  const tagRollSoundfontFavorites = ref<string[]>(loadSoundfontFavoriteKeys())
  const tagRollExpressionLaneCollapsed = ref(
    loadBool(TAG_ROLL_EXPRESSION_LANE_COLLAPSED_KEY, true),
  )
  const tagRollCoachLaneCollapsed = ref(loadBool(TAG_ROLL_COACH_LANE_COLLAPSED_KEY, true))
  const tagRollNoteEntryDockCollapsed = ref(
    loadBool(TAG_ROLL_NOTE_ENTRY_DOCK_COLLAPSED_KEY, false),
  )
  const tagRollChordWalkDockCollapsed = ref(
    loadBool(TAG_ROLL_CHORD_WALK_DOCK_COLLAPSED_KEY, false),
  )
  /** Last Coach rail page (home | chords | check | polish). */
  const tagRollCoachGuidedStep = ref(
    loadString(TAG_ROLL_COACH_GUIDED_STEP_KEY, 'home') || 'home',
  )
  const tagRollChordWalkHear = ref(loadBool(TAG_ROLL_CHORD_WALK_HEAR_KEY, true))
  /** Piano-side ensemble Ranges strip (global arranging tool). */
  const tagRollVoicingRangesOpen = ref(loadBool(TAG_ROLL_VOICING_RANGES_OPEN_KEY, false))
  /** When on, Coach/Harmonize Suggest filters to part bands + max span. */
  const tagRollVoicingRangeFilter = ref(loadBool(TAG_ROLL_VOICING_RANGE_FILTER_KEY, false))
  /** Last Path Optimizer UI settings. */
  const tagRollPathOptimizePrefs = ref(loadPathOptimizePrefs())
  /** Chords lane (locked harmony map). Migrates legacy Declared collapse pref. */
  const tagRollChordsLaneCollapsed = ref(
    (() => {
      try {
        const next = localStorage.getItem(TAG_ROLL_CHORDS_LANE_COLLAPSED_KEY)
        if (next != null) return next === '1' || next === 'true'
        const legacy = localStorage.getItem(TAG_ROLL_DECLARED_LANE_COLLAPSED_KEY)
        if (legacy != null) return legacy === '1' || legacy === 'true'
      } catch {
        /* ignore */
      }
      return true
    })(),
  )
  const tagRollDetectedLaneCollapsed = ref(loadBool(TAG_ROLL_DETECTED_LANE_COLLAPSED_KEY, true))
  const tagRollLyricsLaneCollapsed = ref(loadBool(TAG_ROLL_LYRICS_LANE_COLLAPSED_KEY, true))
  /** Detected hole-fill aggressiveness (Basic / Mild / Bold). Default Mild. */
  const detectedInterest = ref<DetectedInterestLevel>(loadDetectedInterest('mild'))
  /** Detected scoring weight Tweaks (JSON). Default = shipped Mild/Bold table. */
  const detectedScoreTweaks = ref<DetectedScoreTweaks>(loadDetectedScoreTweaks())
  /**
   * Sketch audition: force melody into the lead slot of block-chord inversions.
   * Off → closed catalog inversions (synthetic lead). Default on.
   */
  const tagRollSketchLockLeadVoicing = ref(loadSketchLockLeadVoicing(true))
  /**
   * Detected audition: same Lead-lock as Sketch. Off → closed catalog inversions.
   * Default on.
   */
  const tagRollDetectedLockLeadVoicing = ref(loadDetectedLockLeadVoicing(true))
  /**
   * Per-chrome-mode nav layouts (topbar/bottom vs desktop sidebar).
   * Order, hides, and pin counts are independent so each mode can differ.
   */
  const primaryNavLayouts = ref<PrimaryNavLayouts>(loadPrimaryNavLayouts())
  /** Desktop: left sidebar chrome instead of top pin bar (mobile unchanged). */
  const primaryNavDesktopSidebar = ref(loadBool(PRIMARY_NAV_DESKTOP_SIDEBAR_KEY, false))
  /** Desktop sidebar collapsed to a narrow icon strip (persisted). */
  const primaryNavDesktopSidebarCollapsed = ref(
    loadBool(PRIMARY_NAV_DESKTOP_SIDEBAR_COLLAPSED_KEY, false),
  )
  /**
   * Zip exports stay available unless Downloads is hidden in *both* layouts.
   * Per-layout hide only removes the chrome link for that mode.
   */
  const zipExportsEnabled = computed(
    () =>
      isZipExportQueueEnabled(primaryNavLayouts.value.topbar.hidden) ||
      isZipExportQueueEnabled(primaryNavLayouts.value.sidebar.hidden),
  )
  /** Preferred pin count for the top/bottom bar layout. */
  const preferredPrimaryNavPinCount = computed(() =>
    preferredPinCountForLayout(primaryNavLayouts.value.topbar, 'topbar'),
  )
  /** Preferred pin count for the desktop sidebar (height-fit only; not capped at 12). */
  const preferredSidebarNavPinCount = computed(() =>
    preferredPinCountForLayout(primaryNavLayouts.value.sidebar, 'sidebar'),
  )
  const deps: StoreDeps = {
    initialPipe,
    partSoloInFile,
    partMixPan,
    partMixSelected,
    libraryAudioPartsMode,
    libraryAudioParts,
    pitchPipeRange,
    pitchPipeLayout,
    pitchPipeAHz,
    pitchPipeDetuneCents,
    pitchPipeShowOctave,
    pitchPipeSound,
    pitchPipeGridScale,
    pitchPipeShowFullKeyboard,
    pitchPipePianoDefaultOctave,
    pitchPipePianoEngine,
    pitchPipePianoLockPosition,
    pitchPipeShowPcKeyRange,
    pitchPipeAttackSec,
    uiScalePercent,
    appTheme,
    emboldenText,
    applyDetuneGlobally,
    browseWelcomeDismissed,
    singMode,
    shareFullscreen,
    shareBarbershopTags,
    sheetFsPageMode,
    sheetPianoKeyScale,
    sheetPianoHeightPx,
    sheetInvert,
    sheetErode,
    opticalTransferEnabled,
    localLibraryEnabled,
    webrtcTransferEnabled,
    digitalTunerEnabled,
    digitalTunerPrefs,
    osShareTransferEnabled,
    audioRecorderEnabled,
    singTogetherEnabled,
    tagRollEnabled,
    arrangingEnabled,
    tagRollBetaFeaturesEnabled,
    tagRollCellW,
    tagRollCellH,
    tagRollMetronomeSound,
    tagRollMetronomeSameSample,
    tagRollMetronomeMeasureGain,
    tagRollMetronomeBeatGain,
    tagRollMetronomeVolume,
    tagRollOverallVolume,
    tagRollMixNormalize,
    tagRollSoundfontFavorites,
    tagRollExpressionLaneCollapsed,
    tagRollCoachLaneCollapsed,
    tagRollNoteEntryDockCollapsed,
    tagRollChordWalkDockCollapsed,
    tagRollCoachGuidedStep,
    tagRollChordWalkHear,
    tagRollVoicingRangesOpen,
    tagRollVoicingRangeFilter,
    tagRollPathOptimizePrefs,
    tagRollChordsLaneCollapsed,
    tagRollDetectedLaneCollapsed,
    tagRollLyricsLaneCollapsed,
    detectedInterest,
    detectedScoreTweaks,
    tagRollSketchLockLeadVoicing,
    tagRollDetectedLockLeadVoicing,
    primaryNavLayouts,
    primaryNavDesktopSidebar,
    primaryNavDesktopSidebarCollapsed,
    preferredPrimaryNavPinCount,
    preferredSidebarNavPinCount,
    zipExportsEnabled,
    recorderCapturePrefs,
    quickRecordPrefs,
    opticalTransferFrameBytes,
    opticalTransferAutoDensity,
    opticalTransferGridCodes,
    opticalTransferTxFps,
    opticalTransferDisplayScale,
    opticalTransferPreset,
    opticalTransferCameraDeviceId,
    pdfRasterCacheMaxMb,
  }
  const mixAndUiActions = createMixAndUiActions(deps)
  const pitchPipeActions = createPitchPipeActions(deps)
  const labsFlagActions = createLabsFlagActions(deps)
  const digitalTunerActions = createDigitalTunerActions(deps)
  const tagRollChromeActions = createTagRollChromeActions(deps)
  const opticalRecorderActions = createOpticalRecorderActions(deps)
  mixAndUiActions.bindWatches()
  pitchPipeActions.bindWatches()
  labsFlagActions.bindWatches()
  digitalTunerActions.bindWatches()
  tagRollChromeActions.bindWatches()
  opticalRecorderActions.bindWatches()
  const {
    dismissBrowseWelcome,
    setLibraryAudioPartsMode,
    toggleLibraryAudioPart,
    getPartSoloInFile,
    setPartSoloInFile,
    getPartMixPan,
    setPartMixPan,
    getPartMixSelected,
    setPartMixSelected,
    selectedMixParts,
    setUiScalePercent,
    nudgeUiScale,
    resetUiScale,
    setAppTheme,
    resetAppTheme,
    setEmboldenText,
    setSingMode,
    setPitchPipeRange,
    setPitchPipeLayout,
    setPitchPipeShowOctave,
    setPitchPipeGridScale,
    nudgePitchPipeGridScale,
    setPitchPipeShowFullKeyboard,
    setPitchPipePianoDefaultOctave,
    setPitchPipePianoEngine,
    setPitchPipePianoLockPosition,
    setPitchPipeShowPcKeyRange,
    setPitchPipeAttackSec,
    setPitchPipeSound,
    setPitchPipeAHz,
    setPitchPipeDetuneCents,
    setPitchPipeConcertA,
    hydratePitchPipePrefs,
    globalPitchDetuneCents,
    setApplyDetuneGlobally,
    setOpticalTransferEnabled,
    setLocalLibraryEnabled,
    setWebrtcTransferEnabled,
    setDigitalTunerEnabled,
    setDigitalTunerPrefs,
    resetDigitalTunerPrefs,
    hydrateDigitalTunerPrefs,
    resolveTunerA4Hz,
    setOsShareTransferEnabled,
    setAudioRecorderEnabled,
    setSingTogetherEnabled,
    setTagRollEnabled,
    setArrangingEnabled,
    setTagRollBetaFeaturesEnabled,
    setTagRollCellSize,
    setTagRollMetronomeSound,
    setTagRollMetronomeSameSample,
    setTagRollMetronomeMeasureGain,
    setTagRollMetronomeBeatGain,
    setTagRollMetronomeVolume,
    setTagRollOverallVolume,
    setTagRollMixNormalize,
    toggleTagRollSoundfontFavorite,
    isTagRollSoundfontFavorite,
    setTagRollExpressionLaneCollapsed,
    setTagRollCoachLaneCollapsed,
    setTagRollNoteEntryDockCollapsed,
    setTagRollChordWalkDockCollapsed,
    setTagRollCoachGuidedStep,
    setTagRollChordWalkHear,
    setTagRollVoicingRangesOpen,
    toggleTagRollVoicingRangesOpen,
    setTagRollVoicingRangeFilter,
    setTagRollPathOptimizePrefs,
    setTagRollChordsLaneCollapsed,
    setTagRollDeclaredLaneCollapsed,
    setTagRollDetectedLaneCollapsed,
    setTagRollLyricsLaneCollapsed,
    setDetectedInterest,
    setTagRollSketchLockLeadVoicing,
    setTagRollDetectedLockLeadVoicing,
    setDetectedScoreTweaks,
    resetDetectedScoreTweaks,
    setTagRollLaneCollapsed,
    toggleTagRollLane,
    openTagRollBottomLane,
    setPrimaryNavOrder,
    movePrimaryNav,
    moveAvailablePrimaryNav,
    setPrimaryNavHidden,
    setPrimaryNavInMore,
    setPrimaryNavPinOverride,
    setPrimaryNavPinCount,
    nudgePrimaryNavPinCount,
    resetPrimaryNavOrder,
    setPrimaryNavDesktopSidebar,
    setPrimaryNavDesktopSidebarCollapsed,
    togglePrimaryNavDesktopSidebarCollapsed,
    setRecorderCapturePrefs,
    setQuickRecordPrefs,
    setShareFullscreen,
    setShareBarbershopTags,
    setSheetFsPageMode,
    setSheetPianoKeyScale,
    nudgeSheetPianoKeyScale,
    setSheetPianoHeightPx,
    setSheetInvert,
    setSheetErode,
    setOpticalTransferFrameBytes,
    setOpticalTransferAutoDensity,
    setOpticalTransferPreset,
    setOpticalTransferGridCodes,
    setOpticalTransferTxFps,
    setOpticalTransferDisplayScale,
    setOpticalTransferCameraDeviceId,
    setPdfRasterCacheMaxMb,
  } = {
    ...mixAndUiActions.actions,
    ...pitchPipeActions.actions,
    ...labsFlagActions.actions,
    ...digitalTunerActions.actions,
    ...tagRollChromeActions.actions,
    ...opticalRecorderActions.actions,
  }

  try {
    localStorage.setItem(OPTICAL_TRANSFER_ENABLED_KEY, '1')
    localStorage.setItem(AUDIO_RECORDER_ENABLED_KEY, '1')
    localStorage.setItem(DIGITAL_TUNER_ENABLED_KEY, '1')
    localStorage.setItem(TAG_ROLL_ENABLED_KEY, '1')
    localStorage.setItem(OS_SHARE_TRANSFER_ENABLED_KEY, '0')
  } catch {
    /* ignore */
  }

  return {
    partSoloInFile,
    partMixPan,
    partMixSelected,
    browseWelcomeDismissed,
    applyDetuneGlobally,
    singMode,
    shareFullscreen,
    shareBarbershopTags,
    sheetFsPageMode,
    sheetPianoKeyScale,
    sheetPianoHeightPx,
    sheetInvert,
    sheetErode,
    opticalTransferEnabled,
    localLibraryEnabled,
    webrtcTransferEnabled,
    digitalTunerEnabled,
    digitalTunerPrefs,
    osShareTransferEnabled,
    audioRecorderEnabled,
    singTogetherEnabled,
    tagRollEnabled,
    arrangingEnabled,
    tagRollBetaFeaturesEnabled,
    tagRollCellW,
    tagRollCellH,
    tagRollMetronomeSound,
    tagRollMetronomeSameSample,
    tagRollMetronomeMeasureGain,
    tagRollMetronomeBeatGain,
    tagRollMetronomeVolume,
    tagRollOverallVolume,
    tagRollMixNormalize,
    tagRollSoundfontFavorites,
    tagRollExpressionLaneCollapsed,
    tagRollCoachLaneCollapsed,
    tagRollNoteEntryDockCollapsed,
    tagRollChordWalkDockCollapsed,
    tagRollCoachGuidedStep,
    tagRollChordWalkHear,
    tagRollVoicingRangesOpen,
    tagRollVoicingRangeFilter,
    tagRollPathOptimizePrefs,
    tagRollChordsLaneCollapsed,
    /** @deprecated Prefer tagRollChordsLaneCollapsed */
    tagRollDeclaredLaneCollapsed: tagRollChordsLaneCollapsed,
    tagRollDetectedLaneCollapsed,
    tagRollLyricsLaneCollapsed,
    detectedInterest,
    detectedScoreTweaks,
    tagRollSketchLockLeadVoicing,
    tagRollDetectedLockLeadVoicing,
    primaryNavLayouts,
    primaryNavDesktopSidebar,
    primaryNavDesktopSidebarCollapsed,
    preferredPrimaryNavPinCount,
    preferredSidebarNavPinCount,
    zipExportsEnabled,
    recorderCapturePrefs,
    quickRecordPrefs,
    opticalTransferFrameBytes,
    opticalTransferAutoDensity,
    opticalTransferPreset,
    opticalTransferGridCodes,
    opticalTransferTxFps,
    opticalTransferDisplayScale,
    opticalTransferCameraDeviceId,
    pdfRasterCacheMaxMb,
    libraryAudioPartsMode,
    libraryAudioParts,
    pitchPipeRange,
    pitchPipeLayout,
    pitchPipeAHz,
    pitchPipeDetuneCents,
    pitchPipeShowOctave,
    pitchPipeSound,
    pitchPipeGridScale,
    pitchPipeShowFullKeyboard,
    pitchPipePianoDefaultOctave,
    pitchPipePianoEngine,
    pitchPipePianoLockPosition,
    pitchPipeShowPcKeyRange,
    pitchPipeAttackSec,
    uiScalePercent,
    appTheme,
    emboldenText,
    setLibraryAudioPartsMode,
    toggleLibraryAudioPart,
    dismissBrowseWelcome,
    setApplyDetuneGlobally,
    setSingMode,
    setOpticalTransferEnabled,
    setLocalLibraryEnabled,
    setWebrtcTransferEnabled,
    setDigitalTunerEnabled,
    setDigitalTunerPrefs,
    resetDigitalTunerPrefs,
    hydrateDigitalTunerPrefs,
    resolveTunerA4Hz,
    setOsShareTransferEnabled,
    setAudioRecorderEnabled,
    setSingTogetherEnabled,
    setTagRollEnabled,
    setArrangingEnabled,
    setTagRollBetaFeaturesEnabled,
    setTagRollCellSize,
    setTagRollMetronomeSound,
    setTagRollMetronomeSameSample,
    setTagRollMetronomeMeasureGain,
    setTagRollMetronomeBeatGain,
    setTagRollMetronomeVolume,
    setTagRollOverallVolume,
    setTagRollMixNormalize,
    toggleTagRollSoundfontFavorite,
    isTagRollSoundfontFavorite,
    setTagRollExpressionLaneCollapsed,
    setTagRollCoachLaneCollapsed,
    setTagRollNoteEntryDockCollapsed,
    setTagRollChordWalkDockCollapsed,
    setTagRollCoachGuidedStep,
    setTagRollChordWalkHear,
    setTagRollVoicingRangesOpen,
    toggleTagRollVoicingRangesOpen,
    setTagRollVoicingRangeFilter,
    setTagRollPathOptimizePrefs,
    setTagRollChordsLaneCollapsed,
    setTagRollDeclaredLaneCollapsed,
    setTagRollDetectedLaneCollapsed,
    setTagRollLyricsLaneCollapsed,
    setDetectedInterest,
    setDetectedScoreTweaks,
    resetDetectedScoreTweaks,
    setTagRollSketchLockLeadVoicing,
    setTagRollDetectedLockLeadVoicing,
    setTagRollLaneCollapsed,
    toggleTagRollLane,
    openTagRollBottomLane,
    setPrimaryNavOrder,
    movePrimaryNav,
    moveAvailablePrimaryNav,
    setPrimaryNavHidden,
    setPrimaryNavInMore,
    setPrimaryNavPinOverride,
    setPrimaryNavPinCount,
    nudgePrimaryNavPinCount,
    resetPrimaryNavOrder,
    setPrimaryNavDesktopSidebar,
    setPrimaryNavDesktopSidebarCollapsed,
    togglePrimaryNavDesktopSidebarCollapsed,
    setRecorderCapturePrefs,
    setQuickRecordPrefs,
    setShareFullscreen,
    setShareBarbershopTags,
    setSheetFsPageMode,
    setSheetPianoKeyScale,
    nudgeSheetPianoKeyScale,
    setSheetPianoHeightPx,
    setSheetInvert,
    setSheetErode,
    setOpticalTransferFrameBytes,
    setOpticalTransferAutoDensity,
    setOpticalTransferPreset,
    setOpticalTransferGridCodes,
    setOpticalTransferTxFps,
    setOpticalTransferDisplayScale,
    setOpticalTransferCameraDeviceId,
    setPdfRasterCacheMaxMb,
    globalPitchDetuneCents,
    getPartSoloInFile,
    setPartSoloInFile,
    getPartMixPan,
    setPartMixPan,
    getPartMixSelected,
    setPartMixSelected,
    selectedMixParts,
    setPitchPipeRange,
    setPitchPipeLayout,
    setPitchPipeShowOctave,
    setPitchPipeGridScale,
    nudgePitchPipeGridScale,
    setPitchPipeShowFullKeyboard,
    setPitchPipePianoDefaultOctave,
    setPitchPipePianoEngine,
    setPitchPipePianoLockPosition,
    setPitchPipeShowPcKeyRange,
    setPitchPipeAttackSec,
    setUiScalePercent,
    nudgeUiScale,
    resetUiScale,
    setAppTheme,
    resetAppTheme,
    setEmboldenText,
    setPitchPipeSound,
    setPitchPipeAHz,
    setPitchPipeDetuneCents,
    setPitchPipeConcertA,
    hydratePitchPipePrefs,
  }
})
