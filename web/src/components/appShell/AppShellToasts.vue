<script setup lang="ts">
/**
 * Global offline/pack prompts, transfer progress snack, and snackbar toasts.
 */
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import CacheTransferDetailsDialog from '../CacheTransferDetailsDialog.vue'
import {
  driveCacheSyncState,
  driveCacheTransferLabel,
  isDriveCacheTransferActive,
} from '../../lib/google/driveCacheSync'
import { formatBytes } from '../../offline/storageEstimate'
import {
  reconnectMediaPromptVisible,
  reconnectMediaPlan,
  reconnectMediaBusy,
  reconnectMediaPromptMessage,
  reconnectMediaPromptActionLabel,
  acceptReconnectMediaPrompt,
  dismissReconnectMediaPrompt,
} from '../../composables/useReconnectCaches'
import { useOfflineLibraryStore } from '../../stores/offlineLibrary'
import { useOfflineModeStore } from '../../stores/offlineMode'
import { usePreferencesStore } from '../../stores/preferences'
import { useSnackbarStore } from '../../stores/snackbar'

const offlineLib = useOfflineLibraryStore()
const offlineMode = useOfflineModeStore()
const prefs = usePreferencesStore()
const snackbar = useSnackbarStore()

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
</template>

<style scoped>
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
  .toast {
    bottom: 1.25rem;
  }
  .toast-snack-raised {
    bottom: 5.75rem;
  }
}
</style>
