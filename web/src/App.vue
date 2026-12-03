<script setup lang="ts">
/**
 * Root shell: primary navigation, offline ribbon, PWA install/update toasts,
 * global snackbar, and routed main content.
 */
import { onMounted, onUnmounted, computed, ref, watch, nextTick, defineAsyncComponent } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { useFavoritesStore } from './stores/favorites'
import { useQueueStore } from './stores/queue'
import { useOfflineLibraryStore } from './stores/offlineLibrary'
import { useOfflineModeStore } from './stores/offlineMode'
import { usePreferencesStore } from './stores/preferences'
import { useSnackbarStore } from './stores/snackbar'
import CacheTransferDetailsDialog from './components/CacheTransferDetailsDialog.vue'
import {
  driveCacheSyncState,
  driveCacheTransferLabel,
  isDriveCacheTransferActive,
} from './lib/google/driveCacheSync'
import { formatBytes } from './offline/storageEstimate'
import { goTagBack, tagBackLabel } from './lib/tagReturn'
import {
  useReconnectCaches,
  reconnectMediaPromptVisible,
  reconnectMediaPlan,
  reconnectMediaBusy,
  reconnectMediaPromptMessage,
  reconnectMediaPromptActionLabel,
  acceptReconnectMediaPrompt,
  dismissReconnectMediaPrompt,
} from './composables/useReconnectCaches'
import { useOfflineBanner } from './composables/useOfflineBanner'
import {
  startPwaInstallListeners,
  stopPwaInstallListeners,
} from './composables/usePwaInstall'
import { restoreScrollAfterPwaReload } from './lib/deferredPwaUpdate'
import { usePwaAppUpdateRegistration } from './composables/usePwaAppUpdateRegistration'
import { browseScrollIntent } from './router'
import { isPitchPipePianoLayout } from './audio/pitchPlayer'
import {
  PRIMARY_NAV_ITEMS,
  availablePrimaryNavSlots,
  fitNavPinsToWidth,
  DESKTOP_NAV_MQ,
  desktopSidebarNavWidthCss,
  estimateInitialNavFitCapacity,
  isPrimaryNavId,
  maxBottomNavPins,
  maxSidebarNavPins,
  pinnedPrimaryNavSlots,
  preferredPinCountForLayout,
  primaryNavIdForRouteName,
  resolvePrimaryNavPinCount,
  type PrimaryNavChromeMode,
  type PrimaryNavGates,
  type PrimaryNavSlotId,
} from './lib/primaryNav'
import { setPrimaryNavFitCapacity } from './lib/primaryNavFit'
import AboutDialog from './components/AboutDialog.vue'
import AppAccountControl from './components/AppAccountControl.vue'
import AppMoreMenu from './components/AppMoreMenu.vue'
import CollectionPickerSheet from './components/CollectionPickerSheet.vue'
import LocalGroupPickerSheet from './components/LocalGroupPickerSheet.vue'
import PrimaryNavIcon from './components/PrimaryNavIcon.vue'
import AppNotifications from './components/AppNotifications.vue'
import { useLocalReceiveUiStore } from './stores/localReceiveUi'

const LocalReceiveDuplicateDialog = defineAsyncComponent(
  () => import('./components/LocalReceiveDuplicateDialog.vue'),
)
const OfflineOpticalTransferPrompt = defineAsyncComponent(
  () => import('./components/OfflineOpticalTransferPrompt.vue'),
)
const DriveSyncConflictDialog = defineAsyncComponent(
  () => import('./components/DriveSyncConflictDialog.vue'),
)
const favorites = useFavoritesStore()
const queue = useQueueStore()
const offlineLib = useOfflineLibraryStore()
const offlineMode = useOfflineModeStore()
const prefs = usePreferencesStore()
const snackbar = useSnackbarStore()
const localReceiveUi = useLocalReceiveUiStore()
const route = useRoute()
const router = useRouter()
useReconnectCaches()
const { message: offlineBannerMessage } = useOfflineBanner()

function pushStoreError(msg: string | null, clear: () => void): void {
  if (!msg) return
  snackbar.show(msg, { tone: 'error', onDismiss: clear })
}

watch(
  () => offlineLib.error,
  (msg) => pushStoreError(msg, () => offlineLib.clearError()),
)
watch(
  () => queue.error,
  (msg) => pushStoreError(msg, () => queue.clearError()),
)
watch(
  () => favorites.error,
  (msg) => pushStoreError(msg, () => favorites.clearError()),
)
const onTagPage = computed(() => route.name === 'tag')
/** Pitch Pipe piano layout uses the full main column (not the 960px reading measure). */
const mainWide = computed(
  () => route.name === 'pitch-pipe' && isPitchPipePianoLayout(prefs.pitchPipeLayout),
)
const backLabel = computed(() => tagBackLabel(route))
const aboutOpen = ref(false)
const moreOpen = ref(false)

const primaryNavGates = computed(
  (): PrimaryNavGates => ({
    localLibraryEnabled: prefs.localLibraryEnabled,
    singTogetherEnabled: prefs.singTogetherEnabled,
    tagStudioEnabled: prefs.tagRollEnabled,
    webrtcTransferEnabled: prefs.webrtcTransferEnabled,
    digitalTunerEnabled: prefs.digitalTunerEnabled,
  }),
)

const desktopNav = ref(
  typeof window !== 'undefined' && window.matchMedia(DESKTOP_NAV_MQ).matches,
)

/** Desktop left-rail layout (settings toggle); mobile always uses bottom tabs. */
const useDesktopSidebar = computed(
  () => desktopNav.value && prefs.primaryNavDesktopSidebar,
)

/** Runtime chrome mode: sidebar on desktop when enabled, otherwise top/bottom bars. */
const chromeMode = computed((): PrimaryNavChromeMode =>
  useDesktopSidebar.value ? 'sidebar' : 'topbar',
)

const activeNavLayout = computed(() => prefs.primaryNavLayouts[chromeMode.value])

const preferredActivePinCount = computed(() =>
  preferredPinCountForLayout(activeNavLayout.value, chromeMode.value),
)

const navFitCapacity = ref(
  estimateInitialNavFitCapacity(prefs.preferredPrimaryNavPinCount, {
    desktopSidebar: prefs.primaryNavDesktopSidebar,
  }),
)

const effectivePinCount = computed(() =>
  resolvePrimaryNavPinCount(
    preferredActivePinCount.value,
    navFitCapacity.value,
    chromeMode.value,
  ),
)

const pinnedNavSlots = computed(() =>
  pinnedPrimaryNavSlots(
    activeNavLayout.value.order,
    primaryNavGates.value,
    activeNavLayout.value.hidden,
    effectivePinCount.value,
    chromeMode.value,
    activeNavLayout.value.inMore,
  ),
)

/** Route destinations pinned in the active chrome (excludes Sing/Offline toggles). */
const pinnedNavIds = computed(() =>
  pinnedNavSlots.value.filter(isPrimaryNavId),
)

const pinnedNavItems = computed(() => pinnedNavIds.value.map((id) => PRIMARY_NAV_ITEMS[id]))

/** Preferred pins (pre-fit) — used when estimating desktop topnav capacity. */
const preferredPinItems = computed(() => {
  const preferred = preferredPinCountForLayout(prefs.primaryNavLayouts.topbar, 'topbar')
  return availablePrimaryNavSlots(
    prefs.primaryNavLayouts.topbar.order,
    primaryNavGates.value,
    prefs.primaryNavLayouts.topbar.hidden,
    'topbar',
  )
    .filter(isPrimaryNavId)
    .slice(0, preferred)
    .map((id) => PRIMARY_NAV_ITEMS[id])
})

const topnavRef = ref<HTMLElement | null>(null)
const topnavMeasureRef = ref<HTMLElement | null>(null)
const bottomNavRef = ref<HTMLElement | null>(null)
const sideNavRef = ref<HTMLElement | null>(null)
let navFitMeasuring = false
let navFitPending = false
let navFitRaf = 0
/** Last desktop topnav slot width we fitted against (px). */
let lastDesktopAvailPx = 0
/** Force a full recompute on the next desktop measure (prefs/order changed). */
let desktopFitReset = true

const sidebarCollapsed = computed(() => prefs.primaryNavDesktopSidebarCollapsed)

function publishSidebarWidth(): void {
  if (typeof document === 'undefined') return
  document.documentElement.style.setProperty(
    '--sidebar-nav-w',
    useDesktopSidebar.value
      ? desktopSidebarNavWidthCss(prefs.primaryNavDesktopSidebarCollapsed)
      : '0px',
  )
}

function sideLinkTitle(label: string, desc: string): string {
  return sidebarCollapsed.value ? label : desc
}

/**
 * Fit preferred pin buttons + More into the visible topnav width using the
 * off-screen measure row (drop from the right). Returns -1 if the probe
 * did not lay out usable widths.
 */
function fitDesktopPinsFromMeasure(avail: number): number {
  const measure = topnavMeasureRef.value
  if (!measure || avail <= 0) return -1
  const kids = [...measure.children] as HTMLElement[]
  if (kids.length < 2) return -1
  const gap =
    parseFloat(getComputedStyle(measure).columnGap || getComputedStyle(measure).gap) || 6.4
  // offsetWidth = layout px (matches nav.clientWidth under html zoom).
  const moreW = kids[kids.length - 1]!.offsetWidth
  const pinWidths = kids.slice(0, -1).map((el) => el.offsetWidth)
  if (!(moreW > 0) || pinWidths.some((w) => !(w > 0))) return -1
  return fitNavPinsToWidth(pinWidths, moreW, gap, avail)
}

