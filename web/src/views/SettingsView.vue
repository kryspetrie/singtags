<script setup lang="ts">
/**
 * Settings: display size, themes, offline cache / backups.
 */
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useOfflineLibraryStore } from '../stores/offlineLibrary'
import { useOfflineModeStore } from '../stores/offlineMode'
import { useFavoritesStore } from '../stores/favorites'
import { useCatalogStore } from '../stores/catalog'
import { usePreferencesStore } from '../stores/preferences'
import { useOnline } from '../composables/useOnline'
import { DEVICE_AUDIO_STORAGE_QUALITY } from '../types/audio'
import { estimateAudioDownloadBytes } from '../lib/offlineManifest'
import { useUserCollectionsStore } from '../stores/userCollections'
import { usePracticeStore } from '../stores/practice'
import {
  applyLocalStorageSnapshot,
  downloadAppStateBackup,
  loadAppStateBackupFile,
  restoreOfflineCacheBytes,
} from '../lib/appStateBackup'
import {
  formatBytes,
  isPersistentStorageAvailable,
} from '../offline/storageEstimate'
import {
  clearPdfRasterCache,
  MAX_PDF_RASTER_CACHE_MAX_MB,
  MIN_PDF_RASTER_CACHE_MAX_MB,
  pdfRasterCacheBytes,
} from '../offline/pdfRasterCache'
import SheetErodePreview from '../components/SheetErodePreview.vue'
import { APP_THEME_OPTIONS, type AppTheme } from '../lib/theme'
import { SHEET_ERODE_OPTIONS, type SheetErodeLevel } from '../lib/sheetErode'
import { useSortableListDrag } from '../composables/useSortableListDrag'
import {
  PRIMARY_NAV_ITEMS,
  PRIMARY_NAV_PIN_COUNT,
  PRIMARY_NAV_PIN_COUNT_MAX,
  canHidePrimaryNav,
  defaultPrimaryNavLayout,
  isPrimaryNavChromeToggleId,
  isPrimaryNavId,
  isPrimaryNavLab,
  isPrimaryNavSlotAvailable,
  preferredPinCountForLayout,
  resolvePrimaryNavPinCount,
  type PrimaryNavChromeMode,
  type PrimaryNavGates,
  type PrimaryNavSlotId,
} from '../lib/primaryNav'
import { primaryNavFitCapacity } from '../lib/primaryNavFit'
import {
  DRIVE_PUSH_BATCH_OPTIONS,
  drivePushBatchLabel,
  getDrivePushBatchSeconds,
  setDrivePushBatchSeconds,
} from '../lib/google/driveAppStateSync'
import {
  DRIVE_SYNC_POLL_OPTIONS,
  driveSyncPollLabel,
  getDriveSyncPollMinutes,
  setDriveSyncPollMinutes,
} from '../lib/google/driveSyncPoll'
import {
  driveCacheSyncState,
  driveCacheTransferLabel,
  ensureDriveCacheSync,
  isDriveCacheTransferActive,
  probeDriveCachePresence,
  restoreDriveCachePrefs,
  setDriveAudioCacheEnabled,
  setDriveSheetsCacheEnabled,
  type DriveCachePresence,
} from '../lib/google/driveCacheSync'
import {
  DRIVE_CACHE_MIRROR_WARN_MESSAGE,
  driveCacheMirrorNeedsConfirm,
} from '../lib/google/driveStorageEstimates'
import {
  googleAuthState,
  isDriveSyncEnabled,
  isGoogleConfigured,
  restoreGoogleConnection,
} from '../lib/google/googleAuth'
import {
  readDriveDownloadMbps,
  writeDriveDownloadMbps,
} from '../lib/google/downloadBudget'

const SETTINGS_TABS = ['appearance', 'offline'] as const
type SettingsTab = (typeof SETTINGS_TABS)[number]

function normalizeSettingsTab(raw: unknown): SettingsTab {
  if (typeof raw === 'string' && (SETTINGS_TABS as readonly string[]).includes(raw)) {
    return raw as SettingsTab
  }
  // Legacy ?tab=general → Appearance (Display size moved here).
  return 'appearance'
}

const route = useRoute()
const router = useRouter()
const activeTab = ref<SettingsTab>(normalizeSettingsTab(route.query.tab))

watch(
  () => route.query.tab,
  (tab) => {
    activeTab.value = normalizeSettingsTab(tab)
  },
)

function setTab(tab: SettingsTab): void {
  activeTab.value = tab
  void router.replace({
    path: '/settings',
    query: tab === 'appearance' ? {} : { tab },
  })
}

const offlineLib = useOfflineLibraryStore()
const offlineMode = useOfflineModeStore()
const favorites = useFavoritesStore()
const catalog = useCatalogStore()
const prefs = usePreferencesStore()
const { offline } = useOnline()

const driveConfigured = isGoogleConfigured()
const drivePollMinutes = ref(getDriveSyncPollMinutes())
const drivePushBatchSeconds = ref(getDrivePushBatchSeconds())
const driveDownloadMbps = ref(readDriveDownloadMbps())
/** Current full song cache is about this large; used only to explain the speed setting. */
const DRIVE_LIBRARY_MB = 700

const driveRestoreMinutes = computed(() => {
  const mbps = driveDownloadMbps.value
  if (!(mbps > 0)) return 1
  return Math.max(1, Math.round((DRIVE_LIBRARY_MB * 8) / mbps / 60))
})

function onDrivePollChange(event: Event): void {
  const el = event.target as HTMLSelectElement
  const mins = Number(el.value)
  setDriveSyncPollMinutes(mins)
  drivePollMinutes.value = getDriveSyncPollMinutes()
}

function onDrivePushBatchChange(event: Event): void {
  const el = event.target as HTMLSelectElement
  setDrivePushBatchSeconds(Number(el.value))
  drivePushBatchSeconds.value = getDrivePushBatchSeconds()
}

function onDriveDownloadMbps(event: Event): void {
  const el = event.target as HTMLInputElement
  driveDownloadMbps.value = writeDriveDownloadMbps(Number(el.value))
  el.value = String(driveDownloadMbps.value)
  if (driveCacheSyncState.status === 'hydrating') {
    driveCacheSyncState.downloadMbps = driveDownloadMbps.value
  }
}

const primaryNavGates = computed(
  (): PrimaryNavGates => ({
    localLibraryEnabled: prefs.localLibraryEnabled,
    singTogetherEnabled: prefs.singTogetherEnabled,
    tagStudioEnabled: prefs.tagRollEnabled,
    webrtcTransferEnabled: prefs.webrtcTransferEnabled,
    digitalTunerEnabled: prefs.digitalTunerEnabled,
  }),
)

/** Edit whichever chrome the Desktop sidebar toggle currently selects. */
const navChromeMode = computed((): PrimaryNavChromeMode =>
  prefs.primaryNavDesktopSidebar ? 'sidebar' : 'topbar',
)

const editingNavLayout = computed(() => prefs.primaryNavLayouts[navChromeMode.value])

const navOrderRows = computed(() => {
  const gates = primaryNavGates.value
  const layout = editingNavLayout.value
  const mode = navChromeMode.value
  const preferred = preferredPinCountForLayout(layout, mode)
  const pinCount = resolvePrimaryNavPinCount(preferred, primaryNavFitCapacity.value, mode)
  const inMoreSet = new Set(layout.inMore)
  let pinSlotIndex = 0
  return layout.order.map((id, index) => {
    const available = isPrimaryNavSlotAvailable(id, gates, layout.hidden, mode)
    const prefersMore = mode === 'sidebar' && inMoreSet.has(id)
    let pinned = false
    if (available && !(mode === 'sidebar' && prefersMore)) {
      pinned = pinSlotIndex < pinCount
      pinSlotIndex += 1
    }
    const lab = isPrimaryNavId(id) && isPrimaryNavLab(id)
    const canHide = isPrimaryNavChromeToggleId(id)
      ? true
      : isPrimaryNavId(id) && canHidePrimaryNav(id)
    const canPlace = mode === 'sidebar'
    return {
      id,
      index,
      item: PRIMARY_NAV_ITEMS[id],
      available,
      pinned,
      prefersMore,
      overflowToMore: available && !prefersMore && !pinned && mode === 'sidebar',
      lab,
      canHide,
      canPlace,
      hideChecked: lab
        ? !available
        : layout.hidden.includes(id),
      chromeToggle: isPrimaryNavChromeToggleId(id),
    }
  })
})

const showingPinCount = computed(() => {
  const mode = navChromeMode.value
  const preferred = preferredPinCountForLayout(editingNavLayout.value, mode)
  return resolvePrimaryNavPinCount(preferred, primaryNavFitCapacity.value, mode)
})

const isSidebarNavChrome = computed(() => navChromeMode.value === 'sidebar')

const { onHandlePointerDown, onDragEnter, rowDragClass, listDraggingClass } =
  useSortableListDrag<PrimaryNavSlotId>({
    rowSelector: 'li.nav-order-row',
    onReorder: (id, toIndex) => {
      prefs.movePrimaryNav(navChromeMode.value, id, toIndex)
    },
  })

function onNavHideChange(id: PrimaryNavSlotId, hide: boolean): void {
  if (isPrimaryNavId(id) && isPrimaryNavLab(id)) {
    const on = !hide
    switch (id) {
      case 'library':
        prefs.setLocalLibraryEnabled(on)
        break
      case 'matcher':
        prefs.setSingTogetherEnabled(on)
        break
      case 'tag-studio':
        prefs.setTagRollEnabled(on)
        break
      case 'wireless':
        prefs.setWebrtcTransferEnabled(on)
        break
      case 'tuner':
        prefs.setDigitalTunerEnabled(on)
        break
    }
    return
  }
  prefs.setPrimaryNavHidden(navChromeMode.value, id, hide)
}

