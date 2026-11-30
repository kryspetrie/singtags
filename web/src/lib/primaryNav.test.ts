/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PRIMARY_NAV_ORDER,
  PRIMARY_NAV_PIN_COUNT,
  PRIMARY_NAV_SIDEBAR_SLOT_MAX,
  desktopSidebarNavWidthCss,
  defaultPrimaryNavOrderFor,
  maxSidebarNavPins,
  normalizePrimaryNavLayouts,
  pinnedPrimaryNavSlots,
  availablePrimaryNavOrder,
  availablePrimaryNavSlots,
  fitNavPinsToWidth,
  estimateInitialNavFitCapacity,
  isLegacyDefaultPrimaryNavOrder,
  maxBottomNavPins,
  morePrimaryNavIds,
  movePrimaryNavId,
  normalizePrimaryNavOrder,
  pinnedPrimaryNavIds,
  primaryNavIdForRouteName,
  resolvePrimaryNavPinCount,
  type PrimaryNavGates,
} from './primaryNav'

const ALL_ON: PrimaryNavGates = {
  localLibraryEnabled: true,
  singTogetherEnabled: true,
  tagStudioEnabled: true,
  webrtcTransferEnabled: true,
  digitalTunerEnabled: true,
}

const ALL_OFF: PrimaryNavGates = {
  localLibraryEnabled: false,
  singTogetherEnabled: false,
  tagStudioEnabled: false,
  webrtcTransferEnabled: false,
  digitalTunerEnabled: false,
}

