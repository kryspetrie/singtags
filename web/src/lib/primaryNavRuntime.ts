/**
 * Primary nav desktop chrome sizing, route mapping, and reorder helpers.
 */
import {
  PRIMARY_NAV_PIN_COUNT,
  PRIMARY_NAV_SIDEBAR_SLOT_MAX,
  availablePrimaryNavOrder,
  availablePrimaryNavSlots,
  isPrimaryNavAvailable,
  isPrimaryNavSlotAvailable,
  maxBottomNavPins,
  maxSidebarNavPins,
  normalizePrimaryNavOrder,
  normalizePrimaryNavPinCount,
  normalizePrimaryNavSlotOrder,
  resolvePrimaryNavPinCount,
  type PrimaryNavChromeMode,
  type PrimaryNavGates,
  type PrimaryNavId,
  type PrimaryNavSlotId,
} from './primaryNav'

/** Desktop topnav breakpoint (matches App shell). */
export const DESKTOP_NAV_MQ = '(min-width: 768px)'

/** Expanded desktop sidebar (icons + text). Collapsed is icons-only. */
export const DESKTOP_SIDEBAR_NAV_WIDTH_EXPANDED_PX = 208
/** Collapsed desktop sidebar icon strip. */
export const DESKTOP_SIDEBAR_NAV_WIDTH_COLLAPSED_PX = 56

/** CSS width for the desktop sidebar (expanded icons+text vs collapsed icons). */
export function desktopSidebarNavWidthPx(collapsed: boolean): number {
  return collapsed
    ? DESKTOP_SIDEBAR_NAV_WIDTH_COLLAPSED_PX
    : DESKTOP_SIDEBAR_NAV_WIDTH_EXPANDED_PX
}

export function desktopSidebarNavWidthCss(collapsed: boolean): string {
  return `${desktopSidebarNavWidthPx(collapsed)}px`
}

/**
 * Sync pin capacity before the off-screen / bottom-bar probe runs, so the first
 * paint does not show more pins than will fit and then yank them into More.
 */
export function estimateInitialNavFitCapacity(
  preferred: number,
  opts?: {
    innerWidth?: number
    innerHeight?: number
    isDesktop?: boolean
    desktopSidebar?: boolean
  },
): number {
  const w =
    opts?.innerWidth ??
    (typeof window !== 'undefined' && Number.isFinite(window.innerWidth) ? window.innerWidth : 0)
  const h =
    opts?.innerHeight ??
    (typeof window !== 'undefined' && Number.isFinite(window.innerHeight)
      ? window.innerHeight
      : 0)
  const desktop =
    opts?.isDesktop ??
    (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(DESKTOP_NAV_MQ).matches
      : false)
  if (!desktop) {
    const pref = normalizePrimaryNavPinCount(preferred)
    return resolvePrimaryNavPinCount(pref, maxBottomNavPins(w > 0 ? w : 360), 'topbar')
  }
  if (opts?.desktopSidebar) {
    // Header ≈ 3.5rem; remaining height is the sidebar column.
    const avail = Math.max(0, (h > 0 ? h : 800) - 56)
    return resolvePrimaryNavPinCount(
      PRIMARY_NAV_SIDEBAR_SLOT_MAX,
      maxSidebarNavPins(avail),
      'sidebar',
    )
  }
  // Brand + account controls + More ≈ 280px; ~88px per pin label.
  const pref = normalizePrimaryNavPinCount(preferred)
  const rough = Math.max(1, Math.floor(Math.max(0, w - 280) / 88))
  return resolvePrimaryNavPinCount(pref, rough, 'topbar')
}

/**
 * How many leading pin buttons fit beside a fixed More control given widths (px).
 * Drops from the right; always returns at least 1 when any pin is offered.
 */
export function fitNavPinsToWidth(
  pinWidthsPx: readonly number[],
  moreWidthPx: number,
  gapPx: number,
  availablePx: number,
): number {
  if (!pinWidthsPx.length) return 1
  if (!(availablePx > 0) || !(moreWidthPx >= 0)) return 1
  const gap = Math.max(0, gapPx)
  let used = moreWidthPx
  let count = 0
  for (const w of pinWidthsPx) {
    const next = used + gap + Math.max(0, w)
    if (next > availablePx + 0.5) break
    used = next
    count += 1
  }
  return Math.max(1, count)
}

/** First `pinCount` available pages for the chrome bars. */
export function pinnedPrimaryNavIds(
  order: readonly PrimaryNavId[],
  gates: PrimaryNavGates,
  hidden: readonly PrimaryNavId[] = [],
  pinCount: number = PRIMARY_NAV_PIN_COUNT,
): PrimaryNavId[] {
  const n = normalizePrimaryNavPinCount(pinCount)
  return availablePrimaryNavOrder(order, gates, hidden).slice(0, n)
}