function onNavInMoreChange(id: PrimaryNavSlotId, inMore: boolean): void {
  prefs.setPrimaryNavInMore('sidebar', id, inMore)
}

function navSlotLabel(row: {
  available: boolean
  pinned: boolean
  prefersMore?: boolean
  overflowToMore?: boolean
}): string {
  if (!row.available) return 'Hidden'
  if (navChromeMode.value === 'sidebar') {
    if (row.prefersMore) return 'In More'
    if (row.overflowToMore) return 'Sidebar → More (no room)'
    return 'In Sidebar'
  }
  if (!row.pinned) return 'In More'
  return 'In menu bar'
}

const isNavLayoutDefault = computed(() => {
  const mode = navChromeMode.value
  const layout = prefs.primaryNavLayouts[mode]
  const def = defaultPrimaryNavLayout(mode)
  if (mode === 'sidebar') {
    return (
      layout.order.join() === def.order.join() &&
      layout.hidden.length === 0 &&
      layout.inMore.join() === def.inMore.join()
    )
  }
  return (
    layout.order.join() === def.order.join() &&
    layout.hidden.length === 0 &&
    !layout.pinOverride &&
    layout.pinCount === PRIMARY_NAV_PIN_COUNT
  )
})

const confirmClear = ref(false)
const confirmCullUpgrades = ref(false)
const cacheFileInput = ref<HTMLInputElement | null>(null)
const appBackupFileInput = ref<HTMLInputElement | null>(null)
const includeCacheInAppBackup = ref(false)
const appBackupBusy = ref(false)
const appBackupMessage = ref<string | null>(null)
const pdfRasterBytes = ref<number | null>(null)
const pdfRasterClearBusy = ref(false)
const userCollections = useUserCollectionsStore()
const practice = usePracticeStore()

function bumpScale(delta: number): void {
  prefs.nudgeUiScale(delta)
}

function onThemeChange(theme: AppTheme): void {
  prefs.setAppTheme(theme)
}

function onSheetErodeChange(level: SheetErodeLevel): void {
  prefs.setSheetErode(level)
}

async function refreshPdfRasterMeter(): Promise<void> {
  try {
    pdfRasterBytes.value = await pdfRasterCacheBytes()
  } catch {
    pdfRasterBytes.value = null
  }
}

function onPdfRasterMaxMbInput(event: Event): void {
  const raw = Number((event.target as HTMLInputElement).value)
  prefs.setPdfRasterCacheMaxMb(raw)
  void refreshPdfRasterMeter()
}

async function onClearPdfRasterCache(): Promise<void> {
  if (pdfRasterClearBusy.value) return
  pdfRasterClearBusy.value = true
  try {
    await clearPdfRasterCache()
    await refreshPdfRasterMeter()
  } finally {
    pdfRasterClearBusy.value = false
  }
}

/** Show the protect button only when the API exists and persistence is not already granted. */
const canRequestPersistentStorage = computed(
  () => isPersistentStorageAvailable() && !offlineLib.estimate?.persisted,
)
const persistBusy = ref(false)
const persistNotice = ref('')
const persistNoticeOk = ref(false)

async function onProtectOfflineData(): Promise<void> {
  if (persistBusy.value || !canRequestPersistentStorage.value) return
  persistBusy.value = true
  persistNotice.value = 'Asking the browser to protect offline data…'
  persistNoticeOk.value = true
  try {
    const ok = await offlineLib.requestPersistentStorage()
    const granted = ok || !!offlineLib.estimate?.persisted
    persistNoticeOk.value = granted
    persistNotice.value = granted
      ? 'Protected. This browser will try to keep SingTags’ offline sheets and tracks when storage is low.'
      : 'This browser did not grant protection. It does not show a permission dialog. Chrome usually allows this only after SingTags is installed, or after you use the site often. Until then it can still delete the cache when storage is low.'
  } finally {
    persistBusy.value = false
  }
}

onMounted(async () => {
  offlineLib.restoreCatalogCached()
  restoreGoogleConnection()
  restoreDriveCachePrefs()
  drivePollMinutes.value = getDriveSyncPollMinutes()
  drivePushBatchSeconds.value = getDrivePushBatchSeconds()
  driveDownloadMbps.value = readDriveDownloadMbps()
  void refreshPdfRasterMeter()
  // Always refresh manifests when online so new remote tags can be detected.
  if (!offline.value || !offlineLib.loaded) await offlineLib.loadManifests()
  else await offlineLib.refreshEstimate()
  await offlineLib.refreshCacheReady().catch(() => undefined)
  if (googleAuthState.connected) void refreshDrivePresence()
})

watch(
  () => googleAuthState.connected,
  (connected) => {
    if (connected) void refreshDrivePresence()
    else drivePresence.value = null
  },
)

const sheetsPct = computed(() => {
  const p = offlineLib.sheetsProgress
  if (!p) return offlineLib.sheetsStatus === 'done' ? 100 : 0
  return Math.round(p.ratio * 100)
})

const audioPct = computed(() => {
  const p = offlineLib.audioProgress
  if (!p) return offlineLib.audioStatus === 'done' ? 100 : 0
  return Math.round(p.ratio * 100)
})

const cachePct = computed(() => {
  const p = offlineLib.cacheProgress
  if (!p) return 0
  return Math.round(p.ratio * 100)
})

const metered = computed(() => offlineLib.isLikelyMeteredConnection())

/** Source-aware song-cache transfer line (Drive vs SingTags). */
const songCacheTransferStatus = computed(() => {
  if (isDriveCacheTransferActive()) {
    return driveCacheTransferLabel()
  }
  const sheetsOn = offlineLib.sheetsStatus === 'running'
  const audioOn = offlineLib.audioStatus === 'running'
  if (sheetsOn && audioOn) return 'Downloading sheets & tracks from SingTags…'
  if (sheetsOn) {
    return offlineLib.sheetsProgress?.label
      ? `${offlineLib.sheetsProgress.label} (from SingTags)`
      : 'Downloading sheets from SingTags…'
  }
  if (audioOn) {
    return offlineLib.audioProgress?.label
      ? `${offlineLib.audioProgress.label} (from SingTags)`
      : 'Downloading tracks from SingTags…'
  }
  if (offlineLib.packSyncBusy) return 'Syncing offline library from SingTags…'
  // Idle leftover from the last Drive transfer (e.g. “Uploaded 12 files…”).
  return driveCacheTransferLabel()
})

const songCacheDevicePrefs = computed(() => {
  const bits: string[] = []
  if (driveCacheSyncState.sheetsEnabled) bits.push('sheets')
  if (driveCacheSyncState.audioEnabled) bits.push('tracks')
  if (!bits.length) return 'This device is not set to keep a song cache.'
  return `This device caches ${bits.join(' & ')}${
    googleAuthState.connected ? ' (Google Drive when available, else SingTags)' : ' from SingTags'
  }.`
})

const sheetsTagTotal = computed(() => offlineLib.sheetsManifest?.entries.length ?? 0)
const audioTagTotal = computed(() => offlineLib.audioManifest?.entries.length ?? 0)

function readyTagCount(kind: 'sheets' | 'audio'): number {
  let n = 0
  for (const ready of catalog.cacheReadyByTag.values()) {
    if (ready[kind]) n++
  }
  return n
}

const sheetsTagsReady = computed(() => readyTagCount('sheets'))
const audioTagsReady = computed(() => readyTagCount('audio'))

function tagCountLabel(ready: number, total: number, cachedFiles: number): string {
  const knowReady = catalog.cacheReadyByTag.size > 0
  if (knowReady && total > 0) return `${ready.toLocaleString()} of ${total.toLocaleString()} tags`
  if (knowReady && ready > 0) return `${ready.toLocaleString()} tags`
  if (cachedFiles > 0 && total > 0) return `${total.toLocaleString()} tags`
  return ''
}

const sheetsOnDeviceTags = computed(() =>
  tagCountLabel(sheetsTagsReady.value, sheetsTagTotal.value, offlineLib.sheetsCachedCount),
)
const audioOnDeviceTags = computed(() =>
  tagCountLabel(audioTagsReady.value, audioTagTotal.value, offlineLib.audioCachedCount),
)

const drivePresence = ref<DriveCachePresence | null>(null)
const drivePresenceBusy = ref(false)
const driveForceBusy = ref(false)
const driveForceError = ref('')

const canForceDriveSync = computed(
  () =>
    googleAuthState.connected &&
    !offline.value &&
    !driveForceBusy.value &&
    !isDriveCacheTransferActive() &&
    (driveCacheSyncState.sheetsEnabled || driveCacheSyncState.audioEnabled),
)

async function refreshDrivePresence(): Promise<void> {
  if (!googleAuthState.connected || offline.value) {
    drivePresence.value = null
    return
  }
  drivePresenceBusy.value = true
  try {
    drivePresence.value = await probeDriveCachePresence({ allowTokenPrompt: false })
  } catch (e) {
    driveForceError.value = e instanceof Error ? e.message : String(e)
  } finally {
    drivePresenceBusy.value = false
  }
}

function onDriveSheetsToggle(event: Event): void {
  const on = (event.target as HTMLInputElement).checked
  if (on && driveCacheMirrorNeedsConfirm(offlineLib.sheetsTotalBytes)) {
    if (!window.confirm(DRIVE_CACHE_MIRROR_WARN_MESSAGE)) {
      ;(event.target as HTMLInputElement).checked = false
      return
    }
  }
  setDriveSheetsCacheEnabled(on)
}

