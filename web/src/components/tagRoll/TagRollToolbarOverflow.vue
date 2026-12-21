<script setup lang="ts">
/** Toolbar overflow: measures, checkpoints, import/export, beta More menu. */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { visualPxToLayoutPx } from '../../lib/uiScale'
import { defaultCheckpointName } from '../../lib/tagRoll/checkpoints'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { usePreferencesStore } from '../../stores/preferences'
import { useTagRollStore } from '../../stores/tagRoll'
import TagRollCheckpointsDialog from './TagRollCheckpointsDialog.vue'
import { useRouter } from 'vue-router'
import { useSnackbarStore } from '../../stores/snackbar'

const props = defineProps<{ tweaksOpen?: boolean }>()
const emit = defineEmits<{
  exportMidi: [mode: 'one' | 'two' | 'all']
  exportMusicXml: []
  exportAudio: [kind: 'mix' | 'parts' | 'partLeft']
  exportJson: []
  importJson: []
  importMusicXml: []
  saveLibrary: []
  openTweaks: []
  exportSheetPng: []
  exportSheetWebp: []
  exportSheetPdf: []
  exportSheetPdfVector: []
}>()

const store = useTagRollStore()
const prefs = usePreferencesStore()
const router = useRouter()
const snackbar = useSnackbarStore()

const exportOpen = ref(false)
const inputOpen = ref(false)
const insertBarOpen = ref(false)
const settingsOpen = ref(false)
const moreBtnRef = ref<HTMLButtonElement | null>(null)
const moreMenuRef = ref<HTMLElement | null>(null)
const moreMenuStyle = ref<Record<string, string>>({})
const checkpointsDialogOpen = ref(false)
const checkpointsDialogCreateNamed = ref(false)
const checkpointsMenuOpen = ref(false)
const checkpointDialogError = ref('')
const checkpointsBtnRef = ref<HTMLButtonElement | null>(null)

const project = computed(() => store.current)
const mode = computed(() => project.value?.view.mode ?? 'compose')
const isView = computed(() => mode.value === 'view')
const isSheet = computed(
  () => isView.value && project.value?.view.scoreSurface === 'sheet',
)
const tweaksOpen = computed(() => !!props.tweaksOpen)
const betaFeatures = computed(() => !!prefs.tagRollBetaFeaturesEnabled)

function closeMenus(
  except?: 'export' | 'input' | 'insert' | 'settings' | 'checkpoints',
): void {
  if (except !== 'export') exportOpen.value = false
  if (except !== 'input') inputOpen.value = false
  if (except !== 'insert') insertBarOpen.value = false
  if (except !== 'settings') settingsOpen.value = false
  if (except !== 'checkpoints') checkpointsMenuOpen.value = false
}

function placeMoreMenu(): void {
  const btn = moreBtnRef.value
  if (!btn) return
  const rect = btn.getBoundingClientRect()
  const margin = 8
  const width = Math.min(220, window.innerWidth - margin * 2)
  const topEdge = visualPxToLayoutPx(rect.top)
  const bottomEdge = visualPxToLayoutPx(rect.bottom)
  let left = visualPxToLayoutPx(rect.left)
  if (left + width > window.innerWidth - margin) {
    left = Math.max(margin, window.innerWidth - margin - width)
  }
  if (left < margin) left = margin
  const spaceAbove = topEdge - margin
  const spaceBelow = window.innerHeight - bottomEdge - margin
  const openAbove = spaceBelow < 160 && spaceAbove > spaceBelow
  const maxHeight = Math.max(96, (openAbove ? spaceAbove : spaceBelow) - 8)
  moreMenuStyle.value = openAbove
    ? {
        left: `${left}px`,
        bottom: `${window.innerHeight - topEdge + 4}px`,
        width: `${width}px`,
        maxHeight: `${maxHeight}px`,
      }
    : {
        left: `${left}px`,
        top: `${bottomEdge + 4}px`,
        width: `${width}px`,
        maxHeight: `${maxHeight}px`,
      }
}

async function toggleMoreMenu(): Promise<void> {
  if (settingsOpen.value) {
    settingsOpen.value = false
    return
  }
  closeMenus('settings')
  settingsOpen.value = true
  await nextTick()
  placeMoreMenu()
}

