/**
 * Primary nav catalog: which pages can occupy the chrome pin slots
 * (topnav / bottom bar). Remaining available pages surface in More.
 */

/** Default pin slots (excludes the fixed More control). */
export const PRIMARY_NAV_PIN_COUNT = 6
/** Hard ceiling when overriding max menu size (top/bottom bars). */
export const PRIMARY_NAV_PIN_COUNT_MAX = 12
/** Minimum bottom-tab width before we refuse another pin (+ More). */
export const PRIMARY_NAV_BOTTOM_MIN_TAB_PX = 48
/** Minimum sidebar row height before we refuse another pin (+ More). */
export const PRIMARY_NAV_SIDEBAR_MIN_ROW_PX = 44

export const PRIMARY_NAV_IDS = [
  'browse',
  'recent',
  'favorites',
  'pitch-pipe',
  'roulette',
  'settings',
  'library',
  'recorder',
  'matcher',
  'tag-studio',
  'tx',
  'wireless',
  'tuner',
  'labs',
  'queue',
] as const

export type PrimaryNavId = (typeof PRIMARY_NAV_IDS)[number]

const PRIMARY_NAV_ID_SET = new Set<string>(PRIMARY_NAV_IDS)

/** Chrome toggles that can pin into the desktop sidebar (not routes). */
export const PRIMARY_NAV_CHROME_TOGGLE_IDS = ['sing-mode', 'offline-mode'] as const
export type PrimaryNavChromeToggleId = (typeof PRIMARY_NAV_CHROME_TOGGLE_IDS)[number]

/**
 * Sidebar is height-limited only — no top-bar-style max-menu-size of 12.
 * Ceiling is every page slot plus optional Sing/Offline toggles.
 */
export const PRIMARY_NAV_SIDEBAR_SLOT_MAX =
  PRIMARY_NAV_IDS.length + PRIMARY_NAV_CHROME_TOGGLE_IDS.length

const PRIMARY_NAV_CHROME_TOGGLE_SET = new Set<string>(PRIMARY_NAV_CHROME_TOGGLE_IDS)

/** Page destinations + optional sidebar chrome toggles. */
export type PrimaryNavSlotId = PrimaryNavId | PrimaryNavChromeToggleId

/** Which primary chrome layout a preference blob applies to. */
export type PrimaryNavChromeMode = 'topbar' | 'sidebar'

export type PrimaryNavLayoutPrefs = {
  order: PrimaryNavSlotId[]
  hidden: PrimaryNavSlotId[]
  /**
   * Sidebar only: slots that prefer More over the rail. Height overflow can still
   * push “In Sidebar” items into More; top/bottom bars ignore this list.
   */
  inMore: PrimaryNavSlotId[]
  pinOverride: boolean
  pinCount: number
}

export type PrimaryNavLayouts = Record<PrimaryNavChromeMode, PrimaryNavLayoutPrefs>

export type PrimaryNavGates = {
  localLibraryEnabled: boolean
  singTogetherEnabled: boolean
  webrtcTransferEnabled: boolean
  digitalTunerEnabled: boolean
}

/** Labs destinations — “Hide feature” toggles the Labs flag instead of a hide list. */
export const PRIMARY_NAV_LAB_IDS = [
  'library',
  'matcher',
  'wireless',
] as const

export type PrimaryNavLabId = (typeof PRIMARY_NAV_LAB_IDS)[number]

const PRIMARY_NAV_LAB_SET = new Set<string>(PRIMARY_NAV_LAB_IDS)

export function isPrimaryNavLab(id: PrimaryNavId): id is PrimaryNavLabId {
  return PRIMARY_NAV_LAB_SET.has(id)
}

/** Settings must stay reachable; other non-lab pages can be hidden from chrome/More. */
export function canHidePrimaryNav(id: PrimaryNavId): boolean {
  return id !== 'settings'
}

/**
 * Zip export queue (Downloads & Exports) is available unless the user hid that page.
 * When false, enqueue UIs and `/queue` should be disabled.
 */
export function isZipExportQueueEnabled(hidden: readonly PrimaryNavSlotId[]): boolean {
  return !hidden.includes('queue')
}

export type PrimaryNavItem = {
  id: PrimaryNavSlotId
  label: string
  /** Short label for the mobile bottom tab. */
  shortLabel: string
  /** Route path; empty for chrome toggles. */
  path: string
  /** Unicode / emoji icon for bottom tabs (Favorites uses Font Awesome separately). */
  icon: string
  /** Optional Font Awesome icon pair; when set, preferred over `icon`. */
  faIcon?: ['fas', string]
  desc: string
  /** Sidebar-only switch row (Sing / Offline). */
  chromeToggle?: boolean
}

