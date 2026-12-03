<script setup lang="ts">
/**
 * Header notifications: deploy changelog + new origin tags.
 * Mobile: FilterSheet modal. Desktop: docked dropdown under/beside the bell.
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useCatalogStore } from '../stores/catalog'
import {
  buildAppNotifications,
  fetchChangelogNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  unreadNotificationCount,
  type AppNotification,
  type ChangelogNotification,
} from '../lib/notifications'
import { getCatalogNewClearedDate } from '../lib/catalogNew'
import { DESKTOP_NAV_MQ } from '../lib/primaryNav'
import FilterSheet from './FilterSheet.vue'

const catalog = useCatalogStore()
const router = useRouter()

const open = ref(false)
const changelog = ref<ChangelogNotification[]>([])
const tagsClearedDate = ref(getCatalogNewClearedDate())
/** Bumped when seen/cleared state changes so rows re-read localStorage. */
const seenTick = ref(0)
const btnEl = ref<HTMLButtonElement | null>(null)
const dockStyle = ref<Record<string, string> | null>(null)
const isDesktop = ref(
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(DESKTOP_NAV_MQ).matches
    : false,
)

const rows = computed(() => {
  void seenTick.value
  return buildAppNotifications({
    changelog: changelog.value,
    tags: catalog.tags,
    tagsClearedDate: tagsClearedDate.value,
  })
})
const unread = computed(() => unreadNotificationCount(rows.value))

async function refreshChangelog(signal?: AbortSignal): Promise<void> {
  changelog.value = await fetchChangelogNotifications(signal)
}

function refreshTagBaseline(): void {
  tagsClearedDate.value = getCatalogNewClearedDate()
}

function bumpSeen(): void {
  seenTick.value += 1
}

function syncDesktop(): void {
  isDesktop.value =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(DESKTOP_NAV_MQ).matches
      : false
}

function updateDockPosition(): void {
  if (!isDesktop.value) {
    dockStyle.value = null
    return
  }
  const btn = btnEl.value
  if (!btn) return
  const r = btn.getBoundingClientRect()
  const gap = 6
  const margin = 8
  const inSidebar = !!btn.closest('.side-nav')
  if (inSidebar) {
    dockStyle.value = {
      '--dock-top': `${Math.max(margin, Math.round(r.top))}px`,
      '--dock-left': `${Math.round(r.right + gap)}px`,
      '--dock-right': 'auto',
    }
    return
  }
  const width = Math.min(22 * 16, window.innerWidth - margin * 2)
  let left = r.right - width
  left = Math.max(margin, Math.min(left, window.innerWidth - width - margin))
  dockStyle.value = {
    '--dock-top': `${Math.round(r.bottom + gap)}px`,
    '--dock-left': `${Math.round(left)}px`,
    '--dock-right': 'auto',
    '--dock-width': `${Math.round(width)}px`,
  }
}

function toggle(): void {
  open.value = !open.value
}

function close(): void {
  open.value = false
}

function markRead(row: AppNotification): { tagsSince?: string } {
  const result = markNotificationRead(row)
  refreshTagBaseline()
  bumpSeen()
  return result
}

async function onActivate(row: AppNotification): Promise<void> {
  const { tagsSince } = markRead(row)
  close()
  const href = row.href
  if (!href) return
  if (href.startsWith('http://') || href.startsWith('https://')) {
    window.open(href, '_blank', 'noopener,noreferrer')
    return
  }
  if (row.kind === 'tags' && tagsSince) {
    await router.push({ path: '/', query: { sort: 'posted', psince: tagsSince } })
    return
  }
  await router.push(href)
}

function onDismiss(row: AppNotification, ev: Event): void {
  ev.preventDefault()
  ev.stopPropagation()
  markRead(row)
}

function onDismissAll(): void {
  markAllNotificationsRead(rows.value)
  refreshTagBaseline()
  bumpSeen()
}

function onKey(ev: KeyboardEvent): void {
  if (ev.key === 'Escape' && open.value) close()
}

function onViewport(): void {
  syncDesktop()
  if (open.value) updateDockPosition()
}

let abort: AbortController | null = null
let desktopMq: MediaQueryList | null = null

onMounted(() => {
  abort = new AbortController()
  void refreshChangelog(abort.signal)
  refreshTagBaseline()
  syncDesktop()
  desktopMq = window.matchMedia(DESKTOP_NAV_MQ)
  desktopMq.addEventListener('change', onViewport)
  window.addEventListener('keydown', onKey)
  window.addEventListener('resize', onViewport)
  window.addEventListener('scroll', onViewport, true)
})

onUnmounted(() => {
  abort?.abort()
  desktopMq?.removeEventListener('change', onViewport)
  desktopMq = null
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('resize', onViewport)
  window.removeEventListener('scroll', onViewport, true)
})

watch(
  () => catalog.tags.length,
  () => refreshTagBaseline(),
)

watch(open, async (isOpen) => {
  if (!isOpen) return
  await nextTick()
  updateDockPosition()
})

function kindLabel(kind: AppNotification['kind']): string {
  if (kind === 'tags') return 'Tags'
  if (kind === 'fix') return 'Fix'
  if (kind === 'note') return 'Note'
  return 'Feature'
}
</script>