/**
 * Desktop fit: one probe read → one capacity write.
 * Shrinking only drops pins; widening may add them back. Never trial-renders
 * intermediate pin counts on the live topnav (that flickered on resize).
 */
function applyDesktopNavFit(preferred: number): void {
  const nav = topnavRef.value
  const avail = nav?.clientWidth ?? 0
  const measured = fitDesktopPinsFromMeasure(avail)

  let next = navFitCapacity.value
  if (measured > 0) {
    if (desktopFitReset) {
      next = Math.min(preferred, measured)
    } else if (avail < lastDesktopAvailPx - 0.5) {
      // Narrower: only remove pins (never re-add while shrinking).
      next = Math.min(navFitCapacity.value, measured, preferred)
    } else if (avail > lastDesktopAvailPx + 0.5) {
      // Wider: allow pins back up to what the probe says fits.
      next = Math.min(preferred, measured)
    } else {
      // Same slot width — still honor a tighter probe (font/badge changes).
      next = Math.min(navFitCapacity.value, measured, preferred)
    }
  } else if (nav && avail > 0 && avail < lastDesktopAvailPx - 0.5 && next > 1) {
    // Probe failed while shrinking: drop one pin as a conservative step.
    next -= 1
  }

  next = Math.max(1, Math.min(preferred, next))
  lastDesktopAvailPx = avail
  desktopFitReset = false
  if (next !== navFitCapacity.value) {
    navFitCapacity.value = next
  }
  setPrimaryNavFitCapacity(navFitCapacity.value)
}

async function remeasurePrimaryNavFit(): Promise<void> {
  if (navFitMeasuring) {
    navFitPending = true
    return
  }
  navFitMeasuring = true
  try {
    const preferred = preferredActivePinCount.value
    if (!desktopNav.value) {
      const el = bottomNavRef.value
      const width = el?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 0)
      const fit = maxBottomNavPins(width)
      const next = Math.min(
        preferredPinCountForLayout(prefs.primaryNavLayouts.topbar, 'topbar'),
        fit,
      )
      if (next !== navFitCapacity.value) navFitCapacity.value = next
      setPrimaryNavFitCapacity(navFitCapacity.value)
      desktopFitReset = true
      lastDesktopAvailPx = 0
      return
    }

    if (useDesktopSidebar.value) {
      await nextTick()
      const el = sideNavRef.value
      const height =
        el?.clientHeight ||
        (typeof window !== 'undefined' ? Math.max(0, window.innerHeight - 56) : 0)
      const next = Math.min(preferred, maxSidebarNavPins(height))
      if (next !== navFitCapacity.value) navFitCapacity.value = next
      setPrimaryNavFitCapacity(navFitCapacity.value)
      desktopFitReset = true
      lastDesktopAvailPx = 0
      return
    }

    // Let the off-screen probe reflect current labels/order, then fit once.
    await nextTick()
    applyDesktopNavFit(preferredPinCountForLayout(prefs.primaryNavLayouts.topbar, 'topbar'))
  } finally {
    navFitMeasuring = false
    if (navFitPending) {
      navFitPending = false
      schedulePrimaryNavFitMeasure()
    }
  }
}

function schedulePrimaryNavFitMeasure(): void {
  if (typeof window === 'undefined') return
  if (navFitRaf) cancelAnimationFrame(navFitRaf)
  navFitRaf = requestAnimationFrame(() => {
    navFitRaf = 0
    void remeasurePrimaryNavFit()
  })
}

let desktopNavMq: MediaQueryList | null = null
let navFitResizeObserver: ResizeObserver | null = null

function onDesktopNavMq(ev: MediaQueryListEvent): void {
  desktopNav.value = ev.matches
  publishSidebarWidth()
  schedulePrimaryNavFitMeasure()
}

const moreNavActive = computed(() => {
  const id = primaryNavIdForRouteName(route.name)
  if (!id) return false
  return !pinnedNavIds.value.includes(id)
})

function toggleSidebarSingMode(): void {
  const next = !prefs.singMode
  prefs.setSingMode(next)
  snackbar.show(
    next ? 'Tags open in the fullscreen sheet' : 'Tags open on the tag page',
    {
      title: next ? 'Sing Mode On' : 'Sing Mode Off',
      tone: 'ok',
      ms: 2200,
      placement: 'center',
    },
  )
}

function toggleSidebarOfflineMode(): void {
  const next = !offlineMode.manualOffline
  offlineMode.setManualOffline(next)
  if (next) {
    snackbar.show('Using cached content only', {
      title: 'Offline Mode On',
      tone: 'ok',
      ms: 2200,
      placement: 'center',
    })
    return
  }
  snackbar.show(
    offlineMode.offline ? 'Still no network connection' : 'Back to live catalog and downloads',
    {
      title: 'Offline Mode Off',
      tone: 'ok',
      ms: 2200,
      placement: 'center',
    },
  )
}

function toggleMore(): void {
  moreOpen.value = !moreOpen.value
}

function closeMore(): void {
  moreOpen.value = false
}

function isPinnedNavActive(id: PrimaryNavSlotId): boolean {
  if (!isPrimaryNavId(id)) return false
  if (id === 'browse') return route.name === 'home' || route.name === 'tag'
  return primaryNavIdForRouteName(route.name) === id
}

function onPinnedNavClick(id: PrimaryNavSlotId, e: Event): void {
  if (id === 'browse') onBrowseNavClick(e)
}

/** Return to Browse/Favorites/… (not a previous tag from Prev/Next). */
function goBack(): void {
  goTagBack(router, route)
}

/** Browse nav from a tag should restore list scroll (same as ← Back), not a bare `/`. */
function onBrowseNavClick(e: Event): void {
  if (route.name !== 'tag') return
  e.preventDefault()
  goTagBack(router, route)
}

usePwaAppUpdateRegistration()

const topEl = ref<HTMLElement | null>(null)
const chromeOverlayEl = ref<HTMLElement | null>(null)
const chromeClusterEl = ref<HTMLElement | null>(null)
/** Sidebar: dock account+notifications into a top row when they'd cover main content. */
const chromeDocked = ref(false)
let headerResizeObserver: ResizeObserver | null = null
let chromeOverlayResizeObserver: ResizeObserver | null = null
let chromeDockRaf = 0

const CHROME_FLOAT_GAP_PX = 12
const CHROME_UNDOCK_SLACK_PX = 48

function measureFloatingChromeWidthPx(): number {
  const cluster = chromeClusterEl.value
  if (!cluster) return 0
  // Cluster stays content-sized in both modes — never measure the full docked bar width.
  return cluster.offsetWidth
}

/** Right edge of the content column (mirrors `.app.desktop-sidebar main` rules). */
function projectedMainRightPx(): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 0
  const sidebarRaw = getComputedStyle(document.documentElement).getPropertyValue('--sidebar-nav-w')
  const sidebarW = Number.parseFloat(sidebarRaw) || 0
  const avail = Math.max(0, window.innerWidth - sidebarW)
  const main = document.getElementById('main')
  if (main?.classList.contains('main-wide')) return window.innerWidth
  const width = Math.min(960, avail)
  const marginLeft = sidebarW + Math.max(0, (avail - width) / 2)
  return marginLeft + width
}

function updateChromeDock(): void {
  if (!useDesktopSidebar.value) {
    if (chromeDocked.value) chromeDocked.value = false
    publishHeaderHeight()
    return
  }
  const chromeW = measureFloatingChromeWidthPx()
  if (chromeW <= 0) {
    if (chromeDocked.value) chromeDocked.value = false
    publishHeaderHeight()
    return
  }
  const rightInset = 12 // ~0.75rem
  const floatLeft = window.innerWidth - rightInset - chromeW
  const mainRight = projectedMainRightPx()
  const overlaps = mainRight > floatLeft - CHROME_FLOAT_GAP_PX
  if (chromeDocked.value) {
    if (mainRight <= floatLeft - CHROME_FLOAT_GAP_PX - CHROME_UNDOCK_SLACK_PX) {
      chromeDocked.value = false
    }
  } else if (overlaps) {
    chromeDocked.value = true
  }
  publishHeaderHeight()
}

function scheduleChromeDockUpdate(): void {
  if (typeof window === 'undefined') return
  if (chromeDockRaf) cancelAnimationFrame(chromeDockRaf)
  chromeDockRaf = requestAnimationFrame(() => {
    chromeDockRaf = 0
    updateChromeDock()
  })
}

function publishHeaderHeight(): void {
  if (typeof document === 'undefined') return
  if (useDesktopSidebar.value) {
    // Floating chrome does not reserve space; docked chrome becomes the sticky top band.
    if (chromeDocked.value && chromeOverlayEl.value) {
      const h = Math.ceil(chromeOverlayEl.value.offsetHeight || 0)
      document.documentElement.style.setProperty('--header-h', `${h}px`)
    } else {
      document.documentElement.style.setProperty('--header-h', '0px')
    }
    return
  }
  const el = topEl.value
  if (!el) return
  // Use layout height (offsetHeight), not getBoundingClientRect — CSS `zoom` on
  // <html> inflates GBR and over-pads sticky browse chrome until cards vanish.
  const h = Math.ceil(el.offsetHeight || el.getBoundingClientRect().height)
  document.documentElement.style.setProperty('--header-h', `${h}px`)
}