async function openCheckpointsDialog(opts?: { createNamed?: boolean }): Promise<void> {
  checkpointsMenuOpen.value = false
  checkpointDialogError.value = ''
  checkpointsDialogCreateNamed.value = !!opts?.createNamed
  checkpointsDialogOpen.value = true
  try {
    await store.refreshCheckpoints()
  } catch {
    checkpointDialogError.value = store.error || 'Could not load checkpoints'
  }
}

async function openNamedCheckpointDialog(): Promise<void> {
  await openCheckpointsDialog({ createNamed: true })
}

async function onQuickCheckpoint(): Promise<void> {
  checkpointsMenuOpen.value = false
  checkpointDialogError.value = ''
  const name = defaultCheckpointName()
  try {
    await store.saveCheckpoint(name, { description: '' })
    snackbar.show(`Saved checkpoint “${name}”`, { tone: 'ok', ms: 2200 })
  } catch (e) {
    snackbar.show(e instanceof Error ? e.message : 'Checkpoint failed', {
      tone: 'error',
      ms: 2800,
    })
  }
}

function closeCheckpointsDialog(): void {
  checkpointsDialogOpen.value = false
  checkpointsDialogCreateNamed.value = false
}

watch(checkpointsDialogOpen, async (open, wasOpen) => {
  if (wasOpen && !open) {
    await nextTick()
    checkpointsBtnRef.value?.focus()
  }
})

async function onSaveCheckpoint(payload: {
  name: string
  description: string
}): Promise<void> {
  checkpointDialogError.value = ''
  try {
    await store.saveCheckpoint(payload.name, { description: payload.description })
    snackbar.show(`Saved checkpoint “${payload.name.trim()}”`, { tone: 'ok', ms: 2200 })
  } catch (e) {
    checkpointDialogError.value = e instanceof Error ? e.message : 'Save failed'
  }
}

async function onUpdateCheckpoint(payload: {
  id: string
  name: string
  description: string
}): Promise<void> {
  checkpointDialogError.value = ''
  try {
    await store.updateCheckpointDetails(payload.id, {
      name: payload.name,
      description: payload.description,
    })
    snackbar.show(`Updated “${payload.name.trim()}”`, { tone: 'ok', ms: 2000 })
  } catch (e) {
    checkpointDialogError.value = e instanceof Error ? e.message : 'Update failed'
  }
}

async function onRestoreCheckpoint(id: string): Promise<void> {
  checkpointDialogError.value = ''
  try {
    const label = store.checkpoints.find((c) => c.id === id)?.name ?? 'checkpoint'
    await store.restoreCheckpoint(id)
    snackbar.show(`Restored “${label}”`, { tone: 'ok', ms: 2200 })
    checkpointsDialogOpen.value = false
  } catch (e) {
    checkpointDialogError.value = e instanceof Error ? e.message : 'Restore failed'
  }
}

async function onRemoveCheckpoint(id: string): Promise<void> {
  checkpointDialogError.value = ''
  try {
    const label = store.checkpoints.find((c) => c.id === id)?.name ?? 'checkpoint'
    await store.removeCheckpoint(id)
    snackbar.show(`Deleted “${label}”`, { tone: 'ok', ms: 2000 })
  } catch (e) {
    checkpointDialogError.value = e instanceof Error ? e.message : 'Delete failed'
  }
}

async function onCreateProjectFromCheckpoint(id: string): Promise<void> {
  checkpointDialogError.value = ''
  try {
    const saved = await store.createProjectFromCheckpoint(id)
    checkpointsDialogOpen.value = false
    snackbar.show(`Created “${saved.title}” from checkpoint`, { tone: 'ok', ms: 2500 })
    await router.push({ name: 'tag-studio-edit', params: { id: saved.id } })
  } catch (e) {
    checkpointDialogError.value = e instanceof Error ? e.message : 'Could not create project'
  }
}

function onExport(mode: 'one' | 'two' | 'all'): void {
  exportOpen.value = false
  emit('exportMidi', mode)
}
function onMidiBakeSwing(e: Event): void {
  store.setMidiBakeSwing((e.target as HTMLInputElement).checked)
}
function onExportMusicXml(): void {
  exportOpen.value = false
  emit('exportMusicXml')
}
function onExportAudio(kind: 'mix' | 'parts' | 'partLeft'): void {
  exportOpen.value = false
  emit('exportAudio', kind)
}
function onExportJson(): void {
  exportOpen.value = false
  emit('exportJson')
}
function onImportJson(): void {
  inputOpen.value = false
  emit('importJson')
}
function onImportMusicXml(): void {
  inputOpen.value = false
  emit('importMusicXml')
}
function onSaveLibrary(): void {
  exportOpen.value = false
  emit('saveLibrary')
}
function onInsertBar(where: 'before' | 'after'): void {
  store.insertMeasure(where)
}
function onDeleteBar(where: 'before' | 'after'): void {
  store.deleteMeasure(where)
}