describe('primaryNav', () => {
  it('normalizes order: drops unknowns, appends missing defaults', () => {
    expect(normalizePrimaryNavOrder(['roulette', 'browse', 'nope', 'browse', 'share'])).toEqual([
      'roulette',
      'browse',
      ...DEFAULT_PRIMARY_NAV_ORDER.filter((id) => id !== 'roulette' && id !== 'browse'),
    ])
    expect(normalizePrimaryNavOrder(null)).toEqual([...DEFAULT_PRIMARY_NAV_ORDER])
  })

  it('pins the first available pages up to the default pin count', () => {
    const order = normalizePrimaryNavOrder([
      'matcher',
      'browse',
      'settings',
      'queue',
      'labs',
      'help',
      'recent',
    ])
    expect(pinnedPrimaryNavIds(order, { ...ALL_OFF, singTogetherEnabled: true })).toEqual([
      'matcher',
      'browse',
      'settings',
      'queue',
      'labs',
      'help',
    ])
    expect(morePrimaryNavIds(order, { ...ALL_OFF, singTogetherEnabled: true })).toContain('recent')
    expect(pinnedPrimaryNavIds(order, ALL_OFF)).toHaveLength(PRIMARY_NAV_PIN_COUNT)
    expect(pinnedPrimaryNavIds(order, ALL_OFF)).not.toContain('matcher')
  })

  it('always includes Optical Transfer and Audio Recorder when labs gates are off', () => {
    const avail = availablePrimaryNavOrder(DEFAULT_PRIMARY_NAV_ORDER, ALL_OFF)
    expect(avail).toContain('tx')
    expect(avail).toContain('recorder')
    expect(avail).not.toContain('library')
    expect(avail).not.toContain('share' as never)
  })

  it('skips gated labs pages when building available order', () => {
    expect(availablePrimaryNavOrder(DEFAULT_PRIMARY_NAV_ORDER, ALL_OFF)).toEqual([
      'browse',
      'recent',
      'favorites',
      'pitch-pipe',
      'roulette',
      'help',
      'settings',
      'recorder',
      'tx',
      'labs',
      'queue',
    ])
    expect(availablePrimaryNavOrder(DEFAULT_PRIMARY_NAV_ORDER, ALL_ON)).toHaveLength(
      DEFAULT_PRIMARY_NAV_ORDER.length,
    )
  })

  it('hides non-lab pages from available order', () => {
    expect(
      availablePrimaryNavOrder(DEFAULT_PRIMARY_NAV_ORDER, ALL_OFF, [
        'roulette',
        'recent',
        'tx',
        'help',
      ]),
    ).toEqual(['browse', 'favorites', 'pitch-pipe', 'settings', 'recorder', 'labs', 'queue'])
    expect(
      pinnedPrimaryNavIds(DEFAULT_PRIMARY_NAV_ORDER, ALL_OFF, ['roulette']),
    ).not.toContain('roulette')
  })

  it('detects the pre-Help default order for upgrade', () => {
    const legacy = DEFAULT_PRIMARY_NAV_ORDER.filter((id) => id !== 'help')
    expect(isLegacyDefaultPrimaryNavOrder(legacy)).toBe(true)
    expect(isLegacyDefaultPrimaryNavOrder([...legacy, 'help'])).toBe(false)
    expect(isLegacyDefaultPrimaryNavOrder(['roulette', ...legacy.slice(1)])).toBe(false)
  })

  it('maps help route to nav id', () => {
    expect(primaryNavIdForRouteName('help')).toBe('help')
  })

  it('moves ids within the order', () => {
    const moved = movePrimaryNavId(DEFAULT_PRIMARY_NAV_ORDER, 'roulette', 0)
    expect(moved[0]).toBe('roulette')
    expect(moved[1]).toBe('browse')
  })

  it('maps nested routes to nav ids', () => {
    expect(primaryNavIdForRouteName('library-doc')).toBe('library')
    expect(primaryNavIdForRouteName('library-playlist')).toBe('library')
    expect(primaryNavIdForRouteName('recorder-session')).toBe('recorder')
    expect(primaryNavIdForRouteName('rx')).toBe('tx')
    expect(primaryNavIdForRouteName('wireless-rx')).toBe('wireless')
    expect(primaryNavIdForRouteName('tuner')).toBe('tuner')
    expect(primaryNavIdForRouteName('os-share-transfer')).toBeNull()
    expect(primaryNavIdForRouteName('labs-pitch-pipe-sound')).toBe('labs')
    expect(primaryNavIdForRouteName('tag-studio')).toBe('tag-studio')
    expect(primaryNavIdForRouteName('tag-studio-edit')).toBe('tag-studio')
    expect(primaryNavIdForRouteName('tag')).toBeNull()
  })

  it('clamps bottom-bar pin capacity by width', () => {
    expect(maxBottomNavPins(288)).toBe(5) // 288/48 - 1 = 5
    expect(maxBottomNavPins(240)).toBe(4)
    expect(maxBottomNavPins(96)).toBe(1)
    expect(resolvePrimaryNavPinCount(8, 5)).toBe(5)
    expect(resolvePrimaryNavPinCount(3, 8)).toBe(3)
  })

  it('clamps sidebar pin capacity by height without the top-bar max of 12', () => {
    expect(maxSidebarNavPins(440)).toBe(9) // 440/44 - 1 = 9
    expect(maxSidebarNavPins(176)).toBe(3)
    expect(maxSidebarNavPins(44)).toBe(1)
    expect(maxSidebarNavPins(880)).toBeGreaterThan(12) // 880/44 - 1 = 19 → slot max
    expect(maxSidebarNavPins(880)).toBe(PRIMARY_NAV_SIDEBAR_SLOT_MAX)
  })

  it('sizes desktop sidebar for expanded vs collapsed', () => {
    expect(desktopSidebarNavWidthCss(false)).toBe('208px')
    expect(desktopSidebarNavWidthCss(true)).toBe('56px')
  })

  it('includes Sing/Offline chrome toggles only in sidebar layout order', () => {
    expect(defaultPrimaryNavOrderFor('topbar')).not.toContain('sing-mode')
    expect(defaultPrimaryNavOrderFor('sidebar')).toEqual(
      expect.arrayContaining(['sing-mode', 'offline-mode']),
    )
    const layouts = normalizePrimaryNavLayouts({})
    expect(layouts.sidebar.order).toContain('sing-mode')
    expect(layouts.sidebar.inMore).toEqual(['sing-mode', 'offline-mode'])
    expect(layouts.topbar.order).not.toContain('offline-mode')
    expect(layouts.topbar.inMore).toEqual([])
    // Default inMore keeps Sing out of the rail until explicitly moved.
    expect(
      pinnedPrimaryNavSlots(
        ['sing-mode', 'browse', 'recent'],
        ALL_OFF,
        [],
        2,
        'sidebar',
        ['sing-mode', 'offline-mode'],
      ),
    ).toEqual(['browse', 'recent'])
    expect(
      pinnedPrimaryNavSlots(
        ['sing-mode', 'browse', 'recent'],
        ALL_OFF,
        [],
        2,
        'sidebar',
        [],
      ),
    ).toEqual(['sing-mode', 'browse'])
    expect(
      availablePrimaryNavSlots(['sing-mode', 'browse'], ALL_OFF, [], 'topbar'),
    ).toEqual(['browse'])
  })

  it('estimates initial nav fit without overshooting a narrow phone', () => {
    expect(estimateInitialNavFitCapacity(8, { innerWidth: 390, isDesktop: false })).toBe(maxBottomNavPins(390))
    expect(estimateInitialNavFitCapacity(8, { innerWidth: 390, isDesktop: false })).toBeLessThanOrEqual(7)
    expect(estimateInitialNavFitCapacity(8, { innerWidth: 1200, isDesktop: true })).toBeLessThanOrEqual(8)
    expect(estimateInitialNavFitCapacity(8, { innerWidth: 700, isDesktop: true })).toBeLessThan(8)
    expect(
      estimateInitialNavFitCapacity(12, {
        innerWidth: 1200,
        innerHeight: 900,
        isDesktop: true,
        desktopSidebar: true,
      }),
    ).toBe(maxSidebarNavPins(900 - 56))
  })

  it('fits pin widths beside More', () => {
    expect(fitNavPinsToWidth([40, 40, 40, 40, 40], 48, 8, 280)).toBeGreaterThanOrEqual(1)
  })
})