/** Blur text fields when tapping non-editable UI so the caret doesn’t stick around. */
function blurTextFieldOnOutsidePointer(e: PointerEvent): void {
  const t = e.target
  if (!(t instanceof Element)) return
  if (t.closest('input, textarea, select, [contenteditable="true"], .user-select-text')) return
  const ae = document.activeElement
  if (!(ae instanceof HTMLElement)) return
  if (!ae.matches('input, textarea, select, [contenteditable="true"]')) return
  ae.blur()
}

onMounted(() => {
  void favorites.ensureLoaded()
  void offlineLib.loadManifests()
  startPwaInstallListeners()
  // Don't let a deferred-SW scroll snapshot fight Browse reload-at-top.
  if (browseScrollIntent !== 'top') {
    restoreScrollAfterPwaReload()
  }
  document.addEventListener('pointerdown', blurTextFieldOnOutsidePointer, true)
  publishHeaderHeight()
  if (typeof ResizeObserver !== 'undefined') {
    if (topEl.value && !useDesktopSidebar.value) {
      headerResizeObserver = new ResizeObserver(() => {
        publishHeaderHeight()
        schedulePrimaryNavFitMeasure()
      })
      headerResizeObserver.observe(topEl.value)
    }
    navFitResizeObserver = new ResizeObserver(() => schedulePrimaryNavFitMeasure())
    // Bottom bar width only (mobile). Do not observe the live topnav — changing
    // pin count would re-trigger fit and flicker. Desktop uses header RO + window resize.
    if (bottomNavRef.value) navFitResizeObserver.observe(bottomNavRef.value)
    if (sideNavRef.value) navFitResizeObserver.observe(sideNavRef.value)
    chromeOverlayResizeObserver = new ResizeObserver(() => scheduleChromeDockUpdate())
    // Observe the control cluster (not the full docked bar) so docking does not
    // re-enter via a full-width resize notification.
    if (chromeClusterEl.value) chromeOverlayResizeObserver.observe(chromeClusterEl.value)
    const mainEl = document.getElementById('main')
    if (mainEl) chromeOverlayResizeObserver.observe(mainEl)
  }
  if (typeof window.matchMedia === 'function') {
    desktopNavMq = window.matchMedia(DESKTOP_NAV_MQ)
    desktopNav.value = desktopNavMq.matches
    desktopNavMq.addEventListener('change', onDesktopNavMq)
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', schedulePrimaryNavFitMeasure)
    window.addEventListener('resize', scheduleChromeDockUpdate)
  }
  publishSidebarWidth()
  schedulePrimaryNavFitMeasure()
  scheduleChromeDockUpdate()
})

onUnmounted(() => {
  stopPwaInstallListeners()
  document.removeEventListener('pointerdown', blurTextFieldOnOutsidePointer, true)
  window.removeEventListener('resize', schedulePrimaryNavFitMeasure)
  window.removeEventListener('resize', scheduleChromeDockUpdate)
  headerResizeObserver?.disconnect()
  headerResizeObserver = null
  chromeOverlayResizeObserver?.disconnect()
  chromeOverlayResizeObserver = null
  navFitResizeObserver?.disconnect()
  navFitResizeObserver = null
  if (navFitRaf) cancelAnimationFrame(navFitRaf)
  navFitRaf = 0
  if (chromeDockRaf) cancelAnimationFrame(chromeDockRaf)
  chromeDockRaf = 0
  desktopNavMq?.removeEventListener('change', onDesktopNavMq)
  desktopNavMq = null
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--sidebar-nav-w', '0px')
  }
})

watch(
  () => [
    preferredActivePinCount.value,
    activeNavLayout.value.order.join(','),
    activeNavLayout.value.hidden.join(','),
    activeNavLayout.value.inMore.join(','),
    prefs.primaryNavDesktopSidebar,
    prefs.primaryNavDesktopSidebarCollapsed,
    primaryNavGates.value.localLibraryEnabled,
    primaryNavGates.value.singTogetherEnabled,
    primaryNavGates.value.tagStudioEnabled,
    primaryNavGates.value.webrtcTransferEnabled,
    primaryNavGates.value.digitalTunerEnabled,
    offlineMode.manualOffline,
    queue.count,
  ],
  () => {
    desktopFitReset = true
    publishSidebarWidth()
    schedulePrimaryNavFitMeasure()
    scheduleChromeDockUpdate()
  },
)

watch(useDesktopSidebar, async (on) => {
  publishSidebarWidth()
  await nextTick()
  if (on) {
    headerResizeObserver?.disconnect()
    headerResizeObserver = null
    if (chromeClusterEl.value && chromeOverlayResizeObserver) {
      chromeOverlayResizeObserver.observe(chromeClusterEl.value)
    }
    publishHeaderHeight()
    if (sideNavRef.value && navFitResizeObserver) {
      navFitResizeObserver.observe(sideNavRef.value)
    }
  } else {
    chromeDocked.value = false
    publishHeaderHeight()
    if (typeof ResizeObserver !== 'undefined' && topEl.value && !headerResizeObserver) {
      headerResizeObserver = new ResizeObserver(() => {
        publishHeaderHeight()
        schedulePrimaryNavFitMeasure()
      })
      headerResizeObserver.observe(topEl.value)
    }
  }
  schedulePrimaryNavFitMeasure()
  scheduleChromeDockUpdate()
})

watch(chromeDocked, async () => {
  await nextTick()
  publishHeaderHeight()
})

watch(
  () => mainWide.value,
  () => scheduleChromeDockUpdate(),
)

const bottomNavCols = computed(() => pinnedNavItems.value.length + 1)

/** User hid the pack / Drive transfer progress snack; transfer keeps running. */
const packProgressSnackHidden = ref(false)
const transferDetailsOpen = ref(false)

const packDownloadActive = computed(
  () =>
    offlineLib.sheetsStatus === 'running' ||
    offlineLib.audioStatus === 'running' ||
    offlineLib.packSyncBusy,
)

const driveCacheTransferActive = computed(() => isDriveCacheTransferActive())

const showPackProgressSnack = computed(
  () =>
    (packDownloadActive.value || driveCacheTransferActive.value) &&
    !packProgressSnackHidden.value,
)

const packProgressSnackPct = computed(() => {
  if (driveCacheTransferActive.value) {
    if (driveCacheSyncState.total <= 0) return 0
    return Math.min(
      100,
      Math.round((driveCacheSyncState.done / driveCacheSyncState.total) * 100),
    )
  }
  const sheetsOn = offlineLib.sheetsStatus === 'running'
  const audioOn = offlineLib.audioStatus === 'running'
  const sheetsRatio = offlineLib.sheetsProgress?.ratio ?? 0
  const audioRatio = offlineLib.audioProgress?.ratio ?? 0
  if (sheetsOn && audioOn) return Math.round(((sheetsRatio + audioRatio) / 2) * 100)
  if (sheetsOn) return Math.round(sheetsRatio * 100)
  if (audioOn) return Math.round(audioRatio * 100)
  return 0
})

const packProgressSnackLabel = computed(() => {
  // Prefer Drive source/destination labels while a Drive transfer is active.
  if (driveCacheTransferActive.value) {
    return driveCacheTransferLabel() || 'Google Drive song cache…'
  }
  const sheetsOn = offlineLib.sheetsStatus === 'running'
  const audioOn = offlineLib.audioStatus === 'running'
  if (offlineLib.packSyncBusy && !sheetsOn && !audioOn) {
    return 'Syncing offline library from SingTags…'
  }
  if (sheetsOn && audioOn) {
    return `Downloading from SingTags… ${packProgressSnackPct.value}%`
  }
  if (sheetsOn) {
    return (
      offlineLib.sheetsProgress?.label ||
      `Downloading sheets from SingTags… ${packProgressSnackPct.value}%`
    )
  }
  if (audioOn) {
    return (
      offlineLib.audioProgress?.label ||
      `Downloading tracks from SingTags… ${packProgressSnackPct.value}%`
    )
  }
  return 'Downloading from SingTags…'
})

function dismissPackProgressSnack(): void {
  packProgressSnackHidden.value = true
}

function revealPackProgressSnack(): void {
  packProgressSnackHidden.value = false
}

watch(
  [
    () => offlineLib.sheetsStatus,
    () => offlineLib.audioStatus,
    () => offlineLib.packSyncBusy,
    () => driveCacheSyncState.status,
  ],
  ([sheets, audio, busy, driveStatus], prev) => {
    const [prevSheets, prevAudio, prevBusy, prevDrive] = prev ?? [
      sheets,
      audio,
      busy,
      driveStatus,
    ]
    const wasPack = prevSheets === 'running' || prevAudio === 'running' || Boolean(prevBusy)
    const isPack = sheets === 'running' || audio === 'running' || Boolean(busy)
    const wasDrive =
      prevDrive === 'hydrating' || prevDrive === 'uploading' || prevDrive === 'invalidating'
    const isDrive =
      driveStatus === 'hydrating' ||
      driveStatus === 'uploading' ||
      driveStatus === 'invalidating'
    if ((isPack && !wasPack) || (isDrive && !wasDrive)) {
      // New download/sync — show the snack even if the previous run was dismissed.
      packProgressSnackHidden.value = false
      return
    }
    if (!isPack && wasPack && !isDrive) {
      packProgressSnackHidden.value = true
      const finishedOk =
        (prevSheets === 'running' && sheets === 'done') ||
        (prevAudio === 'running' && audio === 'done') ||
        (Boolean(prevBusy) && !busy && (sheets === 'done' || audio === 'done'))
      if (finishedOk) {
        snackbar.show('Offline library updated from SingTags — see Settings for details.', {
          tone: 'ok',
          ms: 6_000,
        })
      }
    }
    if (!isDrive && wasDrive && !isPack) {
      packProgressSnackHidden.value = true
      const msg = driveCacheSyncState.message
      if (driveStatus === 'error') {
        snackbar.show(msg || 'Google Drive song-cache sync failed', {
          title: 'Google Drive',
          tone: 'error',
          ms: 7_000,
        })
      } else if (msg && /Uploaded|Restored/i.test(msg)) {
        snackbar.show(msg, {
          title: 'Google Drive',
          tone: 'ok',
          ms: 5_000,
        })
      }
    }
  },
)