function onDriveAudioToggle(event: Event): void {
  const on = (event.target as HTMLInputElement).checked
  if (on && driveCacheMirrorNeedsConfirm(audioDownloadBytes.value)) {
    if (!window.confirm(DRIVE_CACHE_MIRROR_WARN_MESSAGE)) {
      ;(event.target as HTMLInputElement).checked = false
      return
    }
  }
  setDriveAudioCacheEnabled(on)
}

async function onForceDriveSync(): Promise<void> {
  if (!canForceDriveSync.value) return
  driveForceBusy.value = true
  driveForceError.value = ''
  try {
    await ensureDriveCacheSync({ allowTokenPrompt: true })
    await refreshDrivePresence()
  } catch (e) {
    driveForceError.value = e instanceof Error ? e.message : String(e)
  } finally {
    driveForceBusy.value = false
  }
}

const audioDownloadBytes = computed(() =>
  estimateAudioDownloadBytes(
    offlineLib.audioManifest,
    'all',
    [],
    DEVICE_AUDIO_STORAGE_QUALITY,
  ),
)

const audioDownloadLabel = computed(() => offlineLib.formatBytes(audioDownloadBytes.value))

/** True when the offline audio pack file count matches (or exceeds) the manifest. */
const audioPackComplete = computed(
  () =>
    offlineLib.audioExpectedCount > 0 &&
    offlineLib.audioCachedCount >= offlineLib.audioExpectedCount,
)

/** Any pack download in flight (including Sync missing). */
const packDownloadBusy = computed(
  () =>
    offlineLib.packSyncBusy ||
    offlineLib.sheetsStatus === 'running' ||
    offlineLib.audioStatus === 'running',
)

const sheetsActionLabel = computed(() => {
  if (offlineLib.packSyncBusy && offlineLib.sheetsStatus === 'running') {
    return 'Syncing sheets…'
  }
  if (offlineLib.sheetsStatus === 'error') return 'Retry sheets'
  if (offlineLib.sheetsStatus === 'paused' || offlineLib.sheetsStatus === 'quota') {
    return 'Resume sheets'
  }
  if (offlineLib.sheetsSyncAvailable) {
    const missing = sheetsTagTotal.value - sheetsTagsReady.value
    return catalog.cacheReadyByTag.size > 0 && missing > 0
      ? `Sync missing sheets (${missing.toLocaleString()} tags)`
      : 'Sync missing sheets'
  }
  if (
    offlineLib.sheetsExpectedCount > 0 &&
    offlineLib.sheetsCachedCount < offlineLib.sheetsExpectedCount
  ) {
    const missing = sheetsTagTotal.value - sheetsTagsReady.value
    return catalog.cacheReadyByTag.size > 0 && missing > 0
      ? `Continue sheets (${missing.toLocaleString()} tags left)`
      : 'Continue sheets'
  }
  if (offlineLib.sheetsStatus === 'done' || offlineLib.sheetsCachedCount > 0) {
    return 'Sheets up to date'
  }
  return 'Download all sheets'
})

const audioActionLabel = computed(() => {
  if (offlineLib.packSyncBusy && offlineLib.audioStatus === 'running') {
    return 'Syncing tracks…'
  }
  if (offlineLib.audioStatus === 'error') return 'Retry audio'
  if (offlineLib.audioStatus === 'paused' || offlineLib.audioStatus === 'quota') {
    return 'Resume audio'
  }
  if (offlineLib.audioSyncAvailable) {
    const missing = audioTagTotal.value - audioTagsReady.value
    return catalog.cacheReadyByTag.size > 0 && missing > 0
      ? `Sync missing tracks (${missing.toLocaleString()} tags)`
      : 'Sync missing tracks'
  }
  if (
    offlineLib.audioExpectedCount > 0 &&
    offlineLib.audioCachedCount < offlineLib.audioExpectedCount
  ) {
    const missing = audioTagTotal.value - audioTagsReady.value
    return catalog.cacheReadyByTag.size > 0 && missing > 0
      ? `Continue tracks (${missing.toLocaleString()} tags left)`
      : 'Continue tracks'
  }
  if (offlineLib.audioStatus === 'done' || offlineLib.audioCachedCount > 0) {
    return 'Tracks up to date'
  }
  return 'Download learning tracks'
})

/** Primary sheets CTA: resume / retry / sync missing / continue incomplete / first download. */
const canStartSheetsAction = computed(() => {
  if (offline.value || packDownloadBusy.value) return false
  if (
    offlineLib.sheetsStatus === 'paused' ||
    offlineLib.sheetsStatus === 'quota' ||
    offlineLib.sheetsStatus === 'error'
  ) {
    return true
  }
  if (offlineLib.sheetsSyncAvailable) return true
  if (
    offlineLib.sheetsExpectedCount > 0 &&
    offlineLib.sheetsCachedCount < offlineLib.sheetsExpectedCount
  ) {
    return true
  }
  if (offlineLib.sheetsCachedCount === 0) return true
  return false
})

/** Primary audio CTA: resume / retry / sync missing / continue incomplete / first download. */
const canStartAudioDownload = computed(() => {
  if (offline.value || packDownloadBusy.value) return false
  if (
    offlineLib.audioStatus === 'paused' ||
    offlineLib.audioStatus === 'quota' ||
    offlineLib.audioStatus === 'error'
  ) {
    return true
  }
  if (offlineLib.audioSyncAvailable) return true
  if (
    offlineLib.audioExpectedCount > 0 &&
    offlineLib.audioCachedCount < offlineLib.audioExpectedCount
  ) {
    return true
  }
  if (offlineLib.audioCachedCount === 0) return true
  return false
})

const packSyncBanner = computed(() => {
  if (offlineLib.packSyncBusy) {
    return 'Syncing missing sheets and learning tracks… Already-cached files are skipped.'
  }
  const sheets = offlineLib.sheetsSyncAvailable
  const audio = offlineLib.audioSyncAvailable
  if (!sheets && !audio) return null
  if (sheets && audio) {
    return `New tags are available remotely — ${offlineLib.sheetsMissingCount} sheet file(s) and ${offlineLib.audioMissingCount} audio file(s) aren’t on this device yet. Sync keeps what you already have and only downloads the missing files.`
  }
  if (sheets) {
    return `New tags are available remotely — ${offlineLib.sheetsMissingCount} sheet file(s) aren’t on this device yet. Sync keeps what you already have and only downloads the missing files.`
  }
  return `New learning tracks are available remotely — ${offlineLib.audioMissingCount} audio file(s) aren’t on this device yet. Sync keeps what you already have and only downloads the missing files.`
})

const packSyncBannerBtnLabel = computed(() =>
  offlineLib.packSyncBusy ? 'Syncing…' : 'Sync missing',
)

const canSyncMissing = computed(
  () =>
    !offline.value &&
    !packDownloadBusy.value &&
    (offlineLib.sheetsSyncAvailable || offlineLib.audioSyncAvailable),
)

const hasOfflineCache = computed(
  () =>
    offlineLib.sheetsCachedCount > 0 ||
    offlineLib.audioCachedCount > 0 ||
    favorites.count > 0 ||
    !!offlineLib.catalogCachedAt,
)


async function onExportAppState(): Promise<void> {
  appBackupBusy.value = true
  appBackupMessage.value = null
  try {
    await favorites.ensureLoaded()
    const result = await downloadAppStateBackup(
      {
        records: favorites.records,
        collections: userCollections.exportSnapshot(),
        practice: practice.exportSnapshot(),
      },
      {
        includeCache: includeCacheInAppBackup.value,
        onProgress: (p) => {
          offlineLib.cacheProgress = p
        },
      },
    )
    appBackupMessage.value = result.includeCache
      ? 'Downloaded app backup zip (includes offline cache).'
      : 'Downloaded app-state JSON (settings & favorites; no media cache).'
  } catch (e) {
    appBackupMessage.value = e instanceof Error ? e.message : String(e)
  } finally {
    appBackupBusy.value = false
    offlineLib.cacheProgress = null
  }
}

async function onImportAppStateFile(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  appBackupBusy.value = true
  appBackupMessage.value = null
  try {
    const { state, cacheBytes } = await loadAppStateBackupFile(file, (p) => {
      offlineLib.cacheProgress = p
    })
    await favorites.importFromJson(state.favorites.starred, false)
    userCollections.replaceAll(state.favorites.collections)
    practice.importSnapshot(state.favorites.practice)
    applyLocalStorageSnapshot(state.localStorage)
    if (cacheBytes) {
      await restoreOfflineCacheBytes(cacheBytes, (p) => {
        offlineLib.cacheProgress = p
      })
    }
    appBackupMessage.value = 'App backup restored. Reloading…'
    window.setTimeout(() => window.location.reload(), 400)
  } catch (err) {
    appBackupMessage.value = err instanceof Error ? err.message : String(err)
    appBackupBusy.value = false
    offlineLib.cacheProgress = null
  } finally {
    input.value = ''
  }
}

async function onExportCache(): Promise<void> {
  await offlineLib.exportOfflineCache()
}

async function onImportCacheFile(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    await offlineLib.importOfflineCache(file)
    prefs.hydratePitchPipePrefs()
    await favorites.refresh()
  } finally {
    input.value = ''
  }
}

function onClearCacheClick(): void {
  if (!confirmClear.value) {
    confirmClear.value = true
    return
  }
  void clearAllCache()
}