function onDocPointer(e: PointerEvent): void {
  const el = e.target as HTMLElement | null
  if (exportOpen.value && !el?.closest?.('.export-wrap')) exportOpen.value = false
  if (inputOpen.value && !el?.closest?.('.input-wrap')) inputOpen.value = false
  if (insertBarOpen.value && !el?.closest?.('.insert-bar-wrap')) insertBarOpen.value = false
  if (checkpointsMenuOpen.value && !el?.closest?.('.checkpoint-wrap')) {
    checkpointsMenuOpen.value = false
  }
  if (settingsOpen.value) {
    const t = e.target
    if (
      t instanceof Node &&
      !moreBtnRef.value?.contains(t) &&
      !moreMenuRef.value?.contains(t)
    ) {
      settingsOpen.value = false
    }
  }
}
function onOpenTweaks(): void {
  settingsOpen.value = false
  emit('openTweaks')
}
function onMoreViewport(): void {
  if (settingsOpen.value) placeMoreMenu()
}
function onMoreKey(ev: KeyboardEvent): void {
  if (settingsOpen.value && ev.key === 'Escape') settingsOpen.value = false
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocPointer, true)
  document.addEventListener('keydown', onMoreKey)
  window.addEventListener('resize', onMoreViewport)
  window.addEventListener('scroll', onMoreViewport, true)
})
onUnmounted(() => {
  document.removeEventListener('pointerdown', onDocPointer, true)
  document.removeEventListener('keydown', onMoreKey)
  window.removeEventListener('resize', onMoreViewport)
  window.removeEventListener('scroll', onMoreViewport, true)
})
</script>