/** Available pages after the pin slots — shown in More. */
export function morePrimaryNavIds(
  order: readonly PrimaryNavId[],
  gates: PrimaryNavGates,
  hidden: readonly PrimaryNavId[] = [],
  pinCount: number = PRIMARY_NAV_PIN_COUNT,
): PrimaryNavId[] {
  const n = normalizePrimaryNavPinCount(pinCount)
  return availablePrimaryNavOrder(order, gates, hidden).slice(n)
}

/**
 * Map a route name to its primary-nav id (including nested library/recorder routes).
 */
export function primaryNavIdForRouteName(name: unknown): PrimaryNavId | null {
  if (typeof name !== 'string') return null
  switch (name) {
    case 'home':
      return 'browse'
    case 'recent':
      return 'recent'
    case 'favorites':
      return 'favorites'
    case 'pitch-pipe':
      return 'pitch-pipe'
    case 'roulette':
      return 'roulette'
    case 'settings':
      return 'settings'
    case 'library':
    case 'library-doc':
    case 'library-playlist':
      return 'library'
    case 'recorder':
    case 'recorder-session':
    case 'recorder-take-edit':
      return 'recorder'
    case 'matcher':
      return 'matcher'
    case 'tag-studio':
    case 'tag-studio-edit':
      return 'tag-studio'
    case 'tx':
    case 'rx':
      return 'tx'
    case 'wireless-transfer':
    case 'wireless-rx':
      return 'wireless'
    case 'tuner':
      return 'tuner'
    case 'labs':
    case 'labs-pitch-pipe-sound':
      return 'labs'
    case 'queue':
      return 'queue'
    default:
      return null
  }
}

/** Move `id` to `toIndex` within `order` (clamped). */
export function movePrimaryNavId(
  order: readonly PrimaryNavId[],
  id: PrimaryNavId,
  toIndex: number,
): PrimaryNavId[] {
  const next = normalizePrimaryNavOrder(order)
  const from = next.indexOf(id)
  if (from < 0) return next
  const clamped = Math.max(0, Math.min(next.length - 1, toIndex))
  if (from === clamped) return next
  next.splice(from, 1)
  next.splice(clamped, 0, id)
  return next
}

/** Move a slot within a layout order (pages + optional chrome toggles). */
export function movePrimaryNavSlotId(
  order: readonly PrimaryNavSlotId[],
  id: PrimaryNavSlotId,
  toIndex: number,
  mode: PrimaryNavChromeMode,
): PrimaryNavSlotId[] {
  const next = normalizePrimaryNavSlotOrder(order, mode)
  const from = next.indexOf(id)
  if (from < 0) return next
  const clamped = Math.max(0, Math.min(next.length - 1, toIndex))
  if (from === clamped) return next
  next.splice(from, 1)
  next.splice(clamped, 0, id)
  return next
}

/**
 * Reorder among currently available destinations only; gated/hidden ids keep
 * their relative slots in the full preference order.
 */
export function moveAvailablePrimaryNavId(
  order: readonly PrimaryNavId[],
  id: PrimaryNavId,
  toAvailableIndex: number,
  gates: PrimaryNavGates,
  hidden: readonly PrimaryNavSlotId[] = [],
): PrimaryNavId[] {
  const full = normalizePrimaryNavOrder(order)
  const available = availablePrimaryNavOrder(full, gates, hidden)
  const from = available.indexOf(id)
  if (from < 0) return full
  const nextAvail = [...available]
  nextAvail.splice(from, 1)
  const clamped = Math.max(0, Math.min(nextAvail.length, toAvailableIndex))
  nextAvail.splice(clamped, 0, id)
  let ai = 0
  return full.map((x) => (isPrimaryNavAvailable(x, gates, hidden) ? nextAvail[ai++]! : x))
}

/** Reorder among available slots for a chrome layout. */
export function moveAvailablePrimaryNavSlotId(
  order: readonly PrimaryNavSlotId[],
  id: PrimaryNavSlotId,
  toAvailableIndex: number,
  gates: PrimaryNavGates,
  hidden: readonly PrimaryNavSlotId[] = [],
  mode: PrimaryNavChromeMode = 'topbar',
): PrimaryNavSlotId[] {
  const full = normalizePrimaryNavSlotOrder(order, mode)
  const available = availablePrimaryNavSlots(full, gates, hidden, mode)
  const from = available.indexOf(id)
  if (from < 0) return full
  const nextAvail = [...available]
  nextAvail.splice(from, 1)
  const clamped = Math.max(0, Math.min(nextAvail.length, toAvailableIndex))
  nextAvail.splice(clamped, 0, id)
  let ai = 0
  return full.map((x) =>
    isPrimaryNavSlotAvailable(x, gates, hidden, mode) ? nextAvail[ai++]! : x,
  )
}