async function clearAllCache(): Promise<void> {
  await offlineLib.clearAllOfflineData()
  await favorites.refresh()
  catalog.setCacheReadyIndex(new Map())
  userCollections.replaceAll([])
  practice.importSnapshot({ order: [], autoAdvance: practice.autoAdvance })
  confirmClear.value = false
}

function cancelClear(): void {
  confirmClear.value = false
}

function onCullUpgradesClick(): void {
  if (!confirmCullUpgrades.value) {
    confirmCullUpgrades.value = true
    return
  }
  void cullUpgrades()
}

async function cullUpgrades(): Promise<void> {
  await offlineLib.cullUpgradeCaches()
  await favorites.refresh()
  confirmCullUpgrades.value = false
}

function cancelCullUpgrades(): void {
  confirmCullUpgrades.value = false
}
</script>

<template>
  <section class="settings" aria-label="Settings">
    <h1 class="settings-title">Settings</h1>
    <p class="hint help-link">
      New here?
      <RouterLink to="/help">Help — what each module is for</RouterLink>
    </p>

    <div class="ctrl-tabs settings-tabs" role="tablist" aria-label="Settings sections">
      <button
        type="button"
        class="ctrl-tab"
        role="tab"
        :aria-selected="activeTab === 'appearance'"
        @click="setTab('appearance')"
      >
        Appearance
      </button>
      <button
        type="button"
        class="ctrl-tab"
        role="tab"
        :aria-selected="activeTab === 'offline'"
        @click="setTab('offline')"
      >
        Offline
      </button>
    </div>

    <div v-show="activeTab === 'appearance'" role="tabpanel" aria-label="Appearance">
      <section class="card" aria-labelledby="display-h">
        <h2 id="display-h">Display size</h2>
        <p class="hint">Scale the whole app from 70% to 130%.</p>
        <div class="scale-row" role="group" aria-label="Display size">
          <button
            type="button"
            class="btn btn-ghost scale-nudge"
            :disabled="prefs.uiScalePercent <= 70"
            aria-label="Decrease display size"
            @click="bumpScale(-5)"
          >
            −
          </button>
          <span class="scale-pct" aria-live="polite">{{ prefs.uiScalePercent }}%</span>
          <button
            type="button"
            class="btn btn-ghost scale-nudge"
            :disabled="prefs.uiScalePercent >= 130"
            aria-label="Increase display size"
            @click="bumpScale(5)"
          >
            +
          </button>
          <button
            type="button"
            class="btn btn-ghost"
            :disabled="prefs.uiScalePercent === 100"
            @click="prefs.resetUiScale()"
          >
            Reset
          </button>
        </div>
      </section>

      <section class="card" aria-labelledby="nav-h">
        <h2 id="nav-h">Navigation</h2>
        <p class="hint">
          On wide screens, pick a desktop chrome. Phones keep bottom tabs. Settings below apply to
          the layout you select; each mode keeps its own order.
          <template v-if="isSidebarNavChrome">
            Reorder items, then choose In Sidebar or In More. Hidden removes an item entirely
            (Labs features are turned off). If the window is too short, extra Sidebar items spill
            into More (about {{ showingPinCount }} fit on this screen).
          </template>
          <template v-else>
            Checked items appear in the menu bar or More; unchecked items are hidden (Labs features
            are turned off). The first {{ showingPinCount }} visible items sit in the menu bar.
          </template>
        </p>
        <div
          class="layout-choice-grid"
          role="radiogroup"
          aria-label="Desktop navigation layout"
        >
          <label
            class="layout-choice"
            :class="{ on: !prefs.primaryNavDesktopSidebar }"
          >
            <input
              type="radio"
              name="desktop-nav-layout"
              class="theme-radio"
              :checked="!prefs.primaryNavDesktopSidebar"
              @change="prefs.setPrimaryNavDesktopSidebar(false)"
            />
            <span class="layout-preview" aria-hidden="true">
              <span class="layout-preview-frame layout-preview-topbar">
                <span class="layout-preview-top">
                  <span class="layout-preview-brand" />
                  <span class="layout-preview-pins">
                    <span /><span /><span />
                  </span>
                </span>
                <span class="layout-preview-body" />
              </span>
            </span>
            <span class="theme-copy">
              <span class="theme-label">Top bar</span>
              <span class="theme-hint">Pins across the top, like a classic menu bar.</span>
            </span>
          </label>
          <label
            class="layout-choice"
            :class="{ on: prefs.primaryNavDesktopSidebar }"
          >
            <input
              type="radio"
              name="desktop-nav-layout"
              class="theme-radio"
              :checked="prefs.primaryNavDesktopSidebar"
              @change="prefs.setPrimaryNavDesktopSidebar(true)"
            />
            <span class="layout-preview" aria-hidden="true">
              <span class="layout-preview-frame layout-preview-sidebar">
                <span class="layout-preview-row">
                  <span class="layout-preview-rail">
                    <span /><span /><span /><span />
                  </span>
                  <span class="layout-preview-body" />
                </span>
              </span>
            </span>
            <span class="theme-copy">
              <span class="theme-label">Sidebar</span>
              <span class="theme-hint">
                Left rail on wide screens (no top title bar). Collapse « / » is remembered on this
                device.
              </span>
            </span>
          </label>
        </div>
        <template v-if="!isSidebarNavChrome">
          <label
            class="theme-option sheet-pref-toggle nav-override"
            :class="{ on: editingNavLayout.pinOverride }"
          >
            <input
              type="checkbox"
              class="theme-radio"
              role="switch"
              :checked="editingNavLayout.pinOverride"
              :aria-checked="editingNavLayout.pinOverride"
              aria-label="Override max menu size"
              @change="
                prefs.setPrimaryNavPinOverride(navChromeMode, !editingNavLayout.pinOverride)
              "
            />
            <span class="theme-copy">
              <span class="theme-label">Override max menu size</span>
              <span class="theme-hint">
                Default is {{ PRIMARY_NAV_PIN_COUNT }} items (+ More). Raise the count to pin more
                when there is room.
              </span>
            </span>
          </label>
          <div
            v-if="editingNavLayout.pinOverride"
            class="scale-row nav-pin-count"
            role="group"
            aria-label="Preferred menu size"
          >
            <button
              type="button"
              class="btn btn-ghost scale-nudge"
              :disabled="editingNavLayout.pinCount <= 1"
              aria-label="Decrease menu size"
              @click="prefs.nudgePrimaryNavPinCount(navChromeMode, -1)"
            >
              −
            </button>
            <span class="scale-pct" aria-live="polite">{{ editingNavLayout.pinCount }}</span>
            <button
              type="button"
              class="btn btn-ghost scale-nudge"
              :disabled="editingNavLayout.pinCount >= PRIMARY_NAV_PIN_COUNT_MAX"
              aria-label="Increase menu size"
              @click="prefs.nudgePrimaryNavPinCount(navChromeMode, 1)"
            >
              +
            </button>
            <span v-if="showingPinCount < editingNavLayout.pinCount" class="nav-fit-note">
              Showing {{ showingPinCount }} on this screen
            </span>
          </div>
        </template>
        <ol
          class="nav-order-list"
          :class="listDraggingClass"
          aria-label="Navigation order"
        >
          <li
            v-for="row in navOrderRows"
            :key="row.id"
            class="nav-order-row sortable-row"
            :class="[
              rowDragClass(row.id, row.index),
              {
                pinned: row.pinned,
                hidden: !row.available,
                'prefers-more': isSidebarNavChrome && row.prefersMore,
              },
            ]"
            :data-id="row.id"
            :data-index="row.index"
            @pointerenter="onDragEnter($event, row.index)"
          >
            <button
              type="button"
              class="drag-handle"
              :aria-label="`Drag ${row.item.label} to reorder`"
              aria-roledescription="sortable"
              @pointerdown="onHandlePointerDown($event, row.id, row.index)"
            >
              ⠿
            </button>
            <template v-if="isSidebarNavChrome">
              <button
                v-if="row.canPlace"
                type="button"
                class="nav-place-btn"
                :class="{ more: row.prefersMore }"
                :disabled="row.hideChecked"
                :aria-pressed="!row.prefersMore"
                :aria-label="
                  row.prefersMore
                    ? `Move ${row.item.label} to sidebar`
                    : `Move ${row.item.label} to More`
                "
                :title="row.prefersMore ? 'In More' : 'In Sidebar'"
                @click="onNavInMoreChange(row.id, !row.prefersMore)"
              >
                {{ row.prefersMore ? 'More' : 'Sidebar' }}
              </button>
              <button
                v-if="row.canHide"
                type="button"
                class="nav-hide-btn"
                :class="{ on: row.hideChecked }"
                :aria-pressed="row.hideChecked"
                :aria-label="
                  row.lab
                    ? row.hideChecked
                      ? `Enable ${row.item.label} lab`
                      : `Disable ${row.item.label} lab`
                    : row.hideChecked
                      ? `Show ${row.item.label}`
                      : `Hide ${row.item.label}`
                "
                :title="row.hideChecked ? 'Hidden' : 'Visible'"
                @click="onNavHideChange(row.id, !row.hideChecked)"
              >
                {{ row.hideChecked ? 'Hidden' : 'Hide' }}
              </button>
            </template>
            <button
              v-else-if="row.canHide"
              type="button"
              class="sel-btn"
              :class="{ on: !row.hideChecked }"
              :aria-pressed="!row.hideChecked"
              :aria-label="
                row.lab
                  ? row.hideChecked
                    ? `Enable ${row.item.label} lab`
                    : `Disable ${row.item.label} lab`
                  : row.hideChecked
                    ? `Show ${row.item.label} in navigation`
                    : `Hide ${row.item.label} from navigation`
              "
              :title="
                row.lab
                  ? row.hideChecked
                    ? 'Enable this Labs feature'
                    : 'Disable this Labs feature'
                  : row.hideChecked
                    ? 'Show in menu bar / More'
                    : 'Hide from menu bar and More'
              "
              @click="onNavHideChange(row.id, !row.hideChecked)"
            >
              {{ row.hideChecked ? '' : '✓' }}
            </button>
            <div class="nav-order-main">
              <span class="nav-order-title">{{ row.item.label }}</span>
              <span class="nav-order-desc">{{ row.item.desc }}</span>
              <span class="nav-order-slot">{{ navSlotLabel(row) }}</span>
            </div>
          </li>
        </ol>
        <div class="nav-order-actions">
          <button
            type="button"
            class="btn btn-ghost"
            :disabled="isNavLayoutDefault"
            @click="prefs.resetPrimaryNavOrder(navChromeMode)"
          >
            Reset order
          </button>
        </div>
      </section>

      <section class="card" aria-labelledby="theme-h">
        <h2 id="theme-h">Theme</h2>
        <p class="hint">Choose a color theme for the app chrome. Sheet options below adjust chart readability.</p>
        <div class="theme-list" role="radiogroup" aria-labelledby="theme-h">
          <label
            v-for="opt in APP_THEME_OPTIONS"
            :key="opt.value"
            class="theme-option"
            :class="{ on: prefs.appTheme === opt.value }"
          >
            <input
              type="radio"
              name="app-theme"
              class="theme-radio"
              :value="opt.value"
              :checked="prefs.appTheme === opt.value"
              @change="onThemeChange(opt.value)"
            />
            <span class="theme-copy">
              <span class="theme-label">{{ opt.label }}</span>
              <span class="theme-hint">{{ opt.hint }}</span>
            </span>
          </label>
        </div>
      </section>

      <section class="card" aria-labelledby="embolden-h">
        <h2 id="embolden-h">Text</h2>
        <label class="theme-option sheet-pref-toggle" :class="{ on: prefs.emboldenText }">
          <input
            type="checkbox"
            class="theme-radio"
            role="switch"
            :checked="prefs.emboldenText"
            :aria-checked="prefs.emboldenText"
            aria-labelledby="embolden-h"
            @change="prefs.setEmboldenText(!prefs.emboldenText)"
          />
          <span class="theme-copy">
            <span class="theme-label">Embolden text</span>
            <span class="theme-hint">
              Make app text slightly heavier for easier reading. Does not change sheet music ink
              (use Erode below for charts).
            </span>
          </span>
        </label>
      </section>

      <section class="card" aria-labelledby="sheet-music-h">
        <h2 id="sheet-music-h">Sheet music</h2>
        <p class="hint">
          Erode and invert are baked into the sheet image before it is drawn. Erode uses a
          dark-favoring high-contrast curve (preview below).
        </p>
        <div
          class="theme-list"
          role="radiogroup"
          aria-label="Sheet erode intensity"
        >
          <label
            v-for="opt in SHEET_ERODE_OPTIONS"
            :key="opt.value"
            class="theme-option sheet-pref-toggle"
            :class="{ on: prefs.sheetErode === opt.value }"
          >
            <input
              type="radio"
              name="sheet-erode"
              class="theme-radio"
              :value="opt.value"
              :checked="prefs.sheetErode === opt.value"
              @change="onSheetErodeChange(opt.value)"
            />
            <span class="theme-copy">
              <span class="theme-label">Erode: {{ opt.label }}</span>
              <span class="theme-hint">{{ opt.hint }}</span>
            </span>
          </label>
        </div>
        <label
          class="theme-option sheet-pref-toggle sheet-invert-row"
          :class="{ on: prefs.sheetInvert }"
        >
          <input
            type="checkbox"
            class="theme-radio"
            role="switch"
            :checked="prefs.sheetInvert"
            :aria-checked="prefs.sheetInvert"
            aria-label="Invert sheet music"
            @change="prefs.setSheetInvert(!prefs.sheetInvert)"
          />
          <span class="theme-copy">
            <span class="theme-label">Invert sheet music</span>
            <span class="theme-hint">
              Flip chart colors for low-light reading (black paper, light ink). Independent of app
              theme.
            </span>
          </span>
        </label>
        <SheetErodePreview :level="prefs.sheetErode" :invert="prefs.sheetInvert" />
      </section>
    </div>

    <div v-show="activeTab === 'offline'" role="tabpanel" aria-label="Offline">
    <section class="connection-card" aria-labelledby="connection-h">
      <div class="connection-row">
        <div class="connection-copy">
          <h2 id="connection-h">
            Connection
            <span class="connection-state">{{ offline ? 'Offline' : 'Online' }}</span>
          </h2>
          <p class="hint">
            Go offline to use cached sheets and tracks only — saves data and avoids downloads on
            slow or metered connections.
            <template v-if="prefs.zipExportsEnabled">
              Zip exports for sharing files live under Downloads &amp; Exports.
            </template>
          </p>
        </div>
        <div class="connection-actions">
          <RouterLink
            v-if="prefs.zipExportsEnabled"
            class="btn btn-ghost"
            to="/queue"
          >Downloads &amp; Exports</RouterLink>
          <button
            type="button"
            class="btn connection-btn"
            :class="offlineMode.manualOffline ? 'btn-primary' : 'btn-ghost'"
            @click="offlineMode.toggleManualOffline()"
          >
            {{ offlineMode.manualOffline ? 'Go online' : 'Go offline' }}
          </button>
        </div>
      </div>
    </section>

    <section
      v-if="driveConfigured"
      class="card primary-card"
      aria-labelledby="drive-poll-h"
    >
      <h2 id="drive-poll-h">Google Drive sync</h2>
      <p class="hint">
        Favorites, recents, settings, Tag Studio, My Library, and recordings upload in a short
        batch after you change them (Labs Drive sync must be on). A separate check pulls newer
        copies down from Drive. Song-cache mirror toggles below stay on this device only — they
        do not sync via app-state. Uses the signed-in tab token — no login popup from the
        background.
      </p>
      <p v-if="googleAuthState.connected" class="hint" role="status">
        Signed in{{ googleAuthState.email ? ` as ${googleAuthState.email}` : '' }}
        <template v-if="!isDriveSyncEnabled()"> — turn on Drive sync from Labs (beta)</template>.
      </p>
      <p v-else class="hint">
        Not signed in — enable Google Drive sync in Labs (your email must be added by Krys as a beta
        tester), then Log in.
      </p>
      <label class="drive-poll-row">
        <span class="drive-poll-label">Send changes</span>
        <select
          class="drive-poll-select"
          :value="String(drivePushBatchSeconds)"
          aria-label="How soon local favorites and settings upload"
          @change="onDrivePushBatchChange"
        >
          <option
            v-for="seconds in DRIVE_PUSH_BATCH_OPTIONS"
            :key="seconds"
            :value="String(seconds)"
          >
            {{ drivePushBatchLabel(seconds) }}
          </option>
        </select>
      </label>
      <p class="hint">
        Stars, recents, and settings wait this long so a burst of edits becomes one upload.
      </p>
      <label class="drive-poll-row">
        <span class="drive-poll-label">Check Drive for updates</span>
        <select
          class="drive-poll-select"
          :value="String(drivePollMinutes)"
          aria-label="How often to pull newer favorites and settings from Drive"
          @change="onDrivePollChange"
        >
          <option
            v-for="mins in DRIVE_SYNC_POLL_OPTIONS"
            :key="mins"
            :value="String(mins)"
          >
            {{ driveSyncPollLabel(mins) }}
          </option>
        </select>
      </label>
      <label class="drive-poll-row">
        <span class="drive-poll-label">Download speed limit</span>
        <span class="drive-speed">
          <input
            class="drive-poll-select drive-speed-input"
            type="number"
            min="0.5"
            max="200"
            step="0.5"
            :value="driveDownloadMbps"
            aria-label="Google Drive download speed limit in megabits per second"
            @change="onDriveDownloadMbps"
          />
          <span class="drive-poll-unit">Mb/s</span>
        </span>
      </label>
      <p class="hint">
        The restore keeps several Drive downloads open and stays near this rate. A full library is
        about 700 MB, so {{ driveDownloadMbps }} Mb/s takes about {{ driveRestoreMinutes }} minutes.
        Changing it applies to a restore already running.
      </p>
      <div class="drive-cache-choices">
        <p class="hint">
          Choose what this device copies into your Google Drive. Local sheets and tracks stay on
          this device either way. Turn a box on, then sync.
        </p>
        <label class="drive-cache-check">
          <input
            type="checkbox"
            :checked="driveCacheSyncState.sheetsEnabled"
            @change="onDriveSheetsToggle"
          />
          <span>Sync sheet music to Drive</span>
        </label>
        <label class="drive-cache-check">
          <input
            type="checkbox"
            :checked="driveCacheSyncState.audioEnabled"
            @change="onDriveAudioToggle"
          />
          <span>Sync learning tracks to Drive</span>
        </label>
        <p v-if="drivePresence" class="hint" role="status">
          Sheets on Drive:
          {{
            drivePresence.sheets.present
              ? `${drivePresence.sheets.tags.toLocaleString()} tags`
              : 'not uploaded'
          }}
          · Tracks on Drive:
          {{
            drivePresence.audio.present
              ? `${drivePresence.audio.tags.toLocaleString()} tags`
              : 'not uploaded'
          }}
        </p>
        <p v-else-if="googleAuthState.connected && drivePresenceBusy" class="hint" role="status">
          Checking what is already on Google Drive…
        </p>
        <div class="actions">
          <button
            type="button"
            class="btn btn-primary"
            :disabled="!canForceDriveSync"
            :aria-busy="driveForceBusy || isDriveCacheTransferActive()"
            @click="onForceDriveSync"
          >
            {{
              driveForceBusy || isDriveCacheTransferActive()
                ? 'Syncing to Google Drive…'
                : 'Sync to Google Drive now'
            }}
          </button>
        </div>
        <p v-if="!googleAuthState.connected" class="hint">Sign in to sync this device’s cache.</p>
        <p
          v-else-if="!driveCacheSyncState.sheetsEnabled && !driveCacheSyncState.audioEnabled"
          class="hint"
        >
          Turn on sheets, tracks, or both before syncing.
        </p>
        <p v-if="driveForceError" class="warn" role="alert">{{ driveForceError }}</p>
      </div>
    </section>

    <p class="lede">
      Save the songbook and optional lo-fi learning tracks on this device for offline singing.
      This choice is per device — signing in elsewhere does not start a download here. When you’re
      signed in with Google, this device prefers your Drive cache and uploads new files for other
      devices that opt in. Favorite individual tags while browsing to cache compact 64 kbps Mix
      audio for those songs.
    </p>

    <dl v-if="offlineLib.sheetsCachedCount || offlineLib.audioCachedCount" class="storage-summary">
      <div>
        <dt>Sheets on device</dt>
        <dd>
          {{ offlineLib.formatBytes(offlineLib.sheetsCachedBytes) }}
          <span v-if="sheetsOnDeviceTags" class="storage-meta">({{ sheetsOnDeviceTags }})</span>
        </dd>
      </div>
      <div>
        <dt>Tracks on device</dt>
        <dd>
          {{ offlineLib.formatBytes(offlineLib.audioCachedBytes) }}
          <span v-if="audioOnDeviceTags" class="storage-meta">({{ audioOnDeviceTags }})</span>
        </dd>
      </div>
    </dl>

    <p v-if="offlineMode.manualOffline" class="hint connection-on" role="status">
      Offline mode is on — downloads and streaming are paused until you go online.
    </p>
    <p v-else-if="offline" class="warn" role="status">No network connection — downloads need a connection.</p>
    <p v-if="metered" class="warn bandwidth-warn" role="status">
      Cellular or data-saver connection detected. Large library downloads can use many gigabytes —
      connect to Wi‑Fi before caching the full audio library.
    </p>
    <p v-if="offlineLib.cacheMessage" class="ok" role="status">{{ offlineLib.cacheMessage }}</p>
    <p class="hint" role="status">{{ songCacheDevicePrefs }}</p>
    <p
      v-if="songCacheTransferStatus"
      class="ok sync-banner"
      role="status"
      :aria-busy="isDriveCacheTransferActive() || offlineLib.packSyncBusy || offlineLib.sheetsStatus === 'running' || offlineLib.audioStatus === 'running'"
    >
      {{ songCacheTransferStatus }}
    </p>

    <p v-if="packSyncBanner && !offline" class="ok sync-banner" role="status">
      {{ packSyncBanner }}
      <button
        type="button"
        class="btn btn-primary sync-banner-btn"
        :disabled="!canSyncMissing"
        :aria-busy="offlineLib.packSyncBusy"
        @click="offlineLib.syncMissingPacks()"
      >
        {{ packSyncBannerBtnLabel }}
      </button>
    </p>
    <p v-if="offlineLib.error" class="warn" role="alert">{{ offlineLib.error }}</p>

    <section class="card primary-card" aria-labelledby="sheets-h">
      <h2 id="sheets-h">Songbook sheets</h2>
      <p class="hint">
        Cache sheet images (WebP pages) for every tag — about
        {{ offlineLib.formatBytes(offlineLib.sheetsTotalBytes) }} to download.
        <template v-if="offlineLib.sheetsCachedCount && sheetsOnDeviceTags">
          <strong>{{ offlineLib.formatBytes(offlineLib.sheetsCachedBytes) }}</strong> stored
          ({{ sheetsOnDeviceTags }}).
        </template>
        Already-cached files are kept; sync only downloads what’s missing. PDF sheet view still needs
        the network; offline mode uses the cached page images.
      </p>
      <div
        v-if="offlineLib.sheetsProgress"
        class="bar"
        role="progressbar"
        :aria-valuenow="sheetsPct"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <div class="fill" :style="{ width: `${sheetsPct}%` }" />
      </div>
      <p v-if="offlineLib.sheetsProgress" class="hint progress-lbl">{{ offlineLib.sheetsProgress.label }}</p>
      <div class="actions">
        <button
          type="button"
          class="btn btn-primary"
          :disabled="!canStartSheetsAction"
          @click="offlineLib.startPack('sheets')"
        >
          {{ sheetsActionLabel }}
        </button>
        <button
          type="button"
          class="btn btn-ghost"
          :disabled="offlineLib.sheetsStatus !== 'running'"
          @click="offlineLib.pausePack('sheets')"
        >
          Pause
        </button>
        <button
          type="button"
          class="btn btn-ghost"
          :disabled="offline || !offlineLib.sheetsCachedCount"
          @click="offlineLib.clearPack('sheets')"
        >
          Clear sheets
        </button>
      </div>
    </section>

    <section class="card primary-card" aria-labelledby="audio-h">
      <h2 id="audio-h">Learning tracks library</h2>
      <p class="hint">
        Downloads the published lo-fi Opus pack for the whole catalog: typically ~16&nbsp;kbps mono
        solos per voice (mix rebuilt on device when singing offline). Mix-only tags and some
        non-recombinable arrangements use small stereo files instead. Sync keeps what you have and
        only fetches missing files.
      </p>

      <p v-if="audioPackComplete" class="hint bandwidth-est">
        Library complete:
        <strong>{{ offlineLib.formatBytes(offlineLib.audioCachedBytes) }}</strong> on device
        <template v-if="audioOnDeviceTags">({{ audioOnDeviceTags }})</template>. Use Wi‑Fi when
        syncing new tags.
      </p>
      <p v-else class="hint bandwidth-est">
        Catalog pack about <strong>~{{ audioDownloadLabel }}</strong> of lo-fi Opus over the network.
        <template v-if="offlineLib.audioCachedCount">
          <strong>{{ offlineLib.formatBytes(offlineLib.audioCachedBytes) }}</strong> on device
          <template v-if="audioOnDeviceTags">({{ audioOnDeviceTags }})</template>.
        </template>
        Use Wi‑Fi when possible.
      </p>

      <div
        v-if="offlineLib.audioProgress"
        class="bar"
        role="progressbar"
        :aria-valuenow="audioPct"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <div class="fill" :style="{ width: `${audioPct}%` }" />
      </div>
      <p v-if="offlineLib.audioProgress" class="hint progress-lbl">{{ offlineLib.audioProgress.label }}</p>

      <div class="actions">
        <button
          type="button"
          class="btn btn-primary"
          :disabled="!canStartAudioDownload"
          @click="offlineLib.startPack('audio')"
        >
          {{ audioActionLabel }}
        </button>
        <button
          type="button"
          class="btn btn-ghost"
          :disabled="offlineLib.audioStatus !== 'running'"
          @click="offlineLib.pausePack('audio')"
        >
          Pause
        </button>
        <button
          type="button"
          class="btn btn-ghost"
          :disabled="!offlineLib.audioCachedCount"
          @click="offlineLib.clearPack('audio')"
        >
          Clear audio
        </button>
      </div>
    </section>

    <section class="card primary-card" aria-labelledby="favorites-h">
      <h2 id="favorites-h">Favorites</h2>
      <p class="hint">
        {{ favorites.count }} favorited · favoriting from Browse caches
        <strong>64&nbsp;kbps Opus</strong> playback audio for those tags (separate from the lo-fi
        whole-library pack above).
      </p>
      <div class="actions">
        <button
          type="button"
          class="btn btn-primary"
          :disabled="offline || favorites.busy || !favorites.count"
          @click="favorites.ensureAudioForAllStarred()"
        >
          Cache audio for all favorites
        </button>
      </div>
      <p v-if="favorites.progress" class="hint progress-lbl">{{ favorites.progress.label }}</p>
    </section>

    <details class="advanced">
      <summary>Advanced offline settings</summary>

      <section class="card" aria-labelledby="storage-h">
        <h2 id="storage-h">Storage</h2>
        <p v-if="canRequestPersistentStorage" class="hint">
          Browsers can delete SingTags’ offline sheets and tracks when the device is low on space.
          “Protect offline data” asks this browser to keep the cache. Most browsers answer with no
          dialog. The result shows here.
        </p>
        <p v-else-if="offlineLib.estimate?.persisted" class="hint">
          This browser said it will keep SingTags’ offline data when the device is low on space.
        </p>
        <dl class="stats">
          <div>
            <dt>Sheets</dt>
            <dd>{{ offlineLib.formatBytes(offlineLib.sheetsCachedBytes) }}</dd>
          </div>
          <div>
            <dt>Tracks</dt>
            <dd>{{ offlineLib.formatBytes(offlineLib.audioCachedBytes) }}</dd>
          </div>
          <div>
            <dt>Total site</dt>
            <dd>{{ offlineLib.formatBytes(offlineLib.estimate?.usage ?? 0) }}</dd>
          </div>
          <div>
            <dt>Quota</dt>
            <dd>{{ offlineLib.formatBytes(offlineLib.estimate?.quota ?? 0) }}</dd>
          </div>
          <div>
            <dt>Catalog</dt>
            <dd>{{ offlineLib.catalogCachedAt ? 'Cached' : 'Not yet' }}</dd>
          </div>
          <div>
            <dt>Protected from cleanup</dt>
            <dd>
              {{
                !isPersistentStorageAvailable()
                  ? 'Not supported'
                  : offlineLib.estimate?.persisted
                    ? 'Yes'
                    : 'No'
              }}
            </dd>
          </div>
        </dl>
        <div class="actions">
          <button
            v-if="canRequestPersistentStorage"
            type="button"
            class="btn btn-ghost"
            :disabled="persistBusy"
            title="Ask the browser to keep offline sheets and tracks when storage is low"
            @click="onProtectOfflineData"
          >
            {{ persistBusy ? 'Asking the browser…' : 'Protect offline data' }}
          </button>
          <button
            v-if="confirmCullUpgrades"
            type="button"
            class="btn btn-danger"
            :disabled="offlineLib.cacheBusy"
            @click="onCullUpgradesClick"
          >
            Confirm cull upgrades
          </button>
          <button
            v-else
            type="button"
            class="btn btn-ghost"
            :disabled="offlineLib.cacheBusy"
            :title="
              'Remove high-res sheet rasters and upgraded learning tracks; keep WebP sheets and ultra audio pack'
            "
            @click="onCullUpgradesClick"
          >
            Cull quality upgrades
          </button>
          <button
            v-if="confirmCullUpgrades"
            type="button"
            class="btn btn-ghost"
            :disabled="offlineLib.cacheBusy"
            @click="cancelCullUpgrades"
          >
            Cancel
          </button>
        </div>
        <p
          v-if="persistNotice"
          class="hint persist-notice"
          :class="persistNoticeOk ? 'ok' : 'warn'"
          role="status"
        >
          {{ persistNotice }}
        </p>
        <p v-if="confirmCullUpgrades" class="hint warn-inline" role="alert">
          Frees space from 300&nbsp;dpi sheet rasters and warmed playback/original tracks. Keeps the
          WebP sheets pack and ultra/lo-fi learning-track pack so you do not need a full cache dump.
        </p>

        <div class="pdf-raster-cache">
          <h3 class="subhead">High-res PDF sheet cache</h3>
          <p class="hint">
            My Library (and catalog) PDFs are rendered to WebP for sharp fullscreen viewing. Cached
            rasters reuse that work next time. Oldest entries are removed first when over the limit.
          </p>
          <label class="field">
            Max PDF cache (MB)
            <input
              class="num"
              type="number"
              inputmode="numeric"
              :min="MIN_PDF_RASTER_CACHE_MAX_MB"
              :max="MAX_PDF_RASTER_CACHE_MAX_MB"
              step="32"
              :value="prefs.pdfRasterCacheMaxMb"
              aria-describedby="pdf-raster-cache-hint"
              @change="onPdfRasterMaxMbInput"
            />
          </label>
          <p id="pdf-raster-cache-hint" class="hint">
            In use:
            {{ pdfRasterBytes == null ? '…' : formatBytes(pdfRasterBytes) }}
            · 0 disables saving to disk (session memory only)
          </p>
          <div class="actions">
            <button
              type="button"
              class="btn btn-ghost"
              :disabled="pdfRasterClearBusy || !pdfRasterBytes"
              @click="onClearPdfRasterCache"
            >
              {{ pdfRasterClearBusy ? 'Clearing…' : 'Clear PDF cache' }}
            </button>
          </div>
        </div>
      </section>

      <section class="card" aria-labelledby="cache-tools-h">
        <h2 id="cache-tools-h">Backup &amp; restore</h2>
        <p class="hint">
          Export cached sheets, audio, favorited media, and pitch pipe settings as one zip — or restore
          a zip onto this device (merges with whatever is already cached). For settings, favorites, and
          collections too, use <strong>App state backup</strong> below.
        </p>
        <div
          v-if="offlineLib.cacheProgress"
          class="bar"
          role="progressbar"
          :aria-valuenow="cachePct"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div class="fill" :style="{ width: `${cachePct}%` }" />
        </div>
        <p v-if="offlineLib.cacheProgress" class="hint">{{ offlineLib.cacheProgress.label }}</p>
        <div class="actions">
          <button
            type="button"
            class="btn btn-primary"
            :disabled="offlineLib.cacheBusy || !hasOfflineCache"
            @click="onExportCache"
          >
            {{ offlineLib.cacheBusy ? 'Working…' : 'Export offline cache' }}
          </button>
          <button
            type="button"
            class="btn"
            :disabled="offlineLib.cacheBusy"
            @click="cacheFileInput?.click()"
          >
            Restore from zip…
          </button>
          <input
            ref="cacheFileInput"
            class="sr"
            type="file"
            accept=".zip,application/zip"
            aria-label="Restore offline cache zip"
            @change="onImportCacheFile"
          />
          <button
            v-if="confirmClear"
            type="button"
            class="btn btn-danger"
            :disabled="offlineLib.cacheBusy"
            @click="onClearCacheClick"
          >
            Confirm clear all
          </button>
          <button
            v-else
            type="button"
            class="btn btn-ghost"
            :disabled="offlineLib.cacheBusy || !hasOfflineCache"
            @click="onClearCacheClick"
          >
            Clear all offline cache
          </button>
          <button
            v-if="confirmClear"
            type="button"
            class="btn btn-ghost"
            :disabled="offlineLib.cacheBusy"
            @click="cancelClear"
          >
            Cancel
          </button>
        </div>
        <p v-if="confirmClear" class="hint warn-inline" role="alert">
          Removes downloaded sheets, audio pack, favorited tags, custom collections, and cached
          catalog metadata on this device. Export queue, recent tags, settings, and My Library
          songs are kept.
        </p>
      </section>

      <section class="card" aria-labelledby="app-backup-h">
        <h2 id="app-backup-h">App state backup</h2>
        <p class="hint">
          Save SingTags settings, favorites, collections, favorites custom order, recent tags, and
          export queue. Optionally include the offline media cache (sheets/audio packs and
          favorited media) — that zip is much larger. My Library songs are stored separately and
          are not included in this backup.
        </p>
        <label class="check">
          <input v-model="includeCacheInAppBackup" type="checkbox" />
          Include offline media cache
        </label>
        <p v-if="appBackupMessage" class="hint" role="status">{{ appBackupMessage }}</p>
        <div class="actions">
          <button
            type="button"
            class="btn btn-primary"
            :disabled="appBackupBusy || offlineLib.cacheBusy"
            @click="onExportAppState"
          >
            {{ appBackupBusy ? 'Working…' : includeCacheInAppBackup ? 'Backup app + cache' : 'Backup app state' }}
          </button>
          <button
            type="button"
            class="btn"
            :disabled="appBackupBusy || offlineLib.cacheBusy"
            @click="appBackupFileInput?.click()"
          >
            Restore app backup…
          </button>
          <input
            ref="appBackupFileInput"
            class="sr"
            type="file"
            accept=".json,.zip,application/json,application/zip"
            aria-label="Restore app state backup"
            @change="onImportAppStateFile"
          />
        </div>
      </section>

    </details>
    </div>
  </section>
