<script setup lang="ts">
/**
 * Desktop sidebar primary nav, floating chrome cluster, and collapse control.
 */
import { nextTick, onMounted, onUnmounted, ref, watch, computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import AppAccountControl from '../AppAccountControl.vue'
import AppNotifications from '../AppNotifications.vue'
import PrimaryNavIcon from '../PrimaryNavIcon.vue'
import {
  PRIMARY_NAV_ITEMS,
  desktopSidebarNavWidthCss,
  isPrimaryNavId,
  primaryNavIdForRouteName,
  type PrimaryNavSlotId,
} from '../../lib/primaryNav'
import { useOfflineModeStore } from '../../stores/offlineMode'
import { usePreferencesStore } from '../../stores/preferences'
import { useQueueStore } from '../../stores/queue'
import { useSnackbarStore } from '../../stores/snackbar'

const props = defineProps<{
  pinnedNavSlots: PrimaryNavSlotId[]
  moreOpen: boolean
  moreNavActive: boolean
  mainWide: boolean
}>()

const emit = defineEmits<{
  about: []
  'toggle-more': []
  'pinned-nav-click': [id: PrimaryNavSlotId, e: Event]
}>()

const route = useRoute()
const prefs = usePreferencesStore()
const offlineMode = useOfflineModeStore()
const queue = useQueueStore()
const snackbar = useSnackbarStore()

const sideNavRef = ref<HTMLElement | null>(null)
const chromeOverlayEl = ref<HTMLElement | null>(null)
const chromeClusterEl = ref<HTMLElement | null>(null)
const chromeDocked = ref(false)
let chromeOverlayResizeObserver: ResizeObserver | null = null
let chromeDockRaf = 0

const CHROME_FLOAT_GAP_PX = 12
const CHROME_UNDOCK_SLACK_PX = 48

const sidebarCollapsed = computed(() => prefs.primaryNavDesktopSidebarCollapsed)

defineExpose({ sideNavEl: sideNavRef })

function publishSidebarWidth(): void {
  if (typeof document === 'undefined') return
  document.documentElement.style.setProperty(
    '--sidebar-nav-w',
    desktopSidebarNavWidthCss(prefs.primaryNavDesktopSidebarCollapsed),
  )
}

function sideLinkTitle(label: string, desc: string): string {
  return sidebarCollapsed.value ? label : desc
}

function isPinnedNavActive(id: PrimaryNavSlotId): boolean {
  if (!isPrimaryNavId(id)) return false
  if (id === 'browse') return route.name === 'home' || route.name === 'tag'
  return primaryNavIdForRouteName(route.name) === id
}

function measureFloatingChromeWidthPx(): number {
  const cluster = chromeClusterEl.value
  if (!cluster) return 0
  return cluster.offsetWidth
}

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

function publishHeaderHeight(): void {
  if (typeof document === 'undefined') return
  if (chromeDocked.value && chromeOverlayEl.value) {
    const h = Math.ceil(chromeOverlayEl.value.offsetHeight || 0)
    document.documentElement.style.setProperty('--header-h', `${h}px`)
  } else {
    document.documentElement.style.setProperty('--header-h', '0px')
  }
}

function updateChromeDock(): void {
  const chromeW = measureFloatingChromeWidthPx()
  if (chromeW <= 0) {
    if (chromeDocked.value) chromeDocked.value = false
    publishHeaderHeight()
    return
  }
  const rightInset = 12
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

function onPinnedClick(id: PrimaryNavSlotId, e: Event): void {
  emit('pinned-nav-click', id, e)
}

onMounted(() => {
  publishSidebarWidth()
  publishHeaderHeight()
  if (typeof ResizeObserver !== 'undefined') {
    chromeOverlayResizeObserver = new ResizeObserver(() => scheduleChromeDockUpdate())
    if (chromeClusterEl.value) chromeOverlayResizeObserver.observe(chromeClusterEl.value)
    const mainEl = document.getElementById('main')
    if (mainEl) chromeOverlayResizeObserver.observe(mainEl)
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', scheduleChromeDockUpdate)
  }
  scheduleChromeDockUpdate()
})

onUnmounted(() => {
  window.removeEventListener('resize', scheduleChromeDockUpdate)
  chromeOverlayResizeObserver?.disconnect()
  chromeOverlayResizeObserver = null
  if (chromeDockRaf) cancelAnimationFrame(chromeDockRaf)
  chromeDockRaf = 0
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--sidebar-nav-w', '0px')
  }
})

watch(
  () => prefs.primaryNavDesktopSidebarCollapsed,
  () => {
    publishSidebarWidth()
    scheduleChromeDockUpdate()
  },
)

watch(chromeDocked, async () => {
  await nextTick()
  publishHeaderHeight()
})

watch(
  () => props.mainWide,
  () => scheduleChromeDockUpdate(),
)
</script>

<template>
  <nav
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
        @click="emit('about')"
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
        @click="onPinnedClick(slotId, $event)"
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
      @click="emit('toggle-more')"
    >
      <span class="side-ico" aria-hidden="true">☰</span>
      <span v-if="!sidebarCollapsed" class="side-label">More</span>
      <span v-if="prefs.zipExportsEnabled && queue.count" class="n">{{ queue.count }}</span>
      <span v-if="sidebarCollapsed" class="side-tip" aria-hidden="true">More</span>
    </button>
  </nav>
  <!-- Sidebar: float upper-right when there's room; otherwise dock as a top row above content. -->
  <div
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
    type="button"
    class="side-collapse"
    :aria-expanded="!sidebarCollapsed"
    :aria-label="sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'"
    :title="sidebarCollapsed ? 'Show sidebar' : 'Collapse sidebar'"
    @click="prefs.togglePrimaryNavDesktopSidebarCollapsed()"
  >
    <span aria-hidden="true">{{ sidebarCollapsed ? '»' : '«' }}</span>
  </button>
</template>

<style scoped>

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
.more-btn.on,
.side-link.on {
  color: var(--accent);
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
@media (min-width: 768px) {
  .side-nav {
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
  .side-brand {
    display: flex;
    align-items: flex-start;
    gap: 0.35rem;
    margin: 0 0 0.35rem;
    padding: 0.15rem 0.2rem 0.45rem;
    border-bottom: 1px solid var(--border);
  }
  .side-brand-link {
    display: flex;
    align-items: center;
    min-width: 0;
    flex: 1 1 auto;
    color: inherit;
    text-decoration: none;
  }
  .side-brand-link:hover {
    color: var(--accent-hover);
  }
  .side-brand-copy {
    display: grid;
    gap: 0.05rem;
    min-width: 0;
  }
  .side-brand-name {
    font-weight: 800;
    font-size: 0.98rem;
    line-height: 1.15;
  }
  .side-brand-tagline {
    font-size: 0.72rem;
    color: var(--muted);
    line-height: 1.25;
  }
  .side-about {
    margin-top: 0.1rem;
  }
  .side-nav.collapsed .side-brand {
    justify-content: center;
    padding-left: 0;
    padding-right: 0;
  }
  .side-offline {
    margin: 0 0 0.25rem;
  }
  .side-offline-btn {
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
  .side-nav.collapsed .side-offline-btn {
    justify-content: center;
    padding-inline: 0.2rem;
  }
  .chrome-overlay {
    position: fixed;
    z-index: 22;
    top: calc(0.55rem + env(safe-area-inset-top));
    right: calc(0.75rem + env(safe-area-inset-right));
    display: flex;
    align-items: center;
    justify-content: flex-end;
    pointer-events: none;
  }
  .chrome-overlay-cluster {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.4rem;
    width: max-content;
    max-width: 100%;
    pointer-events: none;
  }
  .chrome-overlay :deep(.app-notes),
  .chrome-overlay :deep(.account-chrome) {
    pointer-events: auto;
  }
  .chrome-overlay :deep(.account-chrome) {
    margin-left: 0;
  }
  /* Tight content column: own sticky row so Search / page chrome sit below, not under.
   * No width/margin transitions — animating into full-width made the controls slide left. */
  .chrome-overlay.docked {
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
  .offline-banner {
    margin-left: var(--sidebar-nav-w, 13rem);
    width: calc(100% - var(--sidebar-nav-w, 13rem));
    box-sizing: border-box;
    transition: margin-left 0.18s ease, width 0.18s ease;
  }
  /* Center the content panel in the space beside the sidebar. */
  main {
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
  main.main-wide {
    width: calc(100% - var(--sidebar-nav-w, 13rem));
    max-width: none;
    margin-left: var(--sidebar-nav-w, 13rem);
    margin-right: 0;
  }
  .top-end {
    flex: 0 0 auto;
  }
  /* Float on the rail’s right edge at the bottom of the window. */
  .side-collapse {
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
  .side-collapse:hover {
    color: var(--text);
    border-color: color-mix(in srgb, var(--text) 22%, var(--border));
    background: color-mix(in srgb, var(--surface) 88%, var(--accent, #0b6e4f));
  }
  .side-collapse:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .side-link {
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
  .side-nav.collapsed .side-link {
    justify-content: center;
    padding: 0.4rem 0.35rem;
  }
  .side-toggle {
    cursor: pointer;
  }
  .side-toggle .side-switch {
    margin-left: auto;
    flex: 0 0 auto;
    width: 2.4rem;
    height: 1.25rem;
    accent-color: var(--accent);
    cursor: pointer;
  }
  .side-nav.collapsed .side-toggle .side-switch {
    position: absolute;
    opacity: 0;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
  }
  .side-link:hover {
    background: color-mix(in srgb, var(--border) 35%, transparent);
    text-decoration: none;
  }
  .side-link.router-link-active,
  .side-link.on {
    border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
    color: var(--accent-hover);
    background: color-mix(in srgb, var(--accent) 12%, var(--surface));
  }
  .side-ico {
    flex: 0 0 auto;
    width: 1.15rem;
    text-align: center;
    font-size: 1rem;
    line-height: 1;
    opacity: 0.9;
  }
  .side-label {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* Downloads & Exports — grow the row instead of truncating with … */
  .side-label.wrap {
    overflow: visible;
    text-overflow: unset;
    white-space: normal;
    line-height: 1.2;
    hyphens: auto;
  }
  .side-link-wrap {
    align-items: flex-start;
  }
  .side-link-wrap .side-ico {
    margin-top: 0.15rem;
  }
  .side-link .n {
    flex: 0 0 auto;
    margin-left: auto;
  }
  .side-nav.collapsed .side-link .n {
    position: absolute;
    top: 0.15rem;
    right: 0.1rem;
    margin-left: 0;
    min-width: 1rem;
    height: 1rem;
    font-size: 0.62rem;
  }
  .side-tip {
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
  .side-nav.collapsed .side-link:hover .side-tip,
  .side-nav.collapsed .side-link:focus-visible .side-tip {
    display: block;
  }
}
</style>
