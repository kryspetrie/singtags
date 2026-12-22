/** Tag Roll chrome, lanes, nav, and detected-score preference actions. */

import { type StoreDeps } from './deps'

import { watch } from 'vue'

import { DEFAULT_METRONOME_SOUND_ID, isMetronomeSoundId } from '../../audio/metronomeSamples'

import { saveDetectedInterest, type DetectedInterestLevel } from '../../lib/tagRoll/detectedInterestPrefs'

import { saveDetectedLockLeadVoicing, saveSketchLockLeadVoicing } from '../../lib/tagRoll/leadLockVoicingPrefs'

import { normalizeVoicingProfile } from '../../domain/arranging/voicingProfile'

import { clearDetectedScoreTweaks, saveDetectedScoreTweaks } from '../../lib/tagRoll/detectedScoreTweaksPrefs'

import {
  DEFAULT_DETECTED_SCORE_TWEAKS,
  normalizeDetectedScoreTweaks,
  type DetectedScoreTweaks,
} from '../../domain/arranging/detectedScoreTweaks'

import {
  defaultPrimaryNavLayout,
  isPrimaryNavChromeToggleId,
  isPrimaryNavId,
  isPrimaryNavLab,
  moveAvailablePrimaryNavSlotId,
  movePrimaryNavSlotId,
  normalizePrimaryNavLayout,
  normalizePrimaryNavPinCount,
  normalizePrimaryNavSlotHidden,
  normalizePrimaryNavSlotOrder,
  PRIMARY_NAV_PIN_COUNT,
  type PrimaryNavChromeMode,
  type PrimaryNavGates,
  type PrimaryNavSlotId,
} from '../../lib/primaryNav'

import {
  PRIMARY_NAV_DESKTOP_SIDEBAR_COLLAPSED_KEY,
  PRIMARY_NAV_DESKTOP_SIDEBAR_KEY,
  PRIMARY_NAV_LAYOUTS_KEY,
  TAG_ROLL_CELL_H_KEY,
  TAG_ROLL_CELL_W_KEY,
  TAG_ROLL_CHORDS_LANE_COLLAPSED_KEY,
  TAG_ROLL_CHORD_WALK_HEAR_KEY,
  TAG_ROLL_COACH_GUIDED_STEP_KEY,
  TAG_ROLL_COACH_LANE_COLLAPSED_KEY,
  TAG_ROLL_NOTE_ENTRY_DOCK_COLLAPSED_KEY,
  TAG_ROLL_CHORD_WALK_DOCK_COLLAPSED_KEY,
  TAG_ROLL_DETECTED_LANE_COLLAPSED_KEY,
  TAG_ROLL_EXPRESSION_LANE_COLLAPSED_KEY,
  TAG_ROLL_BETA_FEATURES_KEY,
  TAG_ROLL_LYRICS_LANE_COLLAPSED_KEY,
  TAG_ROLL_OVERALL_VOLUME_KEY,
  TAG_ROLL_OVERALL_VOLUME_MAX,
  TAG_ROLL_METRONOME_SOUND_KEY,
  TAG_ROLL_METRONOME_SAME_SAMPLE_KEY,
  TAG_ROLL_METRONOME_MEASURE_GAIN_KEY,
  TAG_ROLL_METRONOME_BEAT_GAIN_KEY,
  TAG_ROLL_METRONOME_VOLUME_KEY,
  TAG_ROLL_METRONOME_VOLUME_MAX,
  TAG_ROLL_MIX_NORMALIZE_KEY,
  TAG_ROLL_PATH_OPTIMIZE_PREFS_KEY,
  TAG_ROLL_SOUNDFONT_FAVORITES_KEY,
  TAG_ROLL_VOICING_RANGES_OPEN_KEY,
  TAG_ROLL_VOICING_RANGE_FILTER_KEY,
  type TagRollBottomLaneId,
  type TagRollPathOptimizePrefs,
  type TagRollPathOptimizeTaste,
  loadPathOptimizePrefs,
} from './storage'

