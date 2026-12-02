<script setup lang="ts">
/**
 * Header notifications: deploy changelog + new origin tags.
 * Panel teleports to body so header/sidebar overflow never clips it.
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

const catalog = useCatalogStore()
const router = useRouter()

const open = ref(false)
const changelog = ref<ChangelogNotification[]>([])
const tagsClearedDate = ref(getCatalogNewClearedDate())
const rootEl = ref<HTMLElement | null>(null)
const btnEl = ref<HTMLButtonElement | null>(null)
const panelEl = ref<HTMLElement | null>(null)
const panelStyle = ref<Record<string, string>>({})

const rows = computed(() =>
  buildAppNotifications({
    changelog: changelog.value,
    tags: catalog.tags,
    tagsClearedDate: tagsClearedDate.value,
  }),
)
const unread = computed(() => unreadNotificationCount(rows.value))

async function refreshChangelog(signal?: AbortSignal): Promise<void> {
  changelog.value = await fetchChangelogNotifications(signal)
}

function refreshTagBaseline(): void {
  tagsClearedDate.value = getCatalogNewClearedDate()
}

function placePanel(): void {
  const btn = btnEl.value
  if (!btn) return
  const r = btn.getBoundingClientRect()
  const margin = 8
  const gap = 6
  const maxW = Math.min(20.5 * 16, window.innerWidth - margin * 2)
  // Prefer right-aligning to the button so the menu sits on the right side of the chrome.
  let left = r.right - maxW
  left = Math.max(margin, Math.min(left, window.innerWidth - maxW - margin))
  const top = Math.min(r.bottom + gap, window.innerHeight - margin)
  panelStyle.value = {
    position: 'fixed',
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
    width: `${Math.round(maxW)}px`,
    maxHeight: `${Math.round(Math.min(24 * 16, window.innerHeight - top - margin))}px`,
  }
}

async function toggle(): Promise<void> {
  open.value = !open.value
  if (open.value) {
    await nextTick()
    placePanel()
  }
}

function close(): void {
  open.value = false
}

async function onActivate(row: AppNotification): Promise<void> {
  const { tagsSince } = markNotificationRead(row)
  refreshTagBaseline()
  close()
  const href = row.href
  if (!href) return
  if (href.startsWith('http://') || href.startsWith('https://')) {
    window.open(href, '_blank', 'noopener,noreferrer')
    return
  }
  // Preserve tagsSince query if the tags row encoded it before clear.
  if (row.kind === 'tags' && tagsSince) {
    await router.push({ path: '/', query: { sort: 'posted', psince: tagsSince } })
    return
  }
  await router.push(href)
}

function onMarkAll(): void {
  markAllNotificationsRead(rows.value)
  refreshTagBaseline()
}

function onDocPointer(ev: PointerEvent): void {
  if (!open.value) return
  const t = ev.target
  if (!(t instanceof Node)) return
  if (rootEl.value?.contains(t)) return
  if (panelEl.value?.contains(t)) return
  close()
}

function onKey(ev: KeyboardEvent): void {
  if (ev.key === 'Escape' && open.value) close()
}

function onViewport(): void {
  if (open.value) placePanel()
}

let abort: AbortController | null = null
onMounted(() => {
  abort = new AbortController()
  void refreshChangelog(abort.signal)
  refreshTagBaseline()
  document.addEventListener('pointerdown', onDocPointer, true)
  window.addEventListener('keydown', onKey)
  window.addEventListener('resize', onViewport)
  window.addEventListener('scroll', onViewport, true)
})

onUnmounted(() => {
  abort?.abort()
  document.removeEventListener('pointerdown', onDocPointer, true)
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
  placePanel()
})

function kindLabel(kind: AppNotification['kind']): string {
  if (kind === 'tags') return 'Tags'
  if (kind === 'fix') return 'Fix'
  if (kind === 'note') return 'Note'
  return 'Feature'
}
</script>

<template>
  <div ref="rootEl" class="app-notes">
    <button
      ref="btnEl"
      type="button"
      class="app-notes-btn"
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

    <Teleport to="body">
      <div
        v-if="open"
        ref="panelEl"
        class="app-notes-panel"
        role="dialog"
        aria-label="Notifications"
        :style="panelStyle"
      >
        <div class="app-notes-head">
          <strong>Notifications</strong>
          <button
            v-if="unread > 0"
            type="button"
            class="app-notes-mark"
            @click="onMarkAll"
          >
            Mark all read
          </button>
        </div>
        <ul v-if="rows.length" class="app-notes-list">
          <li v-for="row in rows" :key="row.id" :class="{ unread: row.unread }">
            <button type="button" class="app-notes-item" @click="onActivate(row)">
              <span class="app-notes-kind">{{ kindLabel(row.kind) }}</span>
              <span class="app-notes-title">{{ row.title }}</span>
              <span class="app-notes-body">{{ row.body }}</span>
              <span class="app-notes-date">{{ row.publishedAt }}</span>
            </button>
          </li>
        </ul>
        <p v-else class="app-notes-empty">You’re all caught up.</p>
      </div>
    </Teleport>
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
  margin: 0;
  box-sizing: border-box;
  min-height: 40px;
  min-width: 40px;
  padding: 0.35rem 0.7rem;
  border: 1px solid color-mix(in srgb, var(--ink, #1a1a1a) 18%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--paper, #fff) 88%, var(--ink, #1a1a1a));
  color: var(--ink, #1a1a1a);
  font: inherit;
  cursor: pointer;
  line-height: 1;
}
.app-notes-btn.hot {
  border-color: color-mix(in srgb, var(--accent, #c45c26) 55%, transparent);
  background: color-mix(in srgb, var(--accent, #c45c26) 14%, var(--paper, #fff));
}
.app-notes-btn.open {
  outline: 2px solid color-mix(in srgb, var(--accent, #c45c26) 40%, transparent);
  outline-offset: 1px;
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
  background: var(--accent, #c45c26);
  color: #fff;
  font-size: 0.68rem;
  font-weight: 700;
  text-align: center;
}
</style>

<!-- Teleported panel is outside the component DOM; use unscoped styles. -->
<style>
.app-notes-panel {
  z-index: 1200;
  overflow: auto;
  padding: 0.55rem 0.6rem 0.65rem;
  border: 1px solid color-mix(in srgb, var(--ink, #1a1a1a) 16%, transparent);
  border-radius: 0.65rem;
  background: var(--paper, #fff);
  box-shadow: 0 10px 28px color-mix(in srgb, #000 16%, transparent);
  color: var(--ink, #1a1a1a);
  box-sizing: border-box;
}
.app-notes-panel .app-notes-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.45rem;
  font-size: 0.85rem;
}
.app-notes-panel .app-notes-mark {
  margin: 0;
  padding: 0.15rem 0.4rem;
  border: 0;
  border-radius: 0.35rem;
  background: transparent;
  color: color-mix(in srgb, var(--ink, #1a1a1a) 70%, transparent);
  font: inherit;
  font-size: 0.72rem;
  cursor: pointer;
  text-decoration: underline;
}
.app-notes-panel .app-notes-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.35rem;
}
.app-notes-panel .app-notes-item {
  display: grid;
  gap: 0.15rem;
  width: 100%;
  margin: 0;
  padding: 0.45rem 0.5rem;
  border: 1px solid transparent;
  border-radius: 0.45rem;
  background: color-mix(in srgb, var(--ink, #1a1a1a) 4%, transparent);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.app-notes-panel li.unread .app-notes-item {
  border-color: color-mix(in srgb, var(--accent, #c45c26) 35%, transparent);
  background: color-mix(in srgb, var(--accent, #c45c26) 10%, var(--paper, #fff));
}
.app-notes-panel .app-notes-kind {
  font-size: 0.65rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  opacity: 0.7;
}
.app-notes-panel .app-notes-title {
  font-size: 0.88rem;
  font-weight: 650;
}
.app-notes-panel .app-notes-body {
  font-size: 0.78rem;
  line-height: 1.35;
  opacity: 0.88;
}
.app-notes-panel .app-notes-date {
  font-size: 0.68rem;
  opacity: 0.55;
}
.app-notes-panel .app-notes-empty {
  margin: 0.35rem 0 0.15rem;
  font-size: 0.82rem;
  opacity: 0.7;
}
</style>
