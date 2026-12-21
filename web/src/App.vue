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
import { goTagBack, tagBackLabel } from './lib/tagReturn'
import { useReconnectCaches } from './composables/useReconnectCaches'
import AppShellToasts from './components/appShell/AppShellToasts.vue'
import AppSideNav from './components/appShell/AppSideNav.vue'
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
const sideNavComp = ref<{ sideNavEl: HTMLElement | null } | null>(null)
let navFitMeasuring = false
let navFitPending = false
let navFitRaf = 0
/** Last desktop topnav slot width we fitted against (px). */
let lastDesktopAvailPx = 0
/** Force a full recompute on the next desktop measure (prefs/order changed). */
let desktopFitReset = true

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
      const el = sideNavComp.value?.sideNavEl ?? null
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
  schedulePrimaryNavFitMeasure()
}

const moreNavActive = computed(() => {
  const id = primaryNavIdForRouteName(route.name)
  if (!id) return false
  return !pinnedNavIds.value.includes(id)
})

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

let headerResizeObserver: ResizeObserver | null = null
const topEl = ref<HTMLElement | null>(null)
function publishHeaderHeight(): void {
  if (typeof document === 'undefined') return
  if (useDesktopSidebar.value) {
    // AppSideNav owns --header-h while the desktop sidebar chrome is mounted.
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
    const sideEl = sideNavComp.value?.sideNavEl
    if (sideEl) navFitResizeObserver.observe(sideEl)
  }
  if (typeof window.matchMedia === 'function') {
    desktopNavMq = window.matchMedia(DESKTOP_NAV_MQ)
    desktopNav.value = desktopNavMq.matches
    desktopNavMq.addEventListener('change', onDesktopNavMq)
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', schedulePrimaryNavFitMeasure)
  }
  schedulePrimaryNavFitMeasure()
})

onUnmounted(() => {
  stopPwaInstallListeners()
  document.removeEventListener('pointerdown', blurTextFieldOnOutsidePointer, true)
  window.removeEventListener('resize', schedulePrimaryNavFitMeasure)
  headerResizeObserver?.disconnect()
  headerResizeObserver = null
  navFitResizeObserver?.disconnect()
  navFitResizeObserver = null
  if (navFitRaf) cancelAnimationFrame(navFitRaf)
  navFitRaf = 0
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
    primaryNavGates.value.webrtcTransferEnabled,
    primaryNavGates.value.digitalTunerEnabled,
    offlineMode.manualOffline,
    queue.count,
  ],
  () => {
    desktopFitReset = true
    schedulePrimaryNavFitMeasure()
  },
)

watch(useDesktopSidebar, async (on) => {
  await nextTick()
  if (on) {
    headerResizeObserver?.disconnect()
    headerResizeObserver = null
    publishHeaderHeight()
    const sideEl = sideNavComp.value?.sideNavEl
    if (sideEl && navFitResizeObserver) {
      navFitResizeObserver.observe(sideEl)
    }
  } else {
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
})


const bottomNavCols = computed(() => pinnedNavItems.value.length + 1)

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
    <AppSideNav
      v-if="useDesktopSidebar"
      ref="sideNavComp"
      :pinned-nav-slots="pinnedNavSlots"
      :more-open="moreOpen"
      :more-nav-active="moreNavActive"
      :main-wide="mainWide"
      @about="aboutOpen = true"
      @toggle-more="toggleMore"
      @pinned-nav-click="onPinnedNavClick"
    />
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
    <AppShellToasts />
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
.more-btn.on,
.more-tab.on {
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