<template>
  <div class="toolbar-overflow">
      <div v-if="!isView" class="bar-edit" role="group" aria-label="Measures">
        <div class="insert-bar-wrap">
          <button
            type="button"
            class="btn sm"
            :title="tagRollTip('Insert or delete a measure at the cursor')"
            :aria-expanded="insertBarOpen"
            @click="insertBarOpen = !insertBarOpen; closeMenus(insertBarOpen ? 'insert' : undefined)"
          >
            Measures ▾
          </button>
          <div v-if="insertBarOpen" class="menu insert-bar-menu" role="menu" @pointerdown.stop>
            <button
              type="button"
              role="menuitem"
              :title="tagRollTip('Insert empty measure before the cursor bar')"
              @click="onInsertBar('before')"
            >
              Insert before
            </button>
            <button
              type="button"
              role="menuitem"
              :title="tagRollTip('Insert empty measure after the cursor bar')"
              @click="onInsertBar('after')"
            >
              Insert after
            </button>
            <button
              type="button"
              role="menuitem"
              :title="tagRollTip('Delete the measure before the cursor')"
              :disabled="!store.canDeleteMeasure('before')"
              @click="onDeleteBar('before')"
            >
              Delete before
            </button>
            <button
              type="button"
              role="menuitem"
              :title="tagRollTip('Delete the measure after the cursor')"
              :disabled="!store.canDeleteMeasure('after')"
              @click="onDeleteBar('after')"
            >
              Delete after
            </button>
          </div>
        </div>
      </div>

      <div class="checkpoint-wrap">
        <button
          ref="checkpointsBtnRef"
          type="button"
          class="btn sm"
          :class="{ on: checkpointsMenuOpen || checkpointsDialogOpen }"
          :title="tagRollTip('Quick-save, add a named checkpoint, or view checkpoints')"
          :aria-expanded="checkpointsMenuOpen || checkpointsDialogOpen"
          :disabled="!project"
          @click="
            checkpointsMenuOpen = !checkpointsMenuOpen;
            closeMenus(checkpointsMenuOpen ? 'checkpoints' : undefined)
          "
        >
          Checkpoints ▾
        </button>
        <div v-if="checkpointsMenuOpen" class="menu checkpoint-menu-pop" role="menu">
          <button
            type="button"
            role="menuitem"
            :disabled="store.checkpointsBusy || store.busy"
            :title="tagRollTip('Save a checkpoint named from the current date and time')"
            @click="onQuickCheckpoint"
          >
            Checkpoint now
          </button>
          <button
            type="button"
            role="menuitem"
            :title="tagRollTip('Save a checkpoint with a custom name and description')"
            @click="openNamedCheckpointDialog"
          >
            Add named checkpoint…
          </button>
          <button
            type="button"
            role="menuitem"
            :title="tagRollTip('View, restore, rename, or delete checkpoints')"
            @click="() => openCheckpointsDialog()"
          >
            View Checkpoints…
          </button>
        </div>
      </div>

      <div class="input-wrap">
        <button
          type="button"
          class="btn sm"
          :title="tagRollTip('Import MusicXML or SingTags JSON as a new Tag Studio project')"
          :aria-expanded="inputOpen"
          @click="inputOpen = !inputOpen; closeMenus(inputOpen ? 'input' : undefined)"
        >
          Import ▾
        </button>
        <div v-if="inputOpen" class="menu input-menu-pop" role="menu">
          <button
            type="button"
            role="menuitem"
            :title="tagRollTip('Import MusicXML (.musicxml / .mxl) as a new Tag Studio project')"
            @click="onImportMusicXml"
          >
            MusicXML
          </button>
          <button
            type="button"
            role="menuitem"
            :title="tagRollTip('Import a SingTags Tag Studio JSON file as a new project')"
            @click="onImportJson"
          >
            SingTags JSON
          </button>
        </div>
      </div>

      <div class="export-wrap">
        <button
          type="button"
          class="btn sm"
          :title="tagRollTip('Export MIDI, MusicXML, MP3, SingTags JSON, or save to My Library')"
          :aria-expanded="exportOpen"
          @click="exportOpen = !exportOpen; closeMenus(exportOpen ? 'export' : undefined)"
        >
          Export ▾
        </button>
        <div v-if="exportOpen" class="menu export-menu-pop" role="menu">
          <label
            v-if="project?.swing?.enabled"
            class="bake-row"
            :title="tagRollTip('Rewrite MIDI note times with swing (recommended)')"
            @click.stop
          >
            <input
              type="checkbox"
              :checked="project.midiBakeSwing !== false"
              aria-label="Bake swing into MIDI score"
              @change="onMidiBakeSwing"
            />
            Bake swing into MIDI
          </label>
          <button type="button" role="menuitem" @click="onExport('one')">MIDI · 1 track</button>
          <button type="button" role="menuitem" @click="onExport('two')">MIDI · 2 tracks</button>
          <button type="button" role="menuitem" @click="onExport('all')">MIDI · all parts</button>
          <button type="button" role="menuitem" @click="onExportMusicXml">MusicXML</button>
          <template v-if="isSheet">
            <button
              type="button"
              role="menuitem"
              :title="tagRollTip('Page layout: zip of page images when multi-page; continuous: one long PNG')"
              @click="exportOpen = false; emit('exportSheetPng')"
            >
              Sheet · PNG
            </button>
            <button
              type="button"
              role="menuitem"
              :title="tagRollTip('Page layout: zip of page images when multi-page; continuous: one long WebP')"
              @click="exportOpen = false; emit('exportSheetWebp')"
            >
              Sheet · WebP
            </button>
            <button
              type="button"
              role="menuitem"
              :title="tagRollTip('Raster PDF at 300 DPI (JPEG pages) — multi-page for Page layout, long page for Continuous')"
              @click="exportOpen = false; emit('exportSheetPdf')"
            >
              Sheet · PDF (raster)
            </button>
            <button
              type="button"
              role="menuitem"
              :title="tagRollTip('True vector PDF (outlined SMuFL paths via svg2pdf) — multi-page for Page layout, long page for Continuous')"
              @click="exportOpen = false; emit('exportSheetPdfVector')"
            >
              Sheet · PDF (vector)
            </button>
          </template>
          <button
            type="button"
            role="menuitem"
            :title="tagRollTip('Download this project as SingTags Tag Studio JSON')"
            @click="onExportJson"
          >
            SingTags JSON
          </button>
          <button type="button" role="menuitem" @click="onExportAudio('mix')">MP3 · mix</button>
          <button type="button" role="menuitem" @click="onExportAudio('parts')">MP3 · parts</button>
          <button type="button" role="menuitem" @click="onExportAudio('partLeft')">
            MP3 · part-left
          </button>
          <button type="button" role="menuitem" @click="onSaveLibrary">Save to My Library</button>
        </div>
      </div>

      <div v-if="!isView" class="settings-wrap">
        <button
          v-if="betaFeatures"
          ref="moreBtnRef"
          type="button"
          class="btn sm more-btn"
          :class="{ on: tweaksOpen || settingsOpen }"
          :title="tagRollTip('More Tag Studio options')"
          aria-label="More"
          :aria-expanded="settingsOpen"
          aria-haspopup="menu"
          @click.stop="toggleMoreMenu"
        >
          <font-awesome-icon :icon="['fas', 'flask']" class="tr-ico" aria-hidden="true" />
        </button>
        <Teleport to="body">
          <div
            v-if="settingsOpen && betaFeatures"
            ref="moreMenuRef"
            class="menu settings-menu-pop more-menu-fixed"
            role="menu"
            :style="moreMenuStyle"
            @pointerdown.stop
          >
            <button
              type="button"
              role="menuitem"
              :aria-pressed="tweaksOpen"
              :title="tagRollTip('Detected scoring Tweaks — JSON weights for Mild / Bold')"
              @click="onOpenTweaks"
            >
              Detected Tweaks…
            </button>
          </div>
        </Teleport>
      </div>
    <TagRollCheckpointsDialog
    :open="checkpointsDialogOpen"
    :checkpoints="store.checkpoints"
    :busy="store.checkpointsBusy || store.busy"
    :error="checkpointDialogError"
    :project-title="project?.title ?? ''"
    :start-named-create="checkpointsDialogCreateNamed"
    @close="closeCheckpointsDialog"
    @save="onSaveCheckpoint"
    @update="onUpdateCheckpoint"
    @restore="onRestoreCheckpoint"
    @remove="onRemoveCheckpoint"
    @create-project="onCreateProjectFromCheckpoint"
  />
  </div>