export function createTagRollChromeActions(deps: StoreDeps) {

  const detectedInterest = deps.detectedInterest
  const detectedScoreTweaks = deps.detectedScoreTweaks
  const primaryNavDesktopSidebar = deps.primaryNavDesktopSidebar
  const primaryNavDesktopSidebarCollapsed = deps.primaryNavDesktopSidebarCollapsed
  const primaryNavLayouts = deps.primaryNavLayouts
  const tagRollBetaFeaturesEnabled = deps.tagRollBetaFeaturesEnabled
  const tagRollCellH = deps.tagRollCellH
  const tagRollCellW = deps.tagRollCellW
  const tagRollChordWalkHear = deps.tagRollChordWalkHear
  const tagRollChordsLaneCollapsed = deps.tagRollChordsLaneCollapsed
  const tagRollCoachGuidedStep = deps.tagRollCoachGuidedStep
  const tagRollCoachLaneCollapsed = deps.tagRollCoachLaneCollapsed
  const tagRollNoteEntryDockCollapsed = deps.tagRollNoteEntryDockCollapsed
  const tagRollChordWalkDockCollapsed = deps.tagRollChordWalkDockCollapsed
  const tagRollDetectedLaneCollapsed = deps.tagRollDetectedLaneCollapsed
  const tagRollDetectedLockLeadVoicing = deps.tagRollDetectedLockLeadVoicing
  const tagRollExpressionLaneCollapsed = deps.tagRollExpressionLaneCollapsed
  const tagRollLyricsLaneCollapsed = deps.tagRollLyricsLaneCollapsed
  const tagRollMetronomeSound = deps.tagRollMetronomeSound
  const tagRollMetronomeSameSample = deps.tagRollMetronomeSameSample
  const tagRollMetronomeMeasureGain = deps.tagRollMetronomeMeasureGain
  const tagRollMetronomeBeatGain = deps.tagRollMetronomeBeatGain
  const tagRollMetronomeVolume = deps.tagRollMetronomeVolume
  const tagRollOverallVolume = deps.tagRollOverallVolume
  const tagRollMixNormalize = deps.tagRollMixNormalize
  const tagRollPathOptimizePrefs = deps.tagRollPathOptimizePrefs
  const tagRollSketchLockLeadVoicing = deps.tagRollSketchLockLeadVoicing
  const tagRollSoundfontFavorites = deps.tagRollSoundfontFavorites
  const tagRollVoicingRangeFilter = deps.tagRollVoicingRangeFilter
  const tagRollVoicingRangesOpen = deps.tagRollVoicingRangesOpen

  /** Coach, Key change, learning tips, Detected Tweaks. */
  function setTagRollBetaFeaturesEnabled(on: boolean): void {
    tagRollBetaFeaturesEnabled.value = !!on
  }

  /** Remember last Tag Roll cell size for new projects. */
  function setTagRollCellSize(cellW: number, cellH: number): void {
    tagRollCellW.value = cellW
    tagRollCellH.value = cellH
  }

  /** Tag Studio metronome click sample pair (persists across projects). */
  function setTagRollMetronomeSound(id: string): void {
    tagRollMetronomeSound.value = isMetronomeSoundId(id) ? id : DEFAULT_METRONOME_SOUND_ID
  }

  /** Use the measure click sample on every beat. */
  function setTagRollMetronomeSameSample(on: boolean): void {
    tagRollMetronomeSameSample.value = !!on
  }

  function clampClickGain(v: number): number {
    return Math.min(1, Math.max(0, v))
  }

  /** Relative volume of the measure downbeat click (0–1). */
  function setTagRollMetronomeMeasureGain(v: number): void {
    if (!Number.isFinite(v)) return
    tagRollMetronomeMeasureGain.value = clampClickGain(v)
  }

  /** Relative volume of non-downbeat clicks (0–1). */
  function setTagRollMetronomeBeatGain(v: number): void {
    if (!Number.isFinite(v)) return
    tagRollMetronomeBeatGain.value = clampClickGain(v)
  }

  /** Tag Studio metronome click volume (0–2, persists across projects). */
  function setTagRollMetronomeVolume(v: number): void {
    if (!Number.isFinite(v)) return
    tagRollMetronomeVolume.value = Math.min(
      TAG_ROLL_METRONOME_VOLUME_MAX,
      Math.max(0, v),
    )
  }

  /** Mixer Overall Volume fader (0–2, persists across projects). */
  function setTagRollOverallVolume(v: number): void {
    if (!Number.isFinite(v)) return
    tagRollOverallVolume.value = Math.min(TAG_ROLL_OVERALL_VOLUME_MAX, Math.max(0, v))
  }

  /** When on, strip faders are relative — loudest audible music strip hits 100% before Overall Volume. */
  function setTagRollMixNormalize(on: boolean): void {
    tagRollMixNormalize.value = !!on
  }

  /** Toggle a SoundFont instrument favorite key (`soundfontId|msb:lsb:program`). */
  function toggleTagRollSoundfontFavorite(key: string): void {
    const k = key.trim().slice(0, 96)
    if (!/^[a-z0-9-]+\|\d{1,3}:\d{1,3}:\d{1,3}$/i.test(k)) return
    const cur = tagRollSoundfontFavorites.value
    if (cur.includes(k)) {
      tagRollSoundfontFavorites.value = cur.filter((x: any) => x !== k)
      return
    }
    tagRollSoundfontFavorites.value = [k, ...cur].slice(0, 64)
  }

  function isTagRollSoundfontFavorite(key: string): boolean {
    return tagRollSoundfontFavorites.value.includes(key)
  }

  /** Collapse the Tag Studio expression (Mods) lane chrome. */
  function setTagRollExpressionLaneCollapsed(on: boolean): void {
    tagRollExpressionLaneCollapsed.value = !!on
    localStorage.setItem(TAG_ROLL_EXPRESSION_LANE_COLLAPSED_KEY, on ? '1' : '0')
  }

  function setTagRollCoachLaneCollapsed(on: boolean): void {
    tagRollCoachLaneCollapsed.value = !!on
    localStorage.setItem(TAG_ROLL_COACH_LANE_COLLAPSED_KEY, on ? '1' : '0')
  }

  function setTagRollNoteEntryDockCollapsed(on: boolean): void {
    tagRollNoteEntryDockCollapsed.value = !!on
    localStorage.setItem(TAG_ROLL_NOTE_ENTRY_DOCK_COLLAPSED_KEY, on ? '1' : '0')
  }

  function setTagRollChordWalkDockCollapsed(on: boolean): void {
    tagRollChordWalkDockCollapsed.value = !!on
    localStorage.setItem(TAG_ROLL_CHORD_WALK_DOCK_COLLAPSED_KEY, on ? '1' : '0')
  }

  /** Remember the last Coach step rail page across sessions. */
  function setTagRollCoachGuidedStep(step: string): void {
    const id = String(step || 'home')
    tagRollCoachGuidedStep.value = id
    localStorage.setItem(TAG_ROLL_COACH_GUIDED_STEP_KEY, id)
  }

  function setTagRollChordWalkHear(on: boolean): void {
    tagRollChordWalkHear.value = !!on
    localStorage.setItem(TAG_ROLL_CHORD_WALK_HEAR_KEY, on ? '1' : '0')
  }

  function setTagRollVoicingRangesOpen(on: boolean): void {
    tagRollVoicingRangesOpen.value = !!on
    localStorage.setItem(TAG_ROLL_VOICING_RANGES_OPEN_KEY, on ? '1' : '0')
  }

  function toggleTagRollVoicingRangesOpen(): void {
    setTagRollVoicingRangesOpen(!tagRollVoicingRangesOpen.value)
  }

  function setTagRollVoicingRangeFilter(on: boolean): void {
    tagRollVoicingRangeFilter.value = !!on
    localStorage.setItem(TAG_ROLL_VOICING_RANGE_FILTER_KEY, on ? '1' : '0')
  }

  function setTagRollPathOptimizePrefs(patch: Partial<TagRollPathOptimizePrefs>): void {
    const next = { ...tagRollPathOptimizePrefs.value, ...patch }
    const normalized = loadPathOptimizePrefs()
    // Re-normalize through the same clamps by round-tripping JSON shape.
    const mode =
      next.mode === 'fill' ||
      next.mode === 'revoice' ||
      next.mode === 'rechord' ||
      next.mode === 'full'
        ? next.mode
        : normalized.mode
    const cadenceBias =
      next.cadenceBias === 'off' ||
      next.cadenceBias === 'moderate' ||
      next.cadenceBias === 'strong'
        ? next.cadenceBias
        : normalized.cadenceBias
    const taste: TagRollPathOptimizeTaste =
      next.taste === 'circle' || next.taste === 'busy' || next.taste === 'classic'
        ? next.taste
        : normalized.taste
    const risk =
      typeof next.risk === 'number' && Number.isFinite(next.risk)
        ? Math.min(1, Math.max(0, next.risk))
        : typeof next.voiceLeading === 'number' && Number.isFinite(next.voiceLeading)
          ? Math.min(1, Math.max(0, 1 - next.voiceLeading))
          : 0.3
    const maxPasses = Math.min(500, Math.max(1, Math.round(Number(next.maxPasses) || 12)))
    const stopEarly = next.stopEarly !== false
    const allowWorsen = next.allowWorsen === true
    const voicingProfile = normalizeVoicingProfile(
      next.voicingProfile ?? normalized.voicingProfile,
    )
    tagRollPathOptimizePrefs.value = {
      mode,
      risk,
      cadenceBias,
      taste,
      maxPasses,
      stopEarly,
      allowWorsen,
      voicingProfile,
    }
    localStorage.setItem(
      TAG_ROLL_PATH_OPTIMIZE_PREFS_KEY,
      JSON.stringify(tagRollPathOptimizePrefs.value),
    )
  }

  function setTagRollChordsLaneCollapsed(on: boolean): void {
    tagRollChordsLaneCollapsed.value = !!on
    localStorage.setItem(TAG_ROLL_CHORDS_LANE_COLLAPSED_KEY, on ? '1' : '0')
  }

  /** @deprecated Prefer setTagRollChordsLaneCollapsed */
  function setTagRollDeclaredLaneCollapsed(on: boolean): void {
    setTagRollChordsLaneCollapsed(on)
  }

  function setTagRollDetectedLaneCollapsed(on: boolean): void {
    tagRollDetectedLaneCollapsed.value = !!on
    localStorage.setItem(TAG_ROLL_DETECTED_LANE_COLLAPSED_KEY, on ? '1' : '0')
  }

  function setTagRollLyricsLaneCollapsed(on: boolean): void {
    tagRollLyricsLaneCollapsed.value = !!on
    localStorage.setItem(TAG_ROLL_LYRICS_LANE_COLLAPSED_KEY, on ? '1' : '0')
  }

  /** Detected interest: Basic (today) / Mild (V7, ii7→V, held cadences) / Bold (+V7/V, Dom9). */
  function setDetectedInterest(level: DetectedInterestLevel): void {
    detectedInterest.value = level
    saveDetectedInterest(level)
  }

  function setTagRollSketchLockLeadVoicing(on: boolean): void {
    tagRollSketchLockLeadVoicing.value = !!on
    saveSketchLockLeadVoicing(!!on)
  }

  function setTagRollDetectedLockLeadVoicing(on: boolean): void {
    tagRollDetectedLockLeadVoicing.value = !!on
    saveDetectedLockLeadVoicing(!!on)
  }

  /** Apply Detected scoring Tweaks (normalizes unknown keys). */
  function setDetectedScoreTweaks(raw: DetectedScoreTweaks | Record<string, unknown>): void {
    const next = normalizeDetectedScoreTweaks(raw)
    detectedScoreTweaks.value = next
    saveDetectedScoreTweaks(next)
  }

  /** Restore shipped Detected scoring weights. */
  function resetDetectedScoreTweaks(): void {
    detectedScoreTweaks.value = {
      ...DEFAULT_DETECTED_SCORE_TWEAKS,
      mild: { ...DEFAULT_DETECTED_SCORE_TWEAKS.mild },
      bold: { ...DEFAULT_DETECTED_SCORE_TWEAKS.bold },
      held: { ...DEFAULT_DETECTED_SCORE_TWEAKS.held },
    }
    clearDetectedScoreTweaks()
  }

  /** Independently open/collapse a bottom lane (lanes may stack). */
  function setTagRollLaneCollapsed(lane: TagRollBottomLaneId, collapsed: boolean): void {
    const on = !!collapsed
    if (lane === 'mods') setTagRollExpressionLaneCollapsed(on)
    else if (lane === 'coach') setTagRollCoachLaneCollapsed(on)
    else if (lane === 'chords') setTagRollChordsLaneCollapsed(on)
    else if (lane === 'lyrics') setTagRollLyricsLaneCollapsed(on)
    else setTagRollDetectedLaneCollapsed(on)
  }

  function toggleTagRollLane(lane: TagRollBottomLaneId): void {
    if (lane === 'mods') setTagRollExpressionLaneCollapsed(!tagRollExpressionLaneCollapsed.value)
    else if (lane === 'coach') setTagRollCoachLaneCollapsed(!tagRollCoachLaneCollapsed.value)
    else if (lane === 'chords') setTagRollChordsLaneCollapsed(!tagRollChordsLaneCollapsed.value)
    else if (lane === 'lyrics') setTagRollLyricsLaneCollapsed(!tagRollLyricsLaneCollapsed.value)
    else setTagRollDetectedLaneCollapsed(!tagRollDetectedLaneCollapsed.value)
  }

  /**
   * @deprecated Prefer setTagRollLaneCollapsed / toggleTagRollLane (independent stacking).
   * Kept so existing open-coach call sites still expand Coach without closing others.
   */
  function openTagRollBottomLane(which: 'mods' | 'coach' | null): void {
    if (which === 'mods') setTagRollExpressionLaneCollapsed(false)
    else if (which === 'coach') setTagRollCoachLaneCollapsed(false)
    else {
      setTagRollExpressionLaneCollapsed(true)
      setTagRollCoachLaneCollapsed(true)
    }
  }

  function patchNavLayout(
    mode: PrimaryNavChromeMode,
    patch: Partial<{
      order: PrimaryNavSlotId[]
      hidden: PrimaryNavSlotId[]
      inMore: PrimaryNavSlotId[]
      pinOverride: boolean
      pinCount: number
    }>,
  ): void {
    const cur = primaryNavLayouts.value[mode]
    primaryNavLayouts.value = {
      ...primaryNavLayouts.value,
      [mode]: normalizePrimaryNavLayout({ ...cur, ...patch }, mode),
    }
  }

  /** Replace order for one chrome layout. */
  function setPrimaryNavOrder(
    mode: PrimaryNavChromeMode,
    order: readonly PrimaryNavSlotId[],
  ): void {
    patchNavLayout(mode, { order: normalizePrimaryNavSlotOrder(order, mode) })
  }

  /** Move one slot within a chrome layout order. */
  function movePrimaryNav(
    mode: PrimaryNavChromeMode,
    id: PrimaryNavSlotId,
    toIndex: number,
  ): void {
    patchNavLayout(mode, {
      order: movePrimaryNavSlotId(primaryNavLayouts.value[mode].order, id, toIndex, mode),
    })
  }

  /** Move among currently available slots (Settings reorder UI). */
  function moveAvailablePrimaryNav(
    mode: PrimaryNavChromeMode,
    id: PrimaryNavSlotId,
    toAvailableIndex: number,
    gates: PrimaryNavGates,
  ): void {
    const layout = primaryNavLayouts.value[mode]
    patchNavLayout(mode, {
      order: moveAvailablePrimaryNavSlotId(
        layout.order,
        id,
        toAvailableIndex,
        gates,
        layout.hidden,
        mode,
      ),
    })
  }

  /** Hide or show a slot in one chrome layout (Labs pages use feature flags). */
  function setPrimaryNavHidden(
    mode: PrimaryNavChromeMode,
    id: PrimaryNavSlotId,
    hide: boolean,
  ): void {
    if (isPrimaryNavId(id) && isPrimaryNavLab(id)) return
    if (isPrimaryNavChromeToggleId(id) && mode !== 'sidebar') return
    const next = new Set(normalizePrimaryNavSlotHidden(primaryNavLayouts.value[mode].hidden, mode))
    if (hide) next.add(id)
    else next.delete(id)
    patchNavLayout(mode, { hidden: normalizePrimaryNavSlotHidden([...next], mode) })
  }

  /** Sidebar: prefer More vs the rail for one slot (ignored for top/bottom bars). */
  function setPrimaryNavInMore(
    mode: PrimaryNavChromeMode,
    id: PrimaryNavSlotId,
    inMore: boolean,
  ): void {
    if (mode !== 'sidebar') return
    const next = new Set<PrimaryNavSlotId>(primaryNavLayouts.value.sidebar.inMore)
    if (inMore) next.add(id)
    else next.delete(id)
    patchNavLayout('sidebar', { inMore: Array.from(next) })
  }

  function setPrimaryNavPinOverride(mode: PrimaryNavChromeMode, on: boolean): void {
    const layout = primaryNavLayouts.value[mode]
    patchNavLayout(mode, {
      pinOverride: on,
      pinCount:
        on && layout.pinCount < PRIMARY_NAV_PIN_COUNT ? PRIMARY_NAV_PIN_COUNT : layout.pinCount,
    })
  }

  function setPrimaryNavPinCount(mode: PrimaryNavChromeMode, count: number): void {
    patchNavLayout(mode, { pinCount: normalizePrimaryNavPinCount(count) })
  }

  function nudgePrimaryNavPinCount(mode: PrimaryNavChromeMode, delta: number): void {
    setPrimaryNavPinCount(
      mode,
      primaryNavLayouts.value[mode].pinCount + delta,
    )
  }

  /** Restore defaults for one chrome layout. */
  function resetPrimaryNavOrder(mode: PrimaryNavChromeMode): void {
    patchNavLayout(mode, defaultPrimaryNavLayout(mode))
  }

  /** Desktop: use a persistent left sidebar instead of the top pin bar. */
  function setPrimaryNavDesktopSidebar(on: boolean): void {
    primaryNavDesktopSidebar.value = on
  }

  /** Collapse the desktop sidebar to a narrow icon strip. */
  function setPrimaryNavDesktopSidebarCollapsed(on: boolean): void {
    primaryNavDesktopSidebarCollapsed.value = on
  }

  function togglePrimaryNavDesktopSidebarCollapsed(): void {
    primaryNavDesktopSidebarCollapsed.value = !primaryNavDesktopSidebarCollapsed.value
  }

  const actions = {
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
  }
  Object.assign(deps, actions)

  function bindWatches(): void {

    watch(
      tagRollBetaFeaturesEnabled,
      (v) => {
        try {
          localStorage.setItem(TAG_ROLL_BETA_FEATURES_KEY, v ? '1' : '0')
        } catch {
          /* ignore */
        }
      },
      { flush: 'sync' },
    )

    watch(
      tagRollCellW,
      (v) => {
        try {
          localStorage.setItem(TAG_ROLL_CELL_W_KEY, String(v))
        } catch {
          /* ignore */
        }
      },
      { flush: 'sync' },
    )

    watch(
      tagRollCellH,
      (v) => {
        try {
          localStorage.setItem(TAG_ROLL_CELL_H_KEY, String(v))
        } catch {
          /* ignore */
        }
      },
      { flush: 'sync' },
    )

    watch(
      tagRollMetronomeSound,
      (v) => {
        try {
          localStorage.setItem(TAG_ROLL_METRONOME_SOUND_KEY, v)
        } catch {
          /* ignore */
        }
      },
      { flush: 'sync' },
    )

    watch(
      tagRollMetronomeSameSample,
      (v) => {
        try {
          localStorage.setItem(TAG_ROLL_METRONOME_SAME_SAMPLE_KEY, v ? '1' : '0')
        } catch {
          /* ignore */
        }
      },
      { flush: 'sync' },
    )

    watch(
      tagRollMetronomeMeasureGain,
      (v) => {
        try {
          localStorage.setItem(TAG_ROLL_METRONOME_MEASURE_GAIN_KEY, String(v))
        } catch {
          /* ignore */
        }
      },
      { flush: 'sync' },
    )

    watch(
      tagRollMetronomeBeatGain,
      (v) => {
        try {
          localStorage.setItem(TAG_ROLL_METRONOME_BEAT_GAIN_KEY, String(v))
        } catch {
          /* ignore */
        }
      },
      { flush: 'sync' },
    )

    watch(
      tagRollMetronomeVolume,
      (v) => {
        try {
          localStorage.setItem(TAG_ROLL_METRONOME_VOLUME_KEY, String(v))
        } catch {
          /* ignore */
        }
      },
      { flush: 'sync' },
    )

    watch(
      tagRollOverallVolume,
      (v) => {
        try {
          localStorage.setItem(TAG_ROLL_OVERALL_VOLUME_KEY, String(v))
        } catch {
          /* ignore */
        }
      },
      { flush: 'sync' },
    )

    watch(
      tagRollMixNormalize,
      (v) => {
        try {
          localStorage.setItem(TAG_ROLL_MIX_NORMALIZE_KEY, v ? '1' : '0')
        } catch {
          /* ignore */
        }
      },
      { flush: 'sync' },
    )

    watch(
      tagRollSoundfontFavorites,
      (v) => {
        try {
          localStorage.setItem(TAG_ROLL_SOUNDFONT_FAVORITES_KEY, JSON.stringify(v))
        } catch {
          /* ignore */
        }
      },
      { deep: true, flush: 'sync' },
    )

    watch(
      tagRollExpressionLaneCollapsed,
      (v) => {
        try {
          localStorage.setItem(TAG_ROLL_EXPRESSION_LANE_COLLAPSED_KEY, v ? '1' : '0')
        } catch {
          /* ignore */
        }
      },
      { flush: 'sync' },
    )

    watch(
      primaryNavLayouts,
      (v) => {
        try {
          localStorage.setItem(PRIMARY_NAV_LAYOUTS_KEY, JSON.stringify(v))
        } catch {
          /* ignore */
        }
      },
      { flush: 'sync', deep: true },
    )

    watch(
      primaryNavDesktopSidebar,
      (v) => {
        try {
          localStorage.setItem(PRIMARY_NAV_DESKTOP_SIDEBAR_KEY, v ? '1' : '0')
        } catch {
          /* ignore */
        }
      },
      { flush: 'sync' },
    )

    watch(
      primaryNavDesktopSidebarCollapsed,
      (v) => {
        try {
          localStorage.setItem(PRIMARY_NAV_DESKTOP_SIDEBAR_COLLAPSED_KEY, v ? '1' : '0')
        } catch {
          /* ignore */
        }
      },
      { flush: 'sync' },
    )
  }

  return { actions, bindWatches }

}