<template>
  <div class="app-notes">
    <button
      ref="btnEl"
      type="button"
      class="btn btn-ghost app-notes-btn"
      :class="{ hot: unread > 0, open }"
      :aria-expanded="open"
      aria-haspopup="dialog"
      :aria-label="
        unread > 0
          ? `${unread} unread notification${unread === 1 ? '' : 's'}`
          : 'Notifications'
      "
      :title="unread > 0 ? `${unread} unread` : 'Notifications'"
      @click="toggle"
    >
      <svg class="app-notes-ico" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path
          fill="currentColor"
          d="M12 3a5.5 5.5 0 0 0-5.5 5.5v2.2c0 .7-.2 1.4-.6 2L4.4 15a1 1 0 0 0 .8 1.6h13.6a1 1 0 0 0 .8-1.6l-1.5-2.3c-.4-.6-.6-1.3-.6-2V8.5A5.5 5.5 0 0 0 12 3Zm0 18a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 21Z"
        />
      </svg>
      <span v-if="unread > 0" class="app-notes-count">{{ unread > 99 ? '99+' : unread }}</span>
    </button>

    <FilterSheet
      :open="open"
      title="Notifications"
      elevated
      fit-content
      :hide-header="isDesktop"
      :docked="isDesktop"
      :dock-style="dockStyle"
      @close="close"
    >
      <div class="app-notes-body">
        <div v-if="isDesktop || rows.length" class="app-notes-head">
          <strong v-if="isDesktop">Notifications</strong>
          <span v-else class="app-notes-head-spacer" />
          <button
            v-if="rows.length"
            type="button"
            class="app-notes-mark"
            @click="onDismissAll"
          >
            Dismiss all
          </button>
        </div>
        <ul v-if="rows.length" class="app-notes-list">
          <li v-for="row in rows" :key="row.id" class="unread">
            <div class="app-notes-row">
              <button type="button" class="app-notes-item" @click="onActivate(row)">
                <span class="app-notes-kind">{{ kindLabel(row.kind) }}</span>
                <span class="app-notes-title">{{ row.title }}</span>
                <span class="app-notes-body-text">{{ row.body }}</span>
                <span class="app-notes-date">{{ row.publishedAt }}</span>
              </button>
              <button
                type="button"
                class="app-notes-dismiss"
                :aria-label="`Dismiss ${row.title}`"
                title="Dismiss"
                @click="onDismiss(row, $event)"
              >
                <span aria-hidden="true">×</span>
              </button>
            </div>
          </li>
        </ul>
        <p v-else class="app-notes-empty">You’re all caught up.</p>
      </div>
    </FilterSheet>
  </div>
</template>

<style scoped>
.app-notes {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}
.app-notes-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.2rem;
  min-height: 40px;
  min-width: 40px;
  padding: 0.35rem 0.7rem;
  border-radius: 999px;
  line-height: 1;
}
.app-notes-btn.hot {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
  color: var(--accent-hover);
}
.app-notes-btn.open {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
}
.app-notes-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.app-notes-ico {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
}
.app-notes-count {
  min-width: 1.15rem;
  padding: 0.05rem 0.28rem;
  border-radius: 999px;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 0.68rem;
  font-weight: 700;
  text-align: center;
}

.app-notes-body {
  display: grid;
  gap: 0.45rem;
  color: var(--text);
}
.app-notes-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.85rem;
  color: var(--text);
}
.app-notes-head-spacer {
  flex: 1;
}
.app-notes-mark {
  margin: 0;
  margin-left: auto;
  padding: 0.25rem 0.55rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: color-mix(in srgb, var(--surface) 88%, var(--border));
  color: var(--text);
  font: inherit;
  font-size: 0.75rem;
  font-weight: 650;
  cursor: pointer;
}
.app-notes-mark:hover {
  border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
  background: color-mix(in srgb, var(--accent) 8%, var(--surface));
  color: var(--accent-hover);
}
.app-notes-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.35rem;
}
.app-notes-row {
  position: relative;
}
.app-notes-item {
  display: grid;
  gap: 0.15rem;
  width: 100%;
  margin: 0;
  padding: 0.45rem 2rem 0.45rem 0.5rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: color-mix(in srgb, var(--surface) 88%, var(--border));
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.app-notes-item:hover {
  border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
}
.app-notes-list li.unread .app-notes-item {
  border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
}
.app-notes-dismiss {
  position: absolute;
  top: 0.2rem;
  right: 0.2rem;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.75rem;
  height: 1.75rem;
  margin: 0;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 1.15rem;
  line-height: 1;
  cursor: pointer;
}
.app-notes-dismiss:hover {
  border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
  background: color-mix(in srgb, var(--accent) 8%, var(--surface));
  color: var(--accent-hover);
}
.app-notes-kind {
  font-size: 0.65rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--muted);
}
.app-notes-title {
  font-size: 0.88rem;
  font-weight: 650;
  color: var(--text);
}
.app-notes-body-text {
  font-size: 0.78rem;
  line-height: 1.35;
  color: var(--muted);
}
.app-notes-date {
  font-size: 0.68rem;
  color: var(--muted);
}
.app-notes-empty {
  margin: 0.35rem 0 0.15rem;
  font-size: 0.82rem;
  color: var(--muted);
}
</style>