export const PRIMARY_NAV_ITEMS: Record<PrimaryNavSlotId, PrimaryNavItem> = {
  browse: {
    id: 'browse',
    label: 'Browse',
    shortLabel: 'Browse',
    path: '/',
    icon: '⌕',
    desc: 'Search and browse the SingTags catalog',
  },
  recent: {
    id: 'recent',
    label: 'Recent',
    shortLabel: 'Recent',
    path: '/recent',
    icon: '◷',
    desc: 'Tags you opened recently',
  },
  favorites: {
    id: 'favorites',
    label: 'Favorites',
    shortLabel: 'Favorites',
    path: '/favorites',
    icon: '♥',
    faIcon: ['fas', 'heart'],
    desc: 'Starred tags and collections',
  },
  'pitch-pipe': {
    id: 'pitch-pipe',
    label: 'Pitch Pipe',
    shortLabel: 'Pitch',
    path: '/pitch-pipe',
    icon: '♪',
    desc: 'Pitch pipe and practice tones',
  },
  roulette: {
    id: 'roulette',
    label: 'Roulette',
    shortLabel: 'Roulette',
    path: '/roulette',
    icon: '◎',
    desc: 'Deal a random batch of tags',
  },
  settings: {
    id: 'settings',
    label: 'Settings',
    shortLabel: 'Settings',
    path: '/settings',
    icon: '⚙',
    desc: 'Theme, scale, cache, and offline',
  },
  library: {
    id: 'library',
    label: 'My Library',
    shortLabel: 'Library',
    path: '/library',
    icon: '▤',
    desc: 'Charts, images, and tracks on this device',
  },
  recorder: {
    id: 'recorder',
    label: 'Audio Recorder',
    shortLabel: 'Record',
    path: '/recorder',
    icon: '●',
    desc: 'Multi-take practice sessions on this device',
  },
  matcher: {
    id: 'matcher',
    label: 'Sing Together',
    shortLabel: 'Together',
    path: '/matcher',
    icon: '👥',
    faIcon: ['fas', 'user-group'],
    desc: 'Share repertoire via QR — what can we all sing?',
  },
  'tag-studio': {
    id: 'tag-studio',
    label: 'Tag Studio',
    shortLabel: 'Studio',
    path: '/tag-studio',
    icon: '♪',
    faIcon: ['fas', 'music'],
    desc: 'Piano-roll composer for original tags',
  },
  tx: {
    id: 'tx',
    label: 'Optical transfer',
    shortLabel: 'Optical',
    path: '/tx',
    icon: '▦',
    desc: 'Send or receive files via animated QR codes',
  },
  wireless: {
    id: 'wireless',
    label: 'Wireless transfer',
    shortLabel: 'Wireless',
    path: '/wireless',
    icon: '≋',
    desc: 'Same Wi‑Fi / hotspot file link (QR pairing)',
  },
  tuner: {
    id: 'tuner',
    label: 'Digital Tuner',
    shortLabel: 'Tuner',
    path: '/tuner',
    icon: '♮',
    desc: 'On-device pitch tuner for practice and rehearsal',
  },
  labs: {
    id: 'labs',
    label: 'SingTags Labs',
    shortLabel: 'Labs',
    path: '/labs',
    icon: '⚗',
    faIcon: ['fas', 'flask'],
    desc: 'Experimental features and feature flags',
  },
  queue: {
    id: 'queue',
    label: 'Downloads & Exports',
    shortLabel: 'Downloads',
    path: '/queue',
    icon: '↓',
    desc: 'Download queue for sheets and learning tracks',
  },
  'sing-mode': {
    id: 'sing-mode',
    label: 'Sing mode',
    shortLabel: 'Sing',
    path: '',
    icon: '🎤',
    faIcon: ['fas', 'podcast'],
    desc: 'Open tags with sheets in fullscreen',
    chromeToggle: true,
  },
  'offline-mode': {
    id: 'offline-mode',
    label: 'Offline mode',
    shortLabel: 'Offline',
    path: '',
    icon: '📵',
    faIcon: ['fas', 'wifi-slash'],
    desc: 'Use cached content only',
    chromeToggle: true,
  },
}

/** Default order: pinned chrome first, then More destinations. */
export const DEFAULT_PRIMARY_NAV_ORDER: readonly PrimaryNavId[] = [
  'browse',
  'recent',
  'favorites',
  'pitch-pipe',
  'roulette',
  'settings',
  'recorder',
  'tx',
  'tag-studio',
  'library',
  'matcher',
  'wireless',
  'tuner',
  'labs',
  'queue',
]