async function downloadSheetsFromPrompt(): Promise<void> {
  revealPackProgressSnack()
  await offlineLib.dismissSheetsPrompt()
  await offlineLib.startPack('sheets')
}

async function syncPacksFromPrompt(): Promise<void> {
  if (offlineLib.packSyncBusy) return
  revealPackProgressSnack()
  await offlineLib.syncMissingPacks()
}

async function acceptReconnectPrompt(): Promise<void> {
  if (reconnectMediaBusy.value) return
  revealPackProgressSnack()
  await acceptReconnectMediaPrompt()
}
</script>

<template>
  <div class="app" :class="{ 'desktop-sidebar': useDesktopSidebar }">
    <header v-if="!useDesktopSidebar" ref="topEl" class="top">
      <button
        v-if="onTagPage"
        type="button"
        class="top-back"
        :title="backLabel"
        @click="goBack"
      >{{ backLabel }}</button>
      <div class="brand-cluster">
        <RouterLink class="brand" to="/">
          <span class="brand-lockup">
            <span class="brand-name">SingTags</span>
            <span class="brand-tagline">Barbershop tags… fast.</span>
          </span>
        </RouterLink>
        <button
          type="button"
          class="about-btn"
          aria-label="About SingTags"
          title="About SingTags"
          @click="aboutOpen = true"
        >
          i
        </button>
      </div>
      <div v-if="offlineMode.manualOffline" class="top-mid">
        <div
          class="offline-ribbon"
          role="status"
        >
          <span
            class="offline-ribbon-label offline-ribbon-label-static"
            title="Offline mode — using cached content only. Click × to go back online."
          >Offline</span>
          <button
            type="button"
            class="offline-ribbon-label offline-ribbon-go-online"
            title="Offline mode — using cached content only. Click to go back online."
            aria-label="Go online"
            @click="offlineMode.setManualOffline(false)"
          >
            Offline
          </button>
          <button
            type="button"
            class="offline-ribbon-dismiss"
            aria-label="Go online"
            title="Go online"
            @click="offlineMode.setManualOffline(false)"
          >
            ×
          </button>
        </div>
      </div>
      <div class="top-end">
        <nav
          v-if="!useDesktopSidebar"
          ref="topnavRef"
          class="topnav"
          aria-label="Primary"
        >
          <RouterLink
            v-for="item in pinnedNavItems"
            :key="item.id"
            class="btn btn-ghost"
            :class="{ 'router-link-active': isPinnedNavActive(item.id) }"
            :to="item.path"
            @click="onPinnedNavClick(item.id, $event)"
          >{{ item.label }}</RouterLink>
          <button
            type="button"
            class="btn btn-ghost more-btn"
            :class="{ on: moreOpen || moreNavActive }"
            aria-haspopup="menu"
            :aria-expanded="moreOpen"
            aria-label="More"
            title="More"
            @click="toggleMore"
          >
            <span class="more-icon" aria-hidden="true">☰</span>
            <span v-if="prefs.zipExportsEnabled && queue.count" class="n">{{ queue.count }}</span>
          </button>
        </nav>
        <!-- Desktop-only Google account (outside configurable pins). Mobile: More → Log in. -->
        <AppAccountControl />
        <AppNotifications />
      </div>
    </header>
    <!-- Off-screen: full preferred pin set + More for width-budget fitting (outside clipped header). -->
    <nav
      v-if="!useDesktopSidebar"
      ref="topnavMeasureRef"
      class="topnav-measure"
      aria-hidden="true"
    >
      <span
        v-for="item in preferredPinItems"
        :key="`m-${item.id}`"
        class="btn btn-ghost"
      >{{ item.label }}</span>
      <span class="btn btn-ghost more-btn">
        <span class="more-icon" aria-hidden="true">☰</span>
        <span v-if="prefs.zipExportsEnabled && queue.count" class="n">{{ queue.count }}</span>
      </span>
    </nav>
    <nav
      v-if="useDesktopSidebar"
      ref="sideNavRef"
      class="side-nav"
      :class="{ collapsed: sidebarCollapsed }"
      aria-label="Primary"
    >
      <div class="side-brand">
        <RouterLink
          v-if="!sidebarCollapsed"
          class="side-brand-link"
          to="/"
          title="SingTags — Barbershop tags… fast."
          aria-label="SingTags home"
        >
          <span class="side-brand-copy">
            <span class="side-brand-name">SingTags</span>
            <span class="side-brand-tagline">Barbershop tags… fast.</span>
          </span>
        </RouterLink>
        <button
          type="button"
          class="about-btn side-about"
          aria-label="About SingTags"
          title="About SingTags"
          @click="aboutOpen = true"
        >
          i
        </button>
      </div>
      <div
        v-if="offlineMode.manualOffline"
        class="side-offline"
        role="status"
      >
        <button
          type="button"
          class="side-offline-btn"
          title="Offline mode — using cached content only. Click to go back online."
          aria-label="Go online"
          @click="offlineMode.setManualOffline(false)"
        >
          <span class="side-offline-label">{{ sidebarCollapsed ? 'Off' : 'Offline' }}</span>
          <span v-if="!sidebarCollapsed" class="side-offline-x" aria-hidden="true">×</span>
        </button>
      </div>
      <template v-for="slotId in pinnedNavSlots" :key="slotId">
        <label
          v-if="slotId === 'sing-mode'"
          class="side-link side-toggle"
          :class="{ on: prefs.singMode }"
          :title="sideLinkTitle(PRIMARY_NAV_ITEMS['sing-mode'].label, PRIMARY_NAV_ITEMS['sing-mode'].desc)"
        >
          <PrimaryNavIcon :item="PRIMARY_NAV_ITEMS['sing-mode']" icon-class="side-ico" />
          <span v-if="!sidebarCollapsed" class="side-label">{{
            PRIMARY_NAV_ITEMS['sing-mode'].label
          }}</span>
          <input
            type="checkbox"
            class="side-switch"
            role="switch"
            :checked="prefs.singMode"
            :aria-checked="prefs.singMode"
            aria-label="Sing mode"
            @change="toggleSidebarSingMode"
          />
          <span v-if="sidebarCollapsed" class="side-tip" aria-hidden="true">{{
            PRIMARY_NAV_ITEMS['sing-mode'].label
          }}</span>
        </label>
        <label
          v-else-if="slotId === 'offline-mode'"
          class="side-link side-toggle"
          :class="{ on: offlineMode.manualOffline }"
          :title="
            sideLinkTitle(
              PRIMARY_NAV_ITEMS['offline-mode'].label,
              PRIMARY_NAV_ITEMS['offline-mode'].desc,
            )
          "
        >
          <PrimaryNavIcon :item="PRIMARY_NAV_ITEMS['offline-mode']" icon-class="side-ico" />
          <span v-if="!sidebarCollapsed" class="side-label">{{
            PRIMARY_NAV_ITEMS['offline-mode'].label
          }}</span>
          <input
            type="checkbox"
            class="side-switch"
            role="switch"
            :checked="offlineMode.manualOffline"
            :aria-checked="offlineMode.manualOffline"
            aria-label="Offline mode"
            @change="toggleSidebarOfflineMode"
          />
          <span v-if="sidebarCollapsed" class="side-tip" aria-hidden="true">{{
            PRIMARY_NAV_ITEMS['offline-mode'].label
          }}</span>
        </label>
        <RouterLink
          v-else
          class="side-link"
          :class="{
            'router-link-active': isPinnedNavActive(slotId),
            'side-link-wrap': slotId === 'queue',
          }"
          :to="PRIMARY_NAV_ITEMS[slotId].path"
          :title="sideLinkTitle(PRIMARY_NAV_ITEMS[slotId].label, PRIMARY_NAV_ITEMS[slotId].desc)"
          :aria-label="PRIMARY_NAV_ITEMS[slotId].label"
          @click="onPinnedNavClick(slotId, $event)"
        >
          <PrimaryNavIcon :item="PRIMARY_NAV_ITEMS[slotId]" icon-class="side-ico" />
          <span
            v-if="!sidebarCollapsed"
            class="side-label"
            :class="{ wrap: slotId === 'queue' }"
            >{{ PRIMARY_NAV_ITEMS[slotId].label }}</span
          >
          <span v-if="sidebarCollapsed" class="side-tip" aria-hidden="true">{{
            PRIMARY_NAV_ITEMS[slotId].label
          }}</span>
        </RouterLink>
      </template>
      <button
        type="button"
        class="side-link more-btn"
        :class="{ on: moreOpen || moreNavActive }"
        aria-haspopup="menu"
        :aria-expanded="moreOpen"
        aria-label="More"
        :title="sideLinkTitle('More', 'More')"
        @click="toggleMore"
      >
        <span class="side-ico" aria-hidden="true">☰</span>
        <span v-if="!sidebarCollapsed" class="side-label">More</span>
        <span v-if="prefs.zipExportsEnabled && queue.count" class="n">{{ queue.count }}</span>
        <span v-if="sidebarCollapsed" class="side-tip" aria-hidden="true">More</span>
      </button>
    </nav>
    <!-- Sidebar: float upper-right when there's room; otherwise dock as a top row above content. -->
    <div
      v-if="useDesktopSidebar"
      ref="chromeOverlayEl"
      class="chrome-overlay"
      :class="{ docked: chromeDocked }"
    >
      <div ref="chromeClusterEl" class="chrome-overlay-cluster">
        <AppAccountControl />
        <AppNotifications />
      </div>
    </div>
    <button
      v-if="useDesktopSidebar"
      type="button"
      class="side-collapse"
      :aria-expanded="!sidebarCollapsed"
      :aria-label="sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'"
      :title="sidebarCollapsed ? 'Show sidebar' : 'Collapse sidebar'"
      @click="prefs.togglePrimaryNavDesktopSidebarCollapsed()"
    >
      <span aria-hidden="true">{{ sidebarCollapsed ? '»' : '«' }}</span>
    </button>
    <div v-if="!offlineMode.manualOffline && offlineBannerMessage" class="offline-banner" role="status">
      <div class="offline-banner-copy">
        <span>{{ offlineBannerMessage }}</span>
        <OfflineOpticalTransferPrompt
          v-if="prefs.opticalTransferEnabled && !offlineLib.catalogCachedAt"
          compact
        />
      </div>
      <RouterLink class="btn btn-ghost" to="/settings?tab=offline">Offline settings</RouterLink>
    </div>
    <AboutDialog :open="aboutOpen" @close="aboutOpen = false" />
    <DriveSyncConflictDialog />
    <AppMoreMenu :open="moreOpen" @close="closeMore" />
    <CollectionPickerSheet
      :open="!!favorites.collectionPickerTagIds?.length"
      :tag-ids="favorites.collectionPickerTagIds ?? []"
      title="Add to collection"
      @close="favorites.clearCollectionPicker()"
      @done="favorites.onCollectionPickerDone"
    />
    <LocalGroupPickerSheet
      :open="!!localReceiveUi.groupPickerEntryIds?.length"
      :entry-ids="localReceiveUi.groupPickerEntryIds ?? []"
      title="Add to group"
      @close="localReceiveUi.closeGroupPicker()"
      @done="localReceiveUi.closeGroupPicker()"
    />
    <LocalReceiveDuplicateDialog />
    <main id="main" :class="{ 'main-wide': mainWide }">
      <RouterView />
    </main>
    <nav
      ref="bottomNavRef"
      class="bottom"
      :class="{ 'bottom-compact': pinnedNavItems.length >= 5 }"
      :style="{ '--bottom-nav-cols': bottomNavCols }"
      aria-label="Mobile"
    >
      <RouterLink
        v-for="item in pinnedNavItems"
        :key="item.id"
        :to="item.path"
        class="tab"
        :class="{ 'router-link-active': isPinnedNavActive(item.id) }"
        @click="onPinnedNavClick(item.id, $event)"
      >
        <PrimaryNavIcon :item="item" icon-class="ico" />
        {{ item.shortLabel }}
      </RouterLink>
      <button
        type="button"
        class="tab more-tab"
        :class="{ on: moreOpen || moreNavActive }"
        aria-haspopup="menu"
        :aria-expanded="moreOpen"
        aria-label="More"
        @click="toggleMore"
      >
        <span class="ico" aria-hidden="true">☰</span>
        More
        <span v-if="prefs.zipExportsEnabled && queue.count" class="n tab-n">{{ queue.count }}</span>
      </button>
    </nav>
    <div
      v-if="reconnectMediaPromptVisible && reconnectMediaPlan && !offlineMode.offline && prefs.browseWelcomeDismissed"
      class="toast toast-wide"
      role="status"
    >
      <span>{{ reconnectMediaPromptMessage(reconnectMediaPlan) }}</span>
      <button
        type="button"
        class="btn btn-primary"
        :disabled="reconnectMediaBusy"
        :aria-busy="reconnectMediaBusy"
        @click="acceptReconnectPrompt"
      >
        {{ reconnectMediaBusy ? 'Downloading…' : reconnectMediaPromptActionLabel }}
      </button>
      <RouterLink class="btn btn-ghost" to="/settings?tab=offline" @click="dismissReconnectMediaPrompt()">
        Offline
      </RouterLink>
      <button type="button" class="btn btn-ghost" @click="dismissReconnectMediaPrompt()">
        Not now
      </button>
    </div>
    <div
      v-else-if="offlineLib.showPackSyncPrompt && !offlineMode.offline && prefs.browseWelcomeDismissed"
      class="toast toast-wide"
      role="status"
    >
      <span>
        New tags are available. Sync missing offline files? Already-cached sheets and tracks stay on
        this device — only what’s missing is downloaded.
      </span>
      <button
        type="button"
        class="btn btn-primary"
        :disabled="offlineLib.packSyncBusy || offlineLib.sheetsStatus === 'running' || offlineLib.audioStatus === 'running'"
        :aria-busy="offlineLib.packSyncBusy"
        @click="syncPacksFromPrompt"
      >
        {{ offlineLib.packSyncBusy ? 'Syncing…' : 'Sync' }}
      </button>
      <RouterLink class="btn btn-ghost" to="/settings?tab=offline" @click="offlineLib.dismissPackSyncPrompt()">
        Settings
      </RouterLink>
      <button type="button" class="btn btn-ghost" @click="offlineLib.dismissPackSyncPrompt()">
        Not now
      </button>
    </div>
    <div
      v-else-if="offlineLib.showSheetsPrompt && !offlineMode.offline && prefs.browseWelcomeDismissed"
      class="toast toast-wide"
      role="status"
    >
      <span>
        Make SingTags work offline? Download songbook sheets
        ({{ formatBytes(offlineLib.sheetsTotalBytes) }}) and optional lo-fi learning tracks
        (~{{ offlineLib.audioBallparkLabel }}). Favorite tags for compact offline Mix audio (64 kbps).
      </span>
      <button type="button" class="btn btn-primary" @click="downloadSheetsFromPrompt">
        Download sheets
      </button>
      <RouterLink class="btn btn-ghost" to="/settings?tab=offline" @click="offlineLib.dismissSheetsPrompt()">
        Settings
      </RouterLink>
      <button type="button" class="btn btn-ghost" @click="offlineLib.dismissSheetsPrompt()">
        Not now
      </button>
    </div>
    <div
      v-if="showPackProgressSnack"
      class="toast toast-wide toast-progress"
      :class="{
        'toast-snack-raised':
          reconnectMediaPromptVisible ||
          offlineLib.showPackSyncPrompt ||
          offlineLib.showSheetsPrompt,
      }"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div class="toast-progress-main">
        <span>{{ packProgressSnackLabel }}</span>
        <div
          class="toast-progress-bar"
          role="progressbar"
          :aria-valuenow="packProgressSnackPct"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-label="packProgressSnackLabel"
        >
          <div class="toast-progress-fill" :style="{ width: `${packProgressSnackPct}%` }" />
        </div>
      </div>
      <button type="button" class="btn btn-ghost" @click="transferDetailsOpen = true">
        Details
      </button>
      <button type="button" class="btn btn-ghost" @click="dismissPackProgressSnack">Dismiss</button>
    </div>
    <CacheTransferDetailsDialog
      :open="transferDetailsOpen"
      @close="transferDetailsOpen = false"
    />
    <Teleport to="body">
      <Transition name="snack-center">
        <div
          v-if="(snackbar.message || snackbar.title) && snackbar.placement === 'center'"
          class="snack-center-root"
        >
          <button
            type="button"
            class="snack-center-backdrop"
            aria-label="Dismiss notification"
            @click="snackbar.dismiss()"
          />
          <div
            class="toast toast-snack toast-center toast-has-title"
            :class="`toast-${snackbar.tone}`"
            :role="snackbar.tone === 'error' ? 'alert' : 'status'"
          >
            <div class="snack-stack">
              <p class="snack-title">{{ snackbar.title }}</p>
              <p v-if="snackbar.message" class="snack-detail">{{ snackbar.message }}</p>
            </div>
            <button
              v-if="snackbar.actionLabel"
              type="button"
              class="btn"
              @click="snackbar.runAction()"
            >
              {{ snackbar.actionLabel }}
            </button>
            <button
              v-if="snackbar.secondaryActionLabel"
              type="button"
              class="btn"
              @click="snackbar.runSecondaryAction()"
            >
              {{ snackbar.secondaryActionLabel }}
            </button>
            <button type="button" class="btn btn-ghost" @click="snackbar.dismiss()">Dismiss</button>
            <div
              v-if="snackbar.autoDismissMs > 0"
              :key="snackbar.showToken"
              class="snack-countdown"
              aria-hidden="true"
            >
              <div
                class="snack-countdown-fill"
                :style="{ animationDuration: `${snackbar.autoDismissMs}ms` }"
              />
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
    <div
      v-if="(snackbar.message || snackbar.title) && snackbar.placement !== 'center'"
      class="toast toast-snack"
      :class="[
        `toast-${snackbar.tone}`,
        {
          'toast-has-title': snackbar.title,
          'toast-snack-raised':
            reconnectMediaPromptVisible ||
            offlineLib.showPackSyncPrompt ||
            offlineLib.showSheetsPrompt ||
            showPackProgressSnack,
        },
      ]"
      :role="snackbar.tone === 'error' ? 'alert' : 'status'"
    >
      <div v-if="snackbar.title" class="snack-stack">
        <p class="snack-title">{{ snackbar.title }}</p>
        <p v-if="snackbar.message" class="snack-detail">{{ snackbar.message }}</p>
      </div>
      <span v-else>{{ snackbar.message }}</span>
      <button
        v-if="snackbar.actionLabel"
        type="button"
        class="btn"
        @click="snackbar.runAction()"
      >
        {{ snackbar.actionLabel }}
      </button>
      <button
        v-if="snackbar.secondaryActionLabel"
        type="button"
        class="btn"
        @click="snackbar.runSecondaryAction()"
      >
        {{ snackbar.secondaryActionLabel }}
      </button>
      <button type="button" class="btn btn-ghost" @click="snackbar.dismiss()">Dismiss</button>
    </div>
  </div>
