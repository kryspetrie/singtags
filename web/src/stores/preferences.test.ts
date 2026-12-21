/**
 * @vitest-environment happy-dom
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { PRIMARY_NAV_PIN_COUNT, PRIMARY_NAV_PIN_COUNT_MAX } from '../lib/primaryNav'
import { TAG_ROLL_METRONOME_VOLUME_MAX, usePreferencesStore } from './preferences'

describe('preferences store', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('defaults part solo-in-file and mix pan to left and persists', () => {
    const prefs = usePreferencesStore()
    expect(prefs.getPartSoloInFile('lead')).toBe('left')
    expect(prefs.getPartMixPan('bari')).toEqual({ mode: 'left', value: -1 })
    prefs.setPartSoloInFile('lead', 'right')
    prefs.setPartMixPan('bari', 'right')
    expect(JSON.parse(localStorage.getItem('singtags.partSoloInFile.v1')!)).toEqual({
      lead: 'right',
    })
    expect(JSON.parse(localStorage.getItem('singtags.partMixPan.v2')!)).toEqual({
      bari: { mode: 'right', value: 1 },
    })
    setActivePinia(createPinia())
    const again = usePreferencesStore()
    expect(again.getPartSoloInFile('lead')).toBe('right')
    expect(again.getPartMixPan('bari')).toEqual({ mode: 'right', value: 1 })
  })

  it('migrates v1 mix pan strings into v2 settings', () => {
    localStorage.setItem('singtags.partMixPan.v1', JSON.stringify({ lead: 'right', bari: 'left' }))
    const prefs = usePreferencesStore()
    expect(prefs.getPartMixPan('lead')).toEqual({ mode: 'right', value: 1 })
    expect(prefs.getPartMixPan('bari')).toEqual({ mode: 'left', value: -1 })
    prefs.setPartMixPan('bass', { mode: 'custom', value: 0.25 })
    expect(JSON.parse(localStorage.getItem('singtags.partMixPan.v2')!).bass).toEqual({
      mode: 'custom',
      value: 0.25,
    })
    expect(localStorage.getItem('singtags.partMixPan.v1')).toBeNull()
  })

  it('persists custom mix part selection', () => {
    const prefs = usePreferencesStore()
    expect(prefs.getPartMixSelected('lead')).toBe(false)
    prefs.setPartMixSelected('lead', true)
    prefs.setPartMixSelected('bari', true)
    expect(prefs.selectedMixParts(['tenor', 'lead', 'bari', 'bass'])).toEqual(['lead', 'bari'])
    expect(JSON.parse(localStorage.getItem('singtags.partMixSelected.v1')!)).toEqual({
      lead: true,
      bari: true,
    })
  })

  it('persists browse welcome dismissal', () => {
    const prefs = usePreferencesStore()
    expect(prefs.browseWelcomeDismissed).toBe(false)
    prefs.dismissBrowseWelcome()
    expect(prefs.browseWelcomeDismissed).toBe(true)
    expect(localStorage.getItem('singtags.browseWelcomeDismissed.v1')).toBe('1')
  })

  it('defaults library audio pack to all voice parts', () => {
    const prefs = usePreferencesStore()
    expect(prefs.libraryAudioPartsMode).toBe('all')
  })

  it('persists pitch pipe layout, range, concert A, and detune cents', () => {
    const prefs = usePreferencesStore()
    prefs.setPitchPipeLayout('piano')
    prefs.setPitchPipeRange('e3-e4')
    prefs.setPitchPipeConcertA(432)
    expect(JSON.parse(localStorage.getItem('singtags.pitchPipe.v1')!)).toEqual({
      range: 'e3-e4',
      layout: 'piano',
      aHz: 432,
      detuneCents: -32,
      showOctave: false,
      sound: 'mellow',
      gridScale: 100,
      showFullKeyboard: false,
      pianoDefaultOctave: 4,
      pianoEngine: 'synth',
      pianoLockPosition: false,
      showPcKeyRange: true,
      attackSec: 0.25,
    })
    prefs.setPitchPipeDetuneCents(-7, { clearConcertA: true })
    expect(JSON.parse(localStorage.getItem('singtags.pitchPipe.v1')!)).toEqual({
      range: 'e3-e4',
      layout: 'piano',
      aHz: null,
      detuneCents: -7,
      showOctave: false,
      sound: 'mellow',
      gridScale: 100,
      showFullKeyboard: false,
      pianoDefaultOctave: 4,
      pianoEngine: 'synth',
      pianoLockPosition: false,
      showPcKeyRange: true,
      attackSec: 0.25,
    })
    setActivePinia(createPinia())
    const again = usePreferencesStore()
    expect(again.pitchPipeLayout).toBe('piano')
    expect(again.pitchPipeRange).toBe('e3-e4')
    expect(again.pitchPipeAHz).toBeNull()
    expect(again.pitchPipeDetuneCents).toBe(-7)
    expect(again.pitchPipeShowOctave).toBe(false)
    expect(again.pitchPipeSound).toBe('mellow')
    expect(again.pitchPipeGridScale).toBe(100)
    expect(again.pitchPipeShowFullKeyboard).toBe(false)
    again.setPitchPipeShowOctave(true)
    expect(JSON.parse(localStorage.getItem('singtags.pitchPipe.v1')!).showOctave).toBe(true)
    again.setPitchPipeSound('bright')
    expect(JSON.parse(localStorage.getItem('singtags.pitchPipe.v1')!).sound).toBe('bright')
    again.nudgePitchPipeGridScale(-10)
    expect(again.pitchPipeGridScale).toBe(90)
    again.setPitchPipeShowFullKeyboard(true)
    expect(JSON.parse(localStorage.getItem('singtags.pitchPipe.v1')!).showFullKeyboard).toBe(true)
    again.setPitchPipePianoLockPosition(true)
    expect(JSON.parse(localStorage.getItem('singtags.pitchPipe.v1')!).pianoLockPosition).toBe(true)
    again.setPitchPipeShowPcKeyRange(false)
    expect(JSON.parse(localStorage.getItem('singtags.pitchPipe.v1')!).showPcKeyRange).toBe(false)
    setActivePinia(createPinia())
    expect(usePreferencesStore().pitchPipeSound).toBe('bright')
    expect(usePreferencesStore().pitchPipeGridScale).toBe(90)
    expect(usePreferencesStore().pitchPipeShowFullKeyboard).toBe(true)
    expect(usePreferencesStore().pitchPipePianoLockPosition).toBe(true)
    expect(usePreferencesStore().pitchPipeShowPcKeyRange).toBe(false)
  })

  it('migrates legacy fineCents-on-top-of-A pitch pipe prefs', () => {
    localStorage.setItem(
      'singtags.pitchPipe.v1',
      JSON.stringify({ range: 'e3-e4', layout: 'grid', aHz: 432, fineCents: 0 }),
    )
    setActivePinia(createPinia())
    const prefs = usePreferencesStore()
    expect(prefs.pitchPipeAHz).toBe(432)
    expect(prefs.pitchPipeDetuneCents).toBe(-32)
  })

  it('migrates legacy pitch pipe range/layout keys', () => {
    localStorage.setItem('singtags.pitchPipeRange.v1', 'e3-e4')
    localStorage.setItem('singtags.pitchPipeLayout.v1', 'list')
    setActivePinia(createPinia())
    const prefs = usePreferencesStore()
    expect(prefs.pitchPipeRange).toBe('e3-e4')
    expect(prefs.pitchPipeLayout).toBe('list')
    prefs.setPitchPipeDetuneCents(1, { clearConcertA: true })
    expect(localStorage.getItem('singtags.pitchPipeRange.v1')).toBeNull()
    expect(localStorage.getItem('singtags.pitchPipeLayout.v1')).toBeNull()
  })

  it('persists global detune application flag', () => {
    const prefs = usePreferencesStore()
    expect(prefs.applyDetuneGlobally).toBe(false)
    expect(prefs.globalPitchDetuneCents()).toBe(0)
    prefs.setPitchPipeConcertA(432)
    prefs.setApplyDetuneGlobally(true)
    expect(prefs.globalPitchDetuneCents()).toBe(-32)
    expect(localStorage.getItem('singtags.applyDetuneGlobally.v1')).toBe('1')
    setActivePinia(createPinia())
    expect(usePreferencesStore().applyDetuneGlobally).toBe(true)
  })

  it('persists sing mode off by default', () => {
    const prefs = usePreferencesStore()
    expect(prefs.singMode).toBe(false)
    prefs.setSingMode(true)
    expect(localStorage.getItem('singtags.singMode.v1')).toBe('1')
    setActivePinia(createPinia())
    expect(usePreferencesStore().singMode).toBe(true)
  })

  it('persists UI scale and nudges in 5% steps', () => {
    const prefs = usePreferencesStore()
    prefs.setUiScalePercent(100)
    expect(localStorage.getItem('singtags.uiScale.v1')).toBe('100')
    expect(document.documentElement.style.getPropertyValue('--ui-scale')).toBe('1')
    prefs.nudgeUiScale(-5)
    expect(prefs.uiScalePercent).toBe(95)
    prefs.nudgeUiScale(5)
    expect(prefs.uiScalePercent).toBe(100)
    prefs.setUiScalePercent(200)
    expect(prefs.uiScalePercent).toBe(130)
    prefs.setUiScalePercent(50)
    expect(prefs.uiScalePercent).toBe(70)
  })

  it('keeps optical transfer on (promoted out of Labs)', () => {
    localStorage.setItem('singtags.labs.opticalTransfer.enabled.v1', '0')
    const prefs = usePreferencesStore()
    expect(prefs.opticalTransferEnabled).toBe(true)
    expect(localStorage.getItem('singtags.labs.opticalTransfer.enabled.v1')).toBe('1')
    prefs.setOpticalTransferEnabled(false)
    expect(prefs.opticalTransferEnabled).toBe(true)
  })

  it('defaults local library off', () => {
    const prefs = usePreferencesStore()
    expect(prefs.localLibraryEnabled).toBe(false)
    prefs.setLocalLibraryEnabled(true)
    expect(localStorage.getItem('singtags.labs.localLibrary.enabled.v1')).toBe('1')
    setActivePinia(createPinia())
    expect(usePreferencesStore().localLibraryEnabled).toBe(true)
  })

  it('persists share-fullscreen preference', () => {
    const prefs = usePreferencesStore()
    expect(prefs.shareFullscreen).toBe(false)
    prefs.setShareFullscreen(true)
    expect(localStorage.getItem('singtags.shareFullscreen.v1')).toBe('1')
    setActivePinia(createPinia())
    expect(usePreferencesStore().shareFullscreen).toBe(true)
  })

  it('persists share-barbershoptags preference', () => {
    const prefs = usePreferencesStore()
    expect(prefs.shareBarbershopTags).toBe(false)
    prefs.setShareBarbershopTags(true)
    expect(localStorage.getItem('singtags.shareBarbershopTags.v1')).toBe('1')
    setActivePinia(createPinia())
    expect(usePreferencesStore().shareBarbershopTags).toBe(true)
  })

  it('persists fullscreen sheet page mode (paging vs scroll)', () => {
    const prefs = usePreferencesStore()
    expect(prefs.sheetFsPageMode).toBe('paging')
    prefs.setSheetFsPageMode('scroll')
    expect(localStorage.getItem('singtags.sheetFsPageMode.v1')).toBe('scroll')
    setActivePinia(createPinia())
    expect(usePreferencesStore().sheetFsPageMode).toBe('scroll')
  })

  it('persists per-layout primary nav order and resets to defaults', () => {
    const prefs = usePreferencesStore()
    expect(prefs.primaryNavLayouts.topbar.order[0]).toBe('browse')
    prefs.movePrimaryNav('topbar', 'roulette', 0)
    expect(prefs.primaryNavLayouts.topbar.order[0]).toBe('roulette')
    expect(prefs.primaryNavLayouts.sidebar.order[0]).toBe('browse')
    const stored = JSON.parse(localStorage.getItem('singtags.primaryNav.layouts.v1')!)
    expect(stored.topbar.order[0]).toBe('roulette')
    prefs.setPrimaryNavHidden('topbar', 'roulette', true)
    expect(prefs.primaryNavLayouts.topbar.hidden).toContain('roulette')
    prefs.resetPrimaryNavOrder('topbar')
    expect(prefs.primaryNavLayouts.topbar.order[0]).toBe('browse')
    expect(prefs.primaryNavLayouts.topbar.hidden).toEqual([])
    setActivePinia(createPinia())
    expect(usePreferencesStore().primaryNavLayouts.topbar.order[0]).toBe('browse')
  })

  it('keeps sidebar sing/offline toggles independent of topbar layout', () => {
    const prefs = usePreferencesStore()
    expect(prefs.primaryNavLayouts.sidebar.order).toContain('sing-mode')
    expect(prefs.primaryNavLayouts.sidebar.order).toContain('offline-mode')
    expect(prefs.primaryNavLayouts.sidebar.inMore).toEqual(
      expect.arrayContaining(['sing-mode', 'offline-mode']),
    )
    expect(prefs.primaryNavLayouts.topbar.order).not.toContain('sing-mode')
    prefs.setPrimaryNavInMore('sidebar', 'sing-mode', false)
    expect(prefs.primaryNavLayouts.sidebar.inMore).not.toContain('sing-mode')
    prefs.setPrimaryNavInMore('sidebar', 'settings', true)
    expect(prefs.primaryNavLayouts.sidebar.inMore).toContain('settings')
    prefs.movePrimaryNav('sidebar', 'sing-mode', 0)
    expect(prefs.primaryNavLayouts.sidebar.order[0]).toBe('sing-mode')
    expect(prefs.primaryNavLayouts.topbar.order[0]).toBe('browse')
  })

  it('disables zip exports only when Downloads is hidden in both layouts', () => {
    const prefs = usePreferencesStore()
    expect(prefs.zipExportsEnabled).toBe(true)
    prefs.setPrimaryNavHidden('topbar', 'queue', true)
    expect(prefs.zipExportsEnabled).toBe(true)
    prefs.setPrimaryNavHidden('sidebar', 'queue', true)
    expect(prefs.zipExportsEnabled).toBe(false)
    prefs.setPrimaryNavHidden('topbar', 'queue', false)
    expect(prefs.zipExportsEnabled).toBe(true)
  })

  it('overrides preferred pin count for top/bottom bars only', () => {
    const prefs = usePreferencesStore()
    expect(prefs.preferredPrimaryNavPinCount).toBe(PRIMARY_NAV_PIN_COUNT)
    prefs.setPrimaryNavPinOverride('topbar', true)
    prefs.setPrimaryNavPinCount('topbar', 8)
    expect(prefs.preferredPrimaryNavPinCount).toBe(8)
    // Sidebar ignores max-menu-size and is height-limited only.
    expect(prefs.preferredSidebarNavPinCount).toBeGreaterThan(PRIMARY_NAV_PIN_COUNT_MAX)
    prefs.setPrimaryNavPinOverride('sidebar', true)
    prefs.setPrimaryNavPinCount('sidebar', 8)
    expect(prefs.preferredSidebarNavPinCount).toBeGreaterThan(PRIMARY_NAV_PIN_COUNT_MAX)
    const stored = JSON.parse(localStorage.getItem('singtags.primaryNav.layouts.v1')!)
    expect(stored.topbar.pinOverride).toBe(true)
    expect(stored.topbar.pinCount).toBe(8)
    prefs.setPrimaryNavPinOverride('topbar', false)
    expect(prefs.preferredPrimaryNavPinCount).toBe(PRIMARY_NAV_PIN_COUNT)
  })

  it('persists desktop sidebar navigation preference', () => {
    const prefs = usePreferencesStore()
    expect(prefs.primaryNavDesktopSidebar).toBe(false)
    prefs.setPrimaryNavDesktopSidebar(true)
    expect(prefs.primaryNavDesktopSidebar).toBe(true)
    expect(localStorage.getItem('singtags.primaryNav.desktopSidebar.v1')).toBe('1')
    prefs.setPrimaryNavDesktopSidebar(false)
    expect(localStorage.getItem('singtags.primaryNav.desktopSidebar.v1')).toBe('0')
  })

  it('persists desktop sidebar collapse state', () => {
    const prefs = usePreferencesStore()
    expect(prefs.primaryNavDesktopSidebarCollapsed).toBe(false)
    prefs.togglePrimaryNavDesktopSidebarCollapsed()
    expect(prefs.primaryNavDesktopSidebarCollapsed).toBe(true)
    expect(localStorage.getItem('singtags.primaryNav.desktopSidebar.collapsed.v1')).toBe('1')
    prefs.setPrimaryNavDesktopSidebarCollapsed(false)
    expect(prefs.primaryNavDesktopSidebarCollapsed).toBe(false)
    expect(localStorage.getItem('singtags.primaryNav.desktopSidebar.collapsed.v1')).toBe('0')
  })

  it('hydrates desktop sidebar prefs from localStorage', () => {
    localStorage.setItem('singtags.primaryNav.desktopSidebar.v1', '1')
    localStorage.setItem('singtags.primaryNav.desktopSidebar.collapsed.v1', '1')
    setActivePinia(createPinia())
    const prefs = usePreferencesStore()
    expect(prefs.primaryNavDesktopSidebar).toBe(true)
    expect(prefs.primaryNavDesktopSidebarCollapsed).toBe(true)
  })

  describe('Chord Walk / Chords-dock prefs', () => {
    it('Hear on arrival defaults on, persists, and reloads', () => {
      const prefs = usePreferencesStore()
      expect(prefs.tagRollChordWalkHear).toBe(true)
      prefs.setTagRollChordWalkHear(false)
      expect(localStorage.getItem('singtags.labs.tagRoll.chordWalkHear.v1')).toBe('0')
      setActivePinia(createPinia())
      expect(usePreferencesStore().tagRollChordWalkHear).toBe(false)
    })

    it('auto-advance defaults off; dock collapse defaults expanded; both persist', () => {
      const prefs = usePreferencesStore()
      expect(prefs.tagRollChordWalkAutoAdvance).toBe(false)
      expect(prefs.tagRollChordWalkDockCollapsed).toBe(false)
      prefs.setTagRollChordWalkAutoAdvance(true)
      prefs.setTagRollChordWalkDockCollapsed(true)
      setActivePinia(createPinia())
      const again = usePreferencesStore()
      expect(again.tagRollChordWalkAutoAdvance).toBe(true)
      expect(again.tagRollChordWalkDockCollapsed).toBe(true)
    })

    it('Use ranges filter persists', () => {
      const prefs = usePreferencesStore()
      prefs.setTagRollVoicingRangeFilter(true)
      expect(localStorage.getItem('singtags.labs.tagRoll.voicingRangeFilter.v1')).toBe('1')
      setActivePinia(createPinia())
      expect(usePreferencesStore().tagRollVoicingRangeFilter).toBe(true)
    })

    it('metronome volume goes up to the overdrive max and clamps junk', () => {
      const prefs = usePreferencesStore()
      prefs.setTagRollMetronomeVolume(1.8)
      expect(prefs.tagRollMetronomeVolume).toBe(1.8)
      prefs.setTagRollMetronomeVolume(50)
      expect(prefs.tagRollMetronomeVolume).toBe(TAG_ROLL_METRONOME_VOLUME_MAX)
      prefs.setTagRollMetronomeVolume(-1)
      expect(prefs.tagRollMetronomeVolume).toBe(0)
      prefs.setTagRollMetronomeVolume(0.4)
      prefs.setTagRollMetronomeVolume(Number.NaN)
      expect(prefs.tagRollMetronomeVolume).toBe(0.4)
    })

    it('Overall volume and Normalize persist across reloads', () => {
      const prefs = usePreferencesStore()
      expect(prefs.tagRollMixNormalize).toBe(true)
      expect(prefs.tagRollOverallVolume).toBe(1)
      prefs.setTagRollMixNormalize(false)
      prefs.setTagRollOverallVolume(0.7)
      expect(localStorage.getItem('singtags.labs.tagRoll.mixNormalize.v1')).toBe('0')
      expect(localStorage.getItem('singtags.labs.tagRoll.overallVolume.v1')).toBe('0.7')
      setActivePinia(createPinia())
      const again = usePreferencesStore()
      expect(again.tagRollMixNormalize).toBe(false)
      expect(again.tagRollOverallVolume).toBe(0.7)
    })
  })
})