export function isPrimaryNavId(raw: unknown): raw is PrimaryNavId {
  return typeof raw === 'string' && PRIMARY_NAV_ID_SET.has(raw)
}

export function isPrimaryNavChromeToggleId(raw: unknown): raw is PrimaryNavChromeToggleId {
  return typeof raw === 'string' && PRIMARY_NAV_CHROME_TOGGLE_SET.has(raw)
}

export function isPrimaryNavSlotId(raw: unknown): raw is PrimaryNavSlotId {
  return isPrimaryNavId(raw) || isPrimaryNavChromeToggleId(raw)
}

/** Normalize a persisted hide list (non-lab ids only; Settings never hidden). */
export function normalizePrimaryNavHidden(raw: unknown): PrimaryNavId[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<PrimaryNavId>()
  const out: PrimaryNavId[] = []
  for (const v of raw) {
    if (!isPrimaryNavId(v) || seen.has(v)) continue
    if (isPrimaryNavLab(v) || !canHidePrimaryNav(v)) continue
    seen.add(v)
    out.push(v)
  }
  return out
}

/** Hide list for a chrome layout (pages + optional sidebar toggles). */
export function normalizePrimaryNavSlotHidden(
  raw: unknown,
  mode: PrimaryNavChromeMode,
): PrimaryNavSlotId[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<PrimaryNavSlotId>()
  const out: PrimaryNavSlotId[] = []
  for (const v of raw) {
    if (!isPrimaryNavSlotId(v) || seen.has(v)) continue
    if (isPrimaryNavId(v)) {
      if (isPrimaryNavLab(v) || !canHidePrimaryNav(v)) continue
    } else if (mode !== 'sidebar') {
      continue
    }
    seen.add(v)
    out.push(v)
  }
  return out
}

/** Whether a nav page is currently available (Labs flags + optional hide list). */
export function isPrimaryNavAvailable(
  id: PrimaryNavId,
  gates: PrimaryNavGates,
  hidden: readonly PrimaryNavSlotId[] = [],
): boolean {
  switch (id) {
    case 'library':
      return gates.localLibraryEnabled
    case 'matcher':
      return gates.singTogetherEnabled
    case 'wireless':
      return gates.webrtcTransferEnabled
    default:
      return !hidden.includes(id)
  }
}

/** Page or chrome-toggle availability for a given chrome mode. */
export function isPrimaryNavSlotAvailable(
  id: PrimaryNavSlotId,
  gates: PrimaryNavGates,
  hidden: readonly PrimaryNavSlotId[] = [],
  mode: PrimaryNavChromeMode = 'topbar',
): boolean {
  if (isPrimaryNavChromeToggleId(id)) {
    return mode === 'sidebar' && !hidden.includes(id)
  }
  return isPrimaryNavAvailable(id, gates, hidden)
}

/**
 * Normalize a persisted order: keep known ids in order, append any missing
 * defaults, drop unknowns / dupes.
 */