</template>

<style scoped>
.settings {
  padding: 1rem 1rem 5rem;
  max-width: 40rem;
  margin: 0 auto;
}
.settings-title {
  margin: 0 0 0.35rem;
  font-size: 1.45rem;
  font-family: var(--font-display);
}
.help-link {
  margin: 0 0 0.85rem;
}
.help-link a {
  color: var(--accent);
  font-weight: 650;
}
.settings-tabs {
  margin-bottom: 1rem;
}
.scale-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}
.scale-nudge {
  min-width: 2.5rem;
  font-size: 1.2rem;
  font-weight: 700;
}
.scale-pct {
  min-width: 3.25rem;
  text-align: center;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
}
.nav-order-list {
  list-style: none;
  margin: 0.65rem 0 0;
  padding: 0;
  display: grid;
  gap: 0.35rem;
}
.nav-order-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.35rem 0.45rem;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface);
  position: relative;
}
.nav-order-row.pinned {
  border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
  background: color-mix(in srgb, var(--accent) 6%, var(--surface));
}
.nav-order-row.prefers-more:not(.hidden) {
  border-style: dashed;
}
.nav-order-row.hidden {
  opacity: 0.72;
}
.nav-place-btn,
.nav-hide-btn {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  min-width: 4.5rem;
  padding: 0 0.45rem;
  margin: 0;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface);
  font: inherit;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  line-height: 1.1;
  color: var(--text);
  cursor: pointer;
}
.nav-place-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.nav-place-btn:not(.more) {
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
  border-color: var(--accent);
  color: var(--accent);
}
.nav-hide-btn.on {
  background: color-mix(in srgb, var(--danger, #b00020) 12%, var(--surface));
  border-color: color-mix(in srgb, var(--danger, #b00020) 45%, var(--border));
}
.nav-order-main {
  display: grid;
  gap: 0.05rem;
  min-width: 0;
  flex: 1;
}
.nav-order-title {
  font-weight: 650;
  font-size: 0.95rem;
}
.nav-order-desc {
  font-size: 0.78rem;
  color: var(--muted);
  line-height: 1.35;
}
.nav-order-slot {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
.sel-btn {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  width: 44px;
  padding: 0;
  margin: 0;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface);
  font: inherit;
  font-size: 1.15rem;
  font-weight: 700;
  line-height: 1;
  color: var(--accent);
  cursor: pointer;
}
.sel-btn.on {
  background: color-mix(in srgb, var(--accent) 18%, var(--surface));
  border-color: var(--accent);
}
.nav-override {
  margin-top: 0.75rem;
}
.nav-pin-count {
  margin-top: 0.55rem;
}
.nav-fit-note {
  font-size: 0.82rem;
  color: var(--muted);
  font-weight: 600;
}
.nav-order-actions {
  margin-top: 0.65rem;
}
.sortable-row.dragging {
  opacity: 0.72;
}
.sortable-row.dragging .drag-handle {
  color: var(--accent);
  cursor: grabbing;
}
.sortable-row.drop-before::before,
.sortable-row.drop-after::after {
  content: '';
  position: absolute;
  left: 0.45rem;
  right: 0.45rem;
  height: 2px;
  border-radius: 999px;
  background: var(--accent);
  pointer-events: none;
}
.sortable-row.drop-before::before {
  top: -2px;
}
.sortable-row.drop-after::after {
  bottom: -2px;
}
.drag-handle {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 36px;
  min-height: 36px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--muted);
  font-size: 1.1rem;
  line-height: 1;
  cursor: grab;
  touch-action: none;
}
.drag-handle:hover {
  color: var(--text);
  background: color-mix(in srgb, var(--text) 6%, transparent);
}
.drag-handle:active {
  cursor: grabbing;
}
.theme-list {
  display: grid;
  gap: 0.5rem;
}
.layout-choice-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.65rem;
  margin: 0.15rem 0 0.65rem;
}
.layout-choice {
  display: grid;
  gap: 0.55rem;
  margin: 0;
  padding: 0.7rem 0.75rem 0.8rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  cursor: pointer;
  min-width: 0;
}
.layout-choice.on {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
}
.layout-choice:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.layout-choice .theme-radio {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.layout-preview {
  display: block;
}
.layout-preview-frame {
  display: grid;
  gap: 0.28rem;
  height: 4.4rem;
  padding: 0.35rem;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--border) 80%, var(--text));
  background: color-mix(in srgb, var(--surface) 88%, var(--bg));
  box-sizing: border-box;
}
.layout-preview-top {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  height: 0.72rem;
  padding: 0 0.2rem;
  border-radius: 4px;
  background: color-mix(in srgb, var(--text) 8%, var(--surface));
}
.layout-preview-brand {
  width: 1.15rem;
  height: 0.32rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 70%, var(--text));
  flex: 0 0 auto;
}
.layout-preview-pins {
  display: flex;
  gap: 0.18rem;
  margin-left: auto;
}
.layout-preview-pins > span {
  width: 0.55rem;
  height: 0.28rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--text) 28%, transparent);
}
.layout-preview-body {
  display: block;
  min-height: 0;
  border-radius: 4px;
  background: color-mix(in srgb, var(--text) 5%, var(--bg));
}
.layout-preview-topbar {
  grid-template-rows: auto 1fr;
}
.layout-preview-sidebar {
  grid-template-rows: 1fr;
}
.layout-preview-row {
  display: grid;
  grid-template-columns: 0.9rem 1fr;
  gap: 0.28rem;
  min-height: 0;
}
.layout-preview-rail {
  display: grid;
  gap: 0.22rem;
  align-content: start;
  padding: 0.2rem 0.12rem;
  border-radius: 4px;
  background: color-mix(in srgb, var(--text) 8%, var(--surface));
}
.layout-preview-rail > span {
  display: block;
  height: 0.28rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--text) 28%, transparent);
}
.layout-preview-sidebar .layout-preview-body {
  min-height: 100%;
}
@media (max-width: 520px) {
  .layout-choice-grid {
    grid-template-columns: 1fr;
  }
}
.theme-option {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  margin: 0;
  padding: 0.7rem 0.75rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  cursor: pointer;
}
.theme-option.on {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
}
.theme-radio {
  margin-top: 0.2rem;
  accent-color: var(--accent);
}
.theme-copy {
  display: grid;
  gap: 0.15rem;
  min-width: 0;
}
.theme-label {
  font-weight: 700;
}
.theme-hint {
  font-size: 0.88rem;
  color: var(--muted);
  line-height: 1.35;
}
.sheet-pref-toggle {
  align-items: flex-start;
}
.sheet-pref-toggle .theme-radio {
  width: 1.1rem;
  height: 1.1rem;
}
.sheet-invert-row {
  margin-top: 0.5rem;
}
.connection-card {
  margin-bottom: 1rem;
  padding: 1rem;
  border: 1px solid color-mix(in srgb, var(--accent) 28%, var(--border));
  border-radius: 10px;
  background: color-mix(in srgb, var(--accent) 8%, var(--surface));
}
.connection-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem 1rem;
}
.connection-copy {
  flex: 1 1 14rem;
  min-width: 0;
}
.connection-copy h2 {
  margin: 0 0 0.35rem;
  font-size: 1.1rem;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.45rem 0.65rem;
}
.connection-state {
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--muted, #5a635f);
}
.connection-copy .hint {
  margin: 0;
}
.connection-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  align-items: center;
  flex-shrink: 0;
  align-self: center;
}
.connection-btn {
  flex-shrink: 0;
}
.drive-poll-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem 1rem;
  margin: 0.65rem 0 0;
}
.drive-poll-label {
  font-size: 0.92rem;
  font-weight: 650;
  color: var(--text);
}
.drive-poll-select {
  min-width: 11rem;
  padding: 0.45rem 0.55rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
}
.drive-speed {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}
.drive-speed-input {
  width: 5.5rem;
  min-width: 0;
}
.drive-poll-unit {
  font-size: 0.92rem;
  font-weight: 650;
}
.drive-cache-choices {
  display: grid;
  gap: 0.45rem;
  margin-top: 0.85rem;
}
.drive-cache-check {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.92rem;
  font-weight: 650;
}
.drive-cache-check input {
  width: 1.05rem;
  height: 1.05rem;
  accent-color: var(--accent);
}
.connection-on {
  margin: 0 0 1rem;
  color: var(--accent-hover);
  font-weight: 600;
}
.lede {
  margin: 0 0 1rem;
  color: var(--muted, #5a635f);
  line-height: 1.45;
}
.storage-summary {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.65rem 1rem;
  margin: 0 0 1rem;
  padding: 0.75rem 0.85rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
}
.storage-summary dt {
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--muted, #5a635f);
}
.storage-summary dd {
  margin: 0.15rem 0 0;
  font-weight: 700;
  font-size: 1.05rem;
}
.storage-meta {
  display: block;
  margin-top: 0.1rem;
  font-size: 0.82rem;
  font-weight: 500;
  color: var(--muted, #5a635f);
}
.primary-card {
  border-color: color-mix(in srgb, var(--accent) 22%, var(--border));
}
.card {
  margin-bottom: 1.25rem;
  padding: 1rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
}
.card h2 {
  margin: 0 0 0.5rem;
  font-size: 1.1rem;
}
.hint {
  margin: 0 0 0.75rem;
  font-size: 0.9rem;
  color: var(--muted, #5a635f);
  line-height: 1.4;
}
.progress-lbl {
  font-variant-numeric: tabular-nums;
}
.bandwidth-warn {
  color: var(--danger, #b42318);
}
.bandwidth-est strong {
  color: var(--text);
}
.warn-inline {
  color: var(--accent);
}
.warn {
  color: var(--danger, #b42318);
  margin: 0 0 0.75rem;
}
.ok {
  margin: 0 0 0.75rem;
  color: var(--accent-hover);
}
.sync-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem 0.85rem;
  padding: 0.75rem 0.85rem;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--accent) 28%, var(--border));
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
  line-height: 1.4;
}
.sync-banner-btn {
  flex: 0 0 auto;
  margin-left: auto;
}
.advanced {
  margin-top: 0.5rem;
}
.advanced > summary {
  cursor: pointer;
  font-weight: 700;
  font-size: 0.95rem;
  margin-bottom: 0.75rem;
  color: var(--muted);
}
.check {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  font-weight: 600;
  font-size: 0.95rem;
  margin: 0 0 0.35rem;
}
.check input {
  width: 1.15rem;
  height: 1.15rem;
  margin-top: 0.15rem;
  accent-color: var(--accent);
}
.stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem 1rem;
  margin: 0 0 0.75rem;
}
.stats dt {
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--muted, #5a635f);
}
.stats dd {
  margin: 0.1rem 0 0;
  font-weight: 600;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.bar {
  height: 8px;
  border-radius: 999px;
  background: var(--border);
  overflow: hidden;
  margin-bottom: 0.5rem;
}
.fill {
  height: 100%;
  background: var(--accent);
  transition: width 0.2s ease;
}
.btn-danger {
  background: color-mix(in srgb, var(--danger, #b42318) 12%, var(--surface));
  border: 1px solid color-mix(in srgb, var(--danger, #b42318) 45%, var(--border));
  color: var(--danger, #b42318);
  font-weight: 600;
}
.sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
.pdf-raster-cache {
  margin-top: 1rem;
  padding-top: 0.85rem;
  border-top: 1px solid var(--border);
  display: grid;
  gap: 0.45rem;
}
.pdf-raster-cache .subhead {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 700;
}
.pdf-raster-cache .field {
  display: grid;
  gap: 0.3rem;
  font-size: 0.9rem;
  font-weight: 650;
  max-width: 16rem;
}
.pdf-raster-cache .num {
  min-height: 44px;
  padding: 0.4rem 0.6rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 16px;
  font-weight: 400;
}
</style>