</template>

<style scoped>
.app {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  padding-bottom: calc(var(--bottom-nav-h) + env(safe-area-inset-bottom));
  min-width: 0;
  max-width: 100%;
  overflow-x: clip;
}
.offline-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: center;
  gap: 0.45rem 0.75rem;
  padding: 0.55rem 0.75rem;
  font-size: 0.88rem;
  font-weight: 500;
  line-height: 1.35;
  text-align: center;
  background: color-mix(in srgb, var(--danger) 10%, var(--surface));
  color: var(--danger);
  border-bottom: 1px solid color-mix(in srgb, var(--danger) 24%, var(--border));
}
.offline-banner-copy {
  display: grid;
  gap: 0.35rem;
  flex: 1 1 16rem;
  max-width: 42rem;
  text-align: left;
}
.offline-banner .btn {
  min-height: 36px;
  padding: 0.3rem 0.65rem;
  font-size: 0.85rem;
}
.top {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: calc(0.65rem + env(safe-area-inset-top)) 0.75rem 0.65rem;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
  position: sticky;
  top: 0;
  z-index: 10;
  min-width: 0;
  overflow: hidden;
}
.top-mid {
  flex: 1 1 auto;
  display: flex;
  align-items: stretch;
  justify-content: center;
  align-self: stretch;
  min-width: 0;
  overflow: visible;
  /* Nearly fill the header band (leave a slim edge above/below). */
  margin-top: -0.5rem;
  margin-bottom: -0.5rem;
}
.offline-ribbon {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  flex: 1 1 auto;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  min-height: 100%;
  padding: 0;
  border: none;
  border-radius: 0;
  overflow: visible;
  font-size: 0.88rem;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.01em;
  color: var(--accent-hover);
  white-space: nowrap;
  /* Soft ribbon: tinted band that dissolves into the topbar on both sides. */
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--surface) 100%, transparent) 0%,
    color-mix(in srgb, var(--accent) 18%, var(--surface)) 18%,
    color-mix(in srgb, var(--accent) 18%, var(--surface)) 82%,
    color-mix(in srgb, var(--surface) 100%, transparent) 100%
  );
}
.offline-ribbon-label {
  grid-column: 2;
  grid-row: 1;
  justify-self: center;
  min-width: 0;
  /* May spill into the side fades when the mid gap is narrow. */
  overflow: visible;
  text-align: center;
}
.offline-ribbon-go-online {
  display: none;
  margin: 0;
  padding: 0.2rem 0.55rem;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: inherit;
  font-weight: inherit;
  letter-spacing: inherit;
  line-height: inherit;
  cursor: pointer;
}
.offline-ribbon-go-online:hover {
  background: color-mix(in srgb, var(--accent) 16%, transparent);
}
.offline-ribbon-go-online:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.offline-ribbon-dismiss {
  grid-column: 3;
  grid-row: 1;
  justify-self: start;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.75rem;
  height: 2.75rem;
  margin: 0 0 0 0.35rem;
  padding: 0;
  border: none;
  border-radius: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 1.35rem;
  line-height: 1;
  cursor: pointer;
}
.offline-ribbon-dismiss:hover {
  background: color-mix(in srgb, var(--accent) 16%, transparent);
}
.offline-ribbon-dismiss:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
/* Cramped desktop header (topnav still visible): one Offline control, no × wrap.
 * Mobile (<768px, bottom nav) keeps Offline + × — mid column has room again. */