export function normalizePrimaryNavOrder(raw: unknown): PrimaryNavId[] {
  const seen = new Set<PrimaryNavId>()
  const out: PrimaryNavId[] = []
  if (Array.isArray(raw)) {
    for (const v of raw) {
      if (!isPrimaryNavId(v) || seen.has(v)) continue
      seen.add(v)
      out.push(v)
    }
  }
  for (const id of DEFAULT_PRIMARY_NAV_ORDER) {
    if (seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

/** Available pages in preference order. */
export function availablePrimaryNavOrder(
  order: readonly PrimaryNavId[],
  gates: PrimaryNavGates,
  hidden: readonly PrimaryNavSlotId[] = [],
): PrimaryNavId[] {
  return order.filter((id) => isPrimaryNavAvailable(id, gates, hidden))
}

/** Available slots (pages + sidebar chrome toggles) in preference order. */
export function availablePrimaryNavSlots(
  order: readonly PrimaryNavSlotId[],
  gates: PrimaryNavGates,
  hidden: readonly PrimaryNavSlotId[] = [],
  mode: PrimaryNavChromeMode = 'topbar',
): PrimaryNavSlotId[] {
  return order.filter((id) => isPrimaryNavSlotAvailable(id, gates, hidden, mode))
}

/** Default slot order for a chrome layout. */
export function defaultPrimaryNavOrderFor(mode: PrimaryNavChromeMode): PrimaryNavSlotId[] {
  if (mode === 'sidebar') {
    return [...DEFAULT_PRIMARY_NAV_ORDER, ...PRIMARY_NAV_CHROME_TOGGLE_IDS]
  }
  return [...DEFAULT_PRIMARY_NAV_ORDER]
}

/** Normalize order for a chrome layout (topbar drops chrome toggles). */
export function normalizePrimaryNavSlotOrder(
  raw: unknown,
  mode: PrimaryNavChromeMode,
): PrimaryNavSlotId[] {
  const defaults = defaultPrimaryNavOrderFor(mode)
  const seen = new Set<PrimaryNavSlotId>()
  const out: PrimaryNavSlotId[] = []
  if (Array.isArray(raw)) {
    for (const v of raw) {
      if (!isPrimaryNavSlotId(v) || seen.has(v)) continue
      if (isPrimaryNavChromeToggleId(v) && mode !== 'sidebar') continue
      seen.add(v)
      out.push(v)
    }
  }
  for (const id of defaults) {
    if (seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

/** Default More preferences (Sing/Offline start in More until moved to the rail). */
export function defaultPrimaryNavInMore(mode: PrimaryNavChromeMode): PrimaryNavSlotId[] {
  return mode === 'sidebar' ? [...PRIMARY_NAV_CHROME_TOGGLE_IDS] : []
}

export function normalizePrimaryNavSlotInMore(
  raw: unknown,
  mode: PrimaryNavChromeMode,
): PrimaryNavSlotId[] {
  if (mode !== 'sidebar') return []
  const seen = new Set<PrimaryNavSlotId>()
  const out: PrimaryNavSlotId[] = []
  if (Array.isArray(raw)) {
    for (const v of raw) {
      if (!isPrimaryNavSlotId(v) || seen.has(v)) continue
      // Any sidebar slot may prefer More (including Settings); Hidden stays separate.
      seen.add(v)
      out.push(v)
    }
    return out
  }
  // Missing key → defaults (chrome toggles in More). Explicit [] stays empty.
  return defaultPrimaryNavInMore(mode)
}

export function defaultPrimaryNavLayout(mode: PrimaryNavChromeMode): PrimaryNavLayoutPrefs {
  return {
    order: defaultPrimaryNavOrderFor(mode),
    hidden: [],
    inMore: defaultPrimaryNavInMore(mode),
    pinOverride: false,
    pinCount: PRIMARY_NAV_PIN_COUNT,
  }
}

export function normalizePrimaryNavLayout(
  raw: unknown,
  mode: PrimaryNavChromeMode,
): PrimaryNavLayoutPrefs {
  const fallback = defaultPrimaryNavLayout(mode)
  if (!raw || typeof raw !== 'object') return fallback
  const o = raw as Record<string, unknown>
  return {
    order: normalizePrimaryNavSlotOrder(o.order, mode),
    hidden: normalizePrimaryNavSlotHidden(o.hidden, mode),
    inMore: normalizePrimaryNavSlotInMore(
      Object.prototype.hasOwnProperty.call(o, 'inMore') ? o.inMore : undefined,
      mode,
    ),
    pinOverride: o.pinOverride === true,
    pinCount: normalizePrimaryNavPinCount(o.pinCount ?? PRIMARY_NAV_PIN_COUNT),
  }
}

export function normalizePrimaryNavLayouts(raw: unknown): PrimaryNavLayouts {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    topbar: normalizePrimaryNavLayout(o.topbar, 'topbar'),
    sidebar: normalizePrimaryNavLayout(o.sidebar, 'sidebar'),
  }
}

export function preferredPinCountForLayout(
  layout: PrimaryNavLayoutPrefs,
  mode: PrimaryNavChromeMode = 'topbar',
): number {
  if (mode === 'sidebar') {
    // Height fit only — ignore top/bottom-bar max-menu-size prefs.
    return PRIMARY_NAV_SIDEBAR_SLOT_MAX
  }
  return layout.pinOverride
    ? normalizePrimaryNavPinCount(layout.pinCount)
    : PRIMARY_NAV_PIN_COUNT
}

export function pinCountCeilingFor(mode: PrimaryNavChromeMode): number {
  return mode === 'sidebar' ? PRIMARY_NAV_SIDEBAR_SLOT_MAX : PRIMARY_NAV_PIN_COUNT_MAX
}

/** Available slots that prefer the sidebar rail (not forced into More). */
export function preferredSidebarNavSlots(
  order: readonly PrimaryNavSlotId[],
  gates: PrimaryNavGates,
  hidden: readonly PrimaryNavSlotId[] = [],
  inMore: readonly PrimaryNavSlotId[] = [],
): PrimaryNavSlotId[] {
  const more = new Set(normalizePrimaryNavSlotInMore(inMore, 'sidebar'))
  return availablePrimaryNavSlots(order, gates, hidden, 'sidebar').filter((id) => !more.has(id))
}

export function pinnedPrimaryNavSlots(
  order: readonly PrimaryNavSlotId[],
  gates: PrimaryNavGates,
  hidden: readonly PrimaryNavSlotId[] = [],
  pinCount: number = PRIMARY_NAV_PIN_COUNT,
  mode: PrimaryNavChromeMode = 'topbar',
  inMore: readonly PrimaryNavSlotId[] = [],
): PrimaryNavSlotId[] {
  const n = normalizePrimaryNavPinCount(pinCount, pinCountCeilingFor(mode))
  if (mode === 'sidebar') {
    return preferredSidebarNavSlots(order, gates, hidden, inMore).slice(0, n)
  }
  return availablePrimaryNavSlots(order, gates, hidden, mode).slice(0, n)
}

export function morePrimaryNavSlots(
  order: readonly PrimaryNavSlotId[],
  gates: PrimaryNavGates,
  hidden: readonly PrimaryNavSlotId[] = [],
  pinCount: number = PRIMARY_NAV_PIN_COUNT,
  mode: PrimaryNavChromeMode = 'topbar',
  inMore: readonly PrimaryNavSlotId[] = [],
): PrimaryNavSlotId[] {
  const n = normalizePrimaryNavPinCount(pinCount, pinCountCeilingFor(mode))
  if (mode === 'sidebar') {
    const pinned = new Set(pinnedPrimaryNavSlots(order, gates, hidden, n, mode, inMore))
    return availablePrimaryNavSlots(order, gates, hidden, mode).filter((id) => !pinned.has(id))
  }
  return availablePrimaryNavSlots(order, gates, hidden, mode).slice(n)
}

/** Clamp a preferred pin-slot count (1…max). Top/bottom bars default max is 12. */
export function normalizePrimaryNavPinCount(
  raw: unknown,
  max: number = PRIMARY_NAV_PIN_COUNT_MAX,
): number {
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(n)) return PRIMARY_NAV_PIN_COUNT
  const ceiling = Math.max(1, Math.floor(max))
  return Math.max(1, Math.min(ceiling, Math.round(n)))
}

/**
 * How many pin slots fit in the mobile bottom bar (excluding More).
 * Uses a minimum tab width so labels/icons do not crush together.
 */
export function maxBottomNavPins(barWidthPx: number): number {
  if (!(barWidthPx > 0)) return PRIMARY_NAV_PIN_COUNT
  const slots = Math.floor(barWidthPx / PRIMARY_NAV_BOTTOM_MIN_TAB_PX)
  return Math.max(1, Math.min(PRIMARY_NAV_PIN_COUNT_MAX, slots - 1))
}

/**
 * How many pin slots fit in the desktop left sidebar (excluding More).
 * Uses a minimum row height so labels stay tappable — not the top-bar max of 12.
 */
export function maxSidebarNavPins(availableHeightPx: number): number {
  if (!(availableHeightPx > 0)) return PRIMARY_NAV_SIDEBAR_SLOT_MAX
  const slots = Math.floor(availableHeightPx / PRIMARY_NAV_SIDEBAR_MIN_ROW_PX)
  return Math.max(1, Math.min(PRIMARY_NAV_SIDEBAR_SLOT_MAX, slots - 1))
}

/** Preferred count limited by what the current chrome can physically hold. */
export function resolvePrimaryNavPinCount(
  preferred: number,
  fitCapacity: number,
  mode: PrimaryNavChromeMode = 'topbar',
): number {
  const ceiling = pinCountCeilingFor(mode)
  const pref = normalizePrimaryNavPinCount(preferred, ceiling)
  const fit = Math.max(1, Math.floor(fitCapacity))
  return Math.max(1, Math.min(pref, fit, ceiling))
}

export {
  DESKTOP_NAV_MQ,
  DESKTOP_SIDEBAR_NAV_WIDTH_EXPANDED_PX,
  DESKTOP_SIDEBAR_NAV_WIDTH_COLLAPSED_PX,
  desktopSidebarNavWidthPx,
  desktopSidebarNavWidthCss,
  estimateInitialNavFitCapacity,
  fitNavPinsToWidth,
  pinnedPrimaryNavIds,
  morePrimaryNavIds,
  primaryNavIdForRouteName,
  movePrimaryNavId,
  movePrimaryNavSlotId,
  moveAvailablePrimaryNavId,
  moveAvailablePrimaryNavSlotId,
} from './primaryNavRuntime'