</template>

<style scoped>
.toolbar-overflow { display: contents; }
.bar-edit {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem;
  flex: 0 0 auto;
}
.more-btn {
  min-width: 2.1rem;
  padding: 0.18rem 0.45rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.export-wrap,
.input-wrap,
.settings-wrap,
.checkpoint-wrap {
  position: relative;
  flex: 0 0 auto;
}
.insert-bar-wrap {
  position: relative;
  flex: 0 0 auto;
}
.menu {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 30;
  min-width: 13rem;
  display: grid;
  padding: 0.25rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  box-shadow: 0 8px 24px color-mix(in srgb, #000 12%, transparent);
}
.insert-bar-menu {
  left: 0;
  right: auto;
  min-width: 10rem;
}
.export-menu-pop,
.input-menu-pop,
.checkpoint-menu-pop {
  min-width: 12rem;
}
/* Teleported More… menu — escape toolbar overflow; stay in the viewport. */
.more-menu-fixed {
  position: fixed;
  top: auto;
  right: auto;
  z-index: 100;
  min-width: 0;
  box-sizing: border-box;
  overflow: auto;
}
.menu button {
  text-align: left;
  min-height: 36px;
  padding: 0.35rem 0.55rem;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 0.9rem;
  cursor: pointer;
}
.menu button:hover {
  background: color-mix(in srgb, var(--accent) 12%, transparent);
}
.menu button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.menu button:disabled:hover {
  background: transparent;
}
.bake-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.4rem 0.55rem 0.35rem;
  font-size: 0.82rem;
  color: var(--text);
  border-bottom: 1px solid var(--border);
  margin-bottom: 0.15rem;
  cursor: default;
  user-select: none;
}
.bake-row input {
  accent-color: var(--accent);
}
.btn {
  min-height: 34px;
  padding: 0.25rem 0.55rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 0.88rem;
  cursor: pointer;
  flex: 0 0 auto;
  white-space: nowrap;
}
.btn.sm {
  min-height: 32px;
  padding: 0.18rem 0.45rem;
  font-size: 0.84rem;
}
.btn.on {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
  color: var(--accent);
}
.btn.ghost {
  background: transparent;
}
.btn.danger {
  border-color: color-mix(in srgb, #b91c1c 50%, var(--border));
  color: #b91c1c;
}
.btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.tr-ico {
  width: 0.95rem;
  height: 0.95rem;
}
</style>