@media (min-width: 768px) and (max-width: 1099px) {
  .offline-ribbon {
    grid-template-columns: 1fr;
    justify-items: center;
  }
  .offline-ribbon-label-static,
  .offline-ribbon-dismiss {
    display: none;
  }
  .offline-ribbon-go-online {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    grid-column: 1;
    min-height: 2.5rem;
  }
}
.brand-cluster {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex: 0 0 auto;
  align-self: center;
  min-width: max-content;
}
.top-back {
  display: none;
  flex-shrink: 0;
  align-self: center;
  min-height: 40px;
  padding: 0.25rem 0.55rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text);
  text-decoration: none;
  font: inherit;
  font-size: 0.9rem;
  font-weight: 600;
  align-items: center;
  cursor: pointer;
}
.top-back:hover {
  color: var(--accent-hover);
  text-decoration: none;
}
.brand {
  display: flex;
  align-items: center;
  min-width: 0;
  text-decoration: none;
  color: var(--text);
}
.brand:hover {
  text-decoration: none;
  color: var(--text);
}
.brand-lockup {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 0.18rem;
  min-width: 0;
  /* Reserve both lines so font swap does not grow the sticky header. */
  min-height: calc(1.4rem + 0.18rem + 0.62rem * 1.1);
}
.brand-name {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 1.4rem;
  line-height: 1;
  height: 1.4rem;
  flex-shrink: 0;
}
.brand-tagline {
  display: block;
  font-family: var(--font);
  font-size: 0.62rem;
  font-weight: 500;
  color: var(--muted);
  line-height: 1.1;
  height: calc(0.62rem * 1.1);
  letter-spacing: 0.01em;
  white-space: nowrap;
}
.about-btn {
  flex-shrink: 0;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.7rem;
  height: 1.7rem;
  min-width: 1.7rem;
  min-height: 1.7rem;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: transparent;
  color: var(--muted);
  font-family: Georgia, 'Times New Roman', serif;
  font-style: italic;
  font-size: 0.92rem;
  line-height: 1;
  cursor: pointer;
}
.about-btn:hover {
  color: var(--text);
  border-color: color-mix(in srgb, var(--text) 22%, var(--border));
  background: color-mix(in srgb, var(--border) 28%, transparent);
}
.about-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
/* Desktop: pins + More + account. Hidden on mobile (bottom tabs + More sheet). */
.top-end {
  display: none;
  flex: 1 1 0;
  align-items: center;
  justify-content: flex-end;
  gap: 0.35rem;
  min-width: 0;
  max-width: 100%;
}
.topnav {
  display: flex;
  flex: 1 1 0;
  align-self: center;
  gap: 0.4rem;
  flex-wrap: nowrap;
  align-items: center;
  justify-content: flex-end;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
}
/* Off-screen probe: same button metrics as .topnav, never clipped by header overflow. */
.topnav-measure {
  position: fixed;
  left: 0;
  top: 0;
  display: flex;
  flex-direction: row;
  flex-wrap: nowrap;
  align-items: center;
  gap: 0.4rem;
  width: max-content;
  max-width: none;
  margin: 0;
  padding: 0;
  border: none;
  overflow: visible;
  pointer-events: none;
  visibility: hidden;
  z-index: -1;
}
.topnav .btn,
.topnav-measure .btn {
  min-height: 40px;
  padding: 0.35rem 0.7rem;
  font-size: 0.9rem;
  font-weight: 600;
  flex: 0 0 auto;
  white-space: nowrap;
}
.topnav .btn.router-link-active {
  border-color: var(--accent);
  color: var(--accent-hover);
  background: color-mix(in srgb, var(--accent) 12%, var(--surface));
}
.side-nav {
  display: none;
}
.more-btn.on,
.more-tab.on,
.side-link.on {
  color: var(--accent);
}
.more-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.35rem 0.55rem;
}
.more-icon {
  display: block;
  font-size: 1.15rem;
  line-height: 1;
}
.more-tab {
  border: 0;
  background: transparent;
  font: inherit;
  cursor: pointer;
  padding: 0;
}
.n {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.25rem;
  height: 1.25rem;
  padding: 0 0.3rem;
  border-radius: 999px;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 0.7rem;
  font-weight: 700;
}
main {
  width: min(960px, 100%);
  margin: 0 auto;
  padding: 0.85rem 0.75rem 1.25rem;
  flex: 1;
  min-width: 0;
  max-width: 100%;
}
/* Full content column — Pitch Pipe piano (and similar wide stages). */
main.main-wide {
  width: 100%;
  max-width: 100%;
  display: flex;
  flex-direction: column;
  min-height: 0;
  /* Keep vertical padding light so the page can fill without a phantom scrollbar. */
  padding-top: 0.5rem;
  padding-bottom: 0.5rem;
}
.bottom {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 20;
  display: grid;
  grid-template-columns: repeat(var(--bottom-nav-cols, 6), minmax(0, 1fr));
  gap: 0;
  padding: 0.25rem 0.35rem calc(0.25rem + env(safe-area-inset-bottom));
  background: color-mix(in srgb, var(--surface) 94%, transparent);
  border-top: 1px solid var(--border);
  backdrop-filter: blur(10px);
}
.bottom-compact .tab {
  font-size: 0.62rem;
}
.tab {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.1rem;
  min-height: 52px;
  min-width: 0;
  color: var(--muted);
  text-decoration: none;
  font-size: 0.68rem;
  font-weight: 600;
}
.tab .ico {
  font-size: 1.15rem;
  line-height: 1;
}
.tab.router-link-active {
  color: var(--accent);
}
.tab-n {
  position: absolute;
  top: 0.15rem;
  right: calc(50% - 1.6rem);
  min-width: 1.1rem;
  height: 1.1rem;
  font-size: 0.65rem;
}
.toast {
  position: fixed;
  left: 50%;
  bottom: calc(var(--bottom-nav-h) + env(safe-area-inset-bottom) + 0.75rem);
  transform: translateX(-50%);
  z-index: 40;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  padding: 0.65rem 0.85rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
  max-width: min(96vw, 36rem);
  width: max-content;
}
.toast > span {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}
.toast-wide {
  width: min(96vw, 36rem);
}
.toast-wide span {
  flex: 1 1 100%;
  font-size: 0.9rem;
  line-height: 1.35;
}
.toast-snack {
  z-index: 50;
  width: min(96vw, 36rem);
}
.snack-stack {
  display: grid;
  gap: 0.25rem;
  flex: 1 1 auto;
  min-width: 0;
  text-align: left;
}
.snack-title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 700;
  line-height: 1.25;
  color: var(--text);
}
.snack-detail {
  margin: 0;
  font-size: 0.88rem;
  font-weight: 500;
  line-height: 1.35;
  color: var(--muted);
}
.toast-progress {
  z-index: 45;
  align-items: flex-end;
}
.toast-progress.toast-wide > .toast-progress-main > span {
  flex: none;
  font-size: 0.9rem;
  line-height: 1.35;
}
.toast-progress-main {
  flex: 1 1 12rem;
  min-width: 0;
  display: grid;
  gap: 0.4rem;
}
.toast-progress-bar {
  height: 0.4rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--border) 80%, var(--surface));
  overflow: hidden;
}
.toast-progress-fill {
  height: 100%;
  border-radius: inherit;
  background: var(--accent);
  transition: width 0.2s ease;
}
.toast-snack-raised {
  bottom: calc(var(--bottom-nav-h) + env(safe-area-inset-bottom) + 5.5rem);
}
.toast-error {
  border-color: color-mix(in srgb, var(--danger) 45%, var(--border));
  background: color-mix(in srgb, var(--danger) 10%, var(--surface));
  color: var(--text);
}
.toast-ok {
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
}
.toast-info {
  /* default toast surface */
}
.snack-center-root {
  position: fixed;
  z-index: 100;
  pointer-events: none;
}
.snack-center-backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  margin: 0;
  padding: 0;
  background: rgba(0, 0, 0, 0.45);
  cursor: pointer;
  pointer-events: auto;
}
.snack-center-root .toast-snack.toast-center {
  position: relative;
  z-index: 1;
  left: auto;
  right: auto;
  top: auto;
  bottom: auto;
  transform: none;
  pointer-events: auto;
  overflow: hidden;
}
.snack-center-enter-active {
  transition: opacity 0.26s ease;
}
.snack-center-leave-active {
  transition: opacity 0.2s ease;
}
.snack-center-enter-from,
.snack-center-leave-to {
  opacity: 0;
}
.snack-countdown {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 0.28rem;
  background: color-mix(in srgb, var(--border) 70%, transparent);
}
.snack-countdown-fill {
  height: 100%;
  width: 100%;
  background: var(--accent);
  transform: scaleX(0);
  transform-origin: left center;
  animation: snack-countdown-fill linear forwards;
}
@keyframes snack-countdown-fill {
  from {
    transform: scaleX(0);
  }
  to {
    transform: scaleX(1);
  }
}
@media (max-width: 767px) {
  .snack-center-root {
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    padding-bottom: calc(1rem + var(--bottom-nav-h, 3.75rem) + env(safe-area-inset-bottom));
  }
  .snack-center-root .toast-snack.toast-center {
    width: min(82vw, 20rem);
    max-width: 100%;
    flex-shrink: 0;
    aspect-ratio: 1;
    max-height: min(82vw, 20rem);
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1.25rem;
    padding: 1.75rem 1.5rem 1.5rem;
    border-radius: 10px;
    box-shadow: 0 16px 48px rgba(0, 0, 0, 0.22);
    text-align: center;
  }
  .snack-center-enter-active .toast-snack.toast-center,
  .snack-center-leave-active .toast-snack.toast-center {
    transition:
      opacity 0.26s ease,
      transform 0.26s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .snack-center-leave-active .toast-snack.toast-center {
    transition-duration: 0.2s;
  }
  .snack-center-enter-from .toast-snack.toast-center,
  .snack-center-leave-to .toast-snack.toast-center {
    opacity: 0;
    transform: scale(0.94);
  }
  .snack-center-enter-to .toast-snack.toast-center {
    opacity: 1;
    transform: none;
  }
  .snack-center-root .snack-stack {
    display: grid;
    flex: 1 1 auto;
    align-content: center;
    justify-items: center;
    text-align: center;
    gap: 0.5rem;
    width: 100%;
  }
  .snack-center-root .snack-title {
    font-size: 1.5rem;
  }
  .snack-center-root .snack-detail {
    font-size: 1.05rem;
    line-height: 1.45;
    max-width: 14rem;
  }
  .snack-center-root .btn-ghost {
    align-self: center;
    min-width: 7.5rem;
    padding: 0.55rem 1.25rem;
    font-size: 1rem;
  }
}
@media (min-width: 768px) {
  .snack-center-root {
    inset: auto;
    top: auto;
    right: auto;
    left: 50%;
    bottom: 1.25rem;
    transform: translateX(-50%);
    z-index: 50;
    display: block;
    width: max-content;
    max-width: min(96vw, 36rem);
    padding: 0;
  }
  .snack-center-backdrop {
    display: none;
  }
  .snack-center-root .toast-snack.toast-center {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    width: max-content;
    max-width: min(96vw, 36rem);
    aspect-ratio: auto;
    max-height: none;
    flex-direction: row;
    gap: 0.5rem;
    padding: 0.65rem 0.85rem calc(0.65rem + 0.28rem);
    border-radius: 12px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
    text-align: left;
  }
  .snack-center-root .snack-stack {
    display: grid;
    flex: 1 1 auto;
    min-width: 0;
    text-align: left;
    gap: 0.25rem;
  }
  .snack-center-root .snack-title {
    font-size: 1.05rem;
  }
  .snack-center-root .snack-detail {
    font-size: 0.88rem;
    max-width: none;
  }
  .snack-center-root .btn-ghost {
    align-self: center;
    min-width: 0;
    padding: 0.35rem 0.65rem;
    font-size: 0.9rem;
    flex-shrink: 0;
  }
  .snack-center-enter-active .toast-snack.toast-center,
  .snack-center-leave-active .toast-snack.toast-center {
    transition: opacity 0.2s ease;
  }
  .snack-center-enter-from .toast-snack.toast-center,
  .snack-center-leave-to .toast-snack.toast-center {
    opacity: 0;
    transform: none;
  }
  .snack-center-enter-to .toast-snack.toast-center {
    opacity: 1;
    transform: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .snack-center-enter-active,
  .snack-center-leave-active,
  .snack-center-enter-active .toast-snack.toast-center,
  .snack-center-leave-active .toast-snack.toast-center {
    transition-duration: 0.01ms;
  }
  .snack-center-enter-from .toast-snack.toast-center,
  .snack-center-leave-to .toast-snack.toast-center {
    transform: none;
  }
}
@media (min-width: 768px) {
  .app {
    padding-bottom: 0;
  }
  .top {
    flex-wrap: nowrap;
    overflow: hidden;
  }
  .top-end {
    display: flex;
  }
  .topnav {
    flex: 1 1 0;
    flex-wrap: nowrap;
    min-width: 0;
    overflow: hidden;
  }
  .top-back {
    display: none !important;
  }
  .bottom {
    display: none;
  }
  main {
    padding: 1.25rem;
  }
  .toast {
    bottom: 1.25rem;
  }
  .toast-snack-raised {
    bottom: 5.75rem;
  }

  .app.desktop-sidebar .side-nav {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    position: fixed;
    z-index: 18;
    top: 0;
    left: 0;
    bottom: 0;
    width: var(--sidebar-nav-w, 13rem);
    overflow: auto;
    padding: calc(0.45rem + env(safe-area-inset-top)) 0.45rem 2.75rem;
    border-right: 1px solid var(--border);
    background: color-mix(in srgb, var(--surface) 96%, transparent);
    box-sizing: border-box;
    transition: width 0.18s ease;
  }
  .app.desktop-sidebar .side-brand {
    display: flex;
    align-items: flex-start;
    gap: 0.35rem;
    margin: 0 0 0.35rem;
    padding: 0.15rem 0.2rem 0.45rem;
    border-bottom: 1px solid var(--border);
  }
  .app.desktop-sidebar .side-brand-link {
    display: flex;
    align-items: center;
    min-width: 0;
    flex: 1 1 auto;
    color: inherit;
    text-decoration: none;
  }
  .app.desktop-sidebar .side-brand-link:hover {
    color: var(--accent-hover);
  }
  .app.desktop-sidebar .side-brand-copy {
    display: grid;
    gap: 0.05rem;
    min-width: 0;
  }
  .app.desktop-sidebar .side-brand-name {
    font-weight: 800;
    font-size: 0.98rem;
    line-height: 1.15;
  }
  .app.desktop-sidebar .side-brand-tagline {
    font-size: 0.72rem;
    color: var(--muted);
    line-height: 1.25;
  }
  .app.desktop-sidebar .side-about {
    margin-top: 0.1rem;
  }
  .app.desktop-sidebar .side-nav.collapsed .side-brand {
    justify-content: center;
    padding-left: 0;
    padding-right: 0;
  }
  .app.desktop-sidebar .side-offline {
    margin: 0 0 0.25rem;
  }
  .app.desktop-sidebar .side-offline-btn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.35rem;
    width: 100%;
    min-height: 2rem;
    padding: 0.3rem 0.55rem;
    border: 1px solid color-mix(in srgb, var(--danger) 35%, var(--border));
    border-radius: 8px;
    background: color-mix(in srgb, var(--danger) 12%, var(--surface));
    color: var(--danger);
    font: inherit;
    font-size: 0.82rem;
    font-weight: 700;
    cursor: pointer;
  }
  .app.desktop-sidebar .side-nav.collapsed .side-offline-btn {
    justify-content: center;
    padding-inline: 0.2rem;
  }
  .app.desktop-sidebar .chrome-overlay {
    position: fixed;
    z-index: 22;
    top: calc(0.55rem + env(safe-area-inset-top));
    right: calc(0.75rem + env(safe-area-inset-right));
    display: flex;
    align-items: center;
    justify-content: flex-end;
    pointer-events: none;
  }
  .app.desktop-sidebar .chrome-overlay-cluster {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.4rem;
    width: max-content;
    max-width: 100%;
    pointer-events: none;
  }
  .app.desktop-sidebar .chrome-overlay :deep(.app-notes),
  .app.desktop-sidebar .chrome-overlay :deep(.account-chrome) {
    pointer-events: auto;
  }
  .app.desktop-sidebar .chrome-overlay :deep(.account-chrome) {
    margin-left: 0;
  }
  /* Tight content column: own sticky row so Search / page chrome sit below, not under.
   * No width/margin transitions — animating into full-width made the controls slide left. */
  .app.desktop-sidebar .chrome-overlay.docked {
    position: sticky;
    top: 0;
    left: auto;
    right: auto;
    margin-left: var(--sidebar-nav-w, 13rem);
    width: calc(100% - var(--sidebar-nav-w, 13rem));
    box-sizing: border-box;
    padding: 0.45rem 0.75rem;
    padding-top: calc(0.45rem + env(safe-area-inset-top));
    background: color-mix(in srgb, var(--surface) 96%, transparent);
    border-bottom: 1px solid var(--border);
    pointer-events: auto;
  }
  /* Full remaining column under the header (right of the fixed rail). */
  .app.desktop-sidebar .offline-banner {
    margin-left: var(--sidebar-nav-w, 13rem);
    width: calc(100% - var(--sidebar-nav-w, 13rem));
    box-sizing: border-box;
    transition: margin-left 0.18s ease, width 0.18s ease;
  }
  /* Center the content panel in the space beside the sidebar. */
  .app.desktop-sidebar main {
    width: min(960px, calc(100% - var(--sidebar-nav-w, 13rem)));
    margin-left: calc(
      var(--sidebar-nav-w, 13rem) +
        max(
          0px,
          (
              100% - var(--sidebar-nav-w, 13rem) -
                min(960px, calc(100% - var(--sidebar-nav-w, 13rem)))
            ) / 2
        )
    );
    margin-right: auto;
    transition: width 0.18s ease, margin-left 0.18s ease;
  }
  .app.desktop-sidebar main.main-wide {
    width: calc(100% - var(--sidebar-nav-w, 13rem));
    max-width: none;
    margin-left: var(--sidebar-nav-w, 13rem);
    margin-right: 0;
  }
  .app.desktop-sidebar .top-end {
    flex: 0 0 auto;
  }
  /* Float on the rail’s right edge at the bottom of the window. */
  .app.desktop-sidebar .side-collapse {
    position: fixed;
    z-index: 19;
    left: calc(var(--sidebar-nav-w, 13rem) - 0.9rem);
    bottom: 1rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.8rem;
    height: 1.8rem;
    padding: 0;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--muted);
    box-shadow: 0 2px 10px color-mix(in srgb, #000 12%, transparent);
    font: inherit;
    font-size: 0.85rem;
    line-height: 1;
    cursor: pointer;
    transition: left 0.18s ease, color 0.12s ease, background 0.12s ease;
  }
  .app.desktop-sidebar .side-collapse:hover {
    color: var(--text);
    border-color: color-mix(in srgb, var(--text) 22%, var(--border));
    background: color-mix(in srgb, var(--surface) 88%, var(--accent, #0b6e4f));
  }
  .app.desktop-sidebar .side-collapse:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .app.desktop-sidebar .side-link {
    position: relative;
    display: flex;
    align-items: center;
    gap: 0.55rem;
    min-height: 2.5rem;
    padding: 0.4rem 0.6rem;
    border-radius: 10px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--text);
    text-decoration: none;
    font: inherit;
    font-size: 0.92rem;
    font-weight: 600;
    text-align: left;
    cursor: pointer;
  }
  .app.desktop-sidebar .side-nav.collapsed .side-link {
    justify-content: center;
    padding: 0.4rem 0.35rem;
  }
  .app.desktop-sidebar .side-toggle {
    cursor: pointer;
  }
  .app.desktop-sidebar .side-toggle .side-switch {
    margin-left: auto;
    flex: 0 0 auto;
    width: 2.4rem;
    height: 1.25rem;
    accent-color: var(--accent);
    cursor: pointer;
  }
  .app.desktop-sidebar .side-nav.collapsed .side-toggle .side-switch {
    position: absolute;
    opacity: 0;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
  }
  .app.desktop-sidebar .side-link:hover {
    background: color-mix(in srgb, var(--border) 35%, transparent);
    text-decoration: none;
  }
  .app.desktop-sidebar .side-link.router-link-active,
  .app.desktop-sidebar .side-link.on {
    border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
    color: var(--accent-hover);
    background: color-mix(in srgb, var(--accent) 12%, var(--surface));
  }
  .app.desktop-sidebar .side-ico {
    flex: 0 0 auto;
    width: 1.15rem;
    text-align: center;
    font-size: 1rem;
    line-height: 1;
    opacity: 0.9;
  }
  .app.desktop-sidebar .side-label {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* Downloads & Exports — grow the row instead of truncating with … */
  .app.desktop-sidebar .side-label.wrap {
    overflow: visible;
    text-overflow: unset;
    white-space: normal;
    line-height: 1.2;
    hyphens: auto;
  }
  .app.desktop-sidebar .side-link-wrap {
    align-items: flex-start;
  }
  .app.desktop-sidebar .side-link-wrap .side-ico {
    margin-top: 0.15rem;
  }
  .app.desktop-sidebar .side-link .n {
    flex: 0 0 auto;
    margin-left: auto;
  }
  .app.desktop-sidebar .side-nav.collapsed .side-link .n {
    position: absolute;
    top: 0.15rem;
    right: 0.1rem;
    margin-left: 0;
    min-width: 1rem;
    height: 1rem;
    font-size: 0.62rem;
  }
  .app.desktop-sidebar .side-tip {
    display: none;
    position: absolute;
    left: calc(100% + 0.45rem);
    top: 50%;
    transform: translateY(-50%);
    z-index: 30;
    padding: 0.35rem 0.55rem;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 8px 20px color-mix(in srgb, #000 14%, transparent);
    font-size: 0.85rem;
    font-weight: 600;
    white-space: nowrap;
    pointer-events: none;
  }
  .app.desktop-sidebar .side-nav.collapsed .side-link:hover .side-tip,
  .app.desktop-sidebar .side-nav.collapsed .side-link:focus-visible .side-tip {
    display: block;
  }
}
@media (max-width: 767px) {
  .top {
    gap: 0.4rem;
  }
  /* Back | Offline | SingTags — one row; brand stays right whether Back is present. */
  .top-back {
    display: inline-flex;
    order: 1;
    max-width: 42vw;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .top-mid {
    order: 2;
    flex: 1 1 auto;
    min-width: 0;
  }
  .brand-cluster {
    order: 3;
    margin-left: auto;
  }
  .brand-lockup {
    align-items: flex-end;
    text-align: right;
  }
  .top-end {
    display: flex;
    order: 4;
    flex: 0 0 auto;
  }
  .top-end .topnav {
    display: none;
  }
  .offline-ribbon {
    grid-template-columns: auto auto;
    justify-content: center;
    justify-items: center;
    column-gap: 0.1rem;
  }
  .offline-ribbon-label {
    grid-column: 1;
  }
  .offline-ribbon-dismiss {
    grid-column: 2;
    width: 2.25rem;
    height: 2.25rem;
    margin: 0;
  }
}
</style>
