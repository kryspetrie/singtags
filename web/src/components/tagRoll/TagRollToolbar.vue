<script setup lang="ts">
/**
 * Tag Studio chrome: modes + edit strip. Tools wrap onto a second line when needed.
 * Transport / mixer / sound live on the persistent media bar.
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { visualPxToLayoutPx } from '../../lib/uiScale'
import {
  DURATION_GLYPH_SVG,
  DURATION_GLYPH_VIEWBOX,
  type DurationGlyphId,
} from '../../lib/tagRoll/durationGlyphs'
import {
  nearestDurationId,
  TAG_ROLL_DURATION_PRESETS,
} from '../../lib/tagRoll/snap'
import {
  TAG_ROLL_PPQ,
  TAG_ROLL_TIME_SIGNATURE_PRESETS,
  type TagRollEditorMode,
} from '../../lib/tagRoll/types'
import {
  MAJOR_KEY_CHOICES,
  MINOR_KEY_CHOICES,
  keyChoiceById,
  keyChoiceId,
} from '../../lib/tagRoll/keySignature'
import { defaultCheckpointName } from '../../lib/tagRoll/checkpoints'
import { tagRollTip, tipByShortcutId } from '../../lib/tagRoll/shortcuts'
import { TUPLET_PRESETS } from '../../lib/tagRoll/tupletContainers'
import {
  formatTupletRatio,
  tupletCreatePresetKey,
} from '../../lib/tagRoll/tupletCreatePrefs'
import { usePreferencesStore } from '../../stores/preferences'
import { useTagRollStore } from '../../stores/tagRoll'
import TagRollApplyScopeDialog from '../TagRollApplyScopeDialog.vue'
import TagRollBpmInput from './TagRollBpmInput.vue'
import TagRollCheckpointsDialog from './TagRollCheckpointsDialog.vue'
import { useRouter } from 'vue-router'
import { useSnackbarStore } from '../../stores/snackbar'

const props = defineProps<{
  harmonizeOpen?: boolean
  keyChangeOpen?: boolean
  tweaksOpen?: boolean
  rolesOpen?: boolean
  marksOpen?: boolean
  partsOpen?: boolean
  coachOpen?: boolean
  sheetFormatOpen?: boolean
  arrangingEnabled?: boolean
  voicingRangesOpen?: boolean
}>()

const emit = defineEmits<{
  exportMidi: [mode: 'one' | 'two' | 'all']
  exportMusicXml: []
  exportAudio: [kind: 'mix' | 'parts' | 'partLeft']
  exportJson: []
  importJson: []
  importMusicXml: []
  saveLibrary: []
  openHarmonize: []
  openKeyChange: []
  openTweaks: []
  openRoles: []
  openMarks: []
  openParts: []
  openCoach: []
  toggleVoicingRanges: []
  openSheetFormat: []
  openSheetPrint: []
  exportSheetPng: []
  exportSheetWebp: []
  exportSheetPdf: []
  exportSheetPdfVector: []
}>()

const store = useTagRollStore()
const prefs = usePreferencesStore()
const router = useRouter()
const snackbar = useSnackbarStore()

/** Mobile: collapse tool strip to modes + More toggle. */
const TOOLS_COLLAPSE_MQ = '(max-width: 900px)'
const toolsExpanded = ref(false)
const toolsCollapseMq =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(TOOLS_COLLAPSE_MQ)
    : null
const narrowTools = ref(toolsCollapseMq?.matches ?? true)
function onToolsMqChange(): void {
  narrowTools.value = toolsCollapseMq?.matches ?? true
  if (!narrowTools.value) toolsExpanded.value = false
}
onMounted(() => {
  toolsCollapseMq?.addEventListener('change', onToolsMqChange)
})
onUnmounted(() => {
  toolsCollapseMq?.removeEventListener('change', onToolsMqChange)
})

type PendingScope =
  | {
      kind: 'key'
      tonality: number
      preferFlats: boolean
      mode: 'major' | 'minor'
    }
  | { kind: 'tempo'; bpm: number }

const pendingScope = ref<PendingScope | null>(null)
const exportOpen = ref(false)
const inputOpen = ref(false)
const insertBarOpen = ref(false)
const settingsOpen = ref(false)
const moreBtnRef = ref<HTMLButtonElement | null>(null)
const moreMenuRef = ref<HTMLElement | null>(null)
const moreMenuStyle = ref<Record<string, string>>({})
const checkpointsDialogOpen = ref(false)
/** When true, dialog opens focused on the named-create form. */
const checkpointsDialogCreateNamed = ref(false)
const checkpointsMenuOpen = ref(false)
const checkpointDialogError = ref('')
const checkpointsBtnRef = ref<HTMLButtonElement | null>(null)
function closeMenus(
  except?: 'export' | 'input' | 'insert' | 'settings' | 'checkpoints',
): void {
  if (except !== 'export') exportOpen.value = false
  if (except !== 'input') inputOpen.value = false
  if (except !== 'insert') insertBarOpen.value = false
  if (except !== 'settings') settingsOpen.value = false
  if (except !== 'checkpoints') checkpointsMenuOpen.value = false
}

/** Keep More… on-screen (same idea as lane Options — fixed + clamped). */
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

const project = computed(() => store.current)
const mode = computed(() => project.value?.view.mode ?? 'compose')
const isView = computed(() => mode.value === 'view')
const isSheet = computed(
  () => isView.value && project.value?.view.scoreSurface === 'sheet',
)
const pageZoomPct = computed(() => {
  const z = Number(project.value?.view.sheetPageViewZoom)
  return Math.round((Number.isFinite(z) ? z : 1) * 100)
})
const harmonizeOpen = computed(() => !!props.harmonizeOpen)
const keyChangeOpen = computed(() => !!props.keyChangeOpen)
const tweaksOpen = computed(() => !!props.tweaksOpen)
const rolesOpen = computed(() => !!props.rolesOpen)
const marksOpen = computed(() => !!props.marksOpen)
const partsOpen = computed(() => !!props.partsOpen)
const coachOpen = computed(() => !!props.coachOpen)
const sheetFormatOpen = computed(() => !!props.sheetFormatOpen)
const arrangingEnabled = computed(() => !!props.arrangingEnabled)
const betaFeatures = computed(() => !!prefs.tagRollBetaFeaturesEnabled)
const selectedNote = computed(() => store.selectedNote)

const MODES: { id: TagRollEditorMode; label: string }[] = [
  { id: 'view', label: 'View' },
  { id: 'compose', label: 'Compose' },
]

const SNAP_PRESETS = [
  { id: 'quarter', label: 'Quarter', ticks: TAG_ROLL_PPQ },
  { id: 'eighth', label: 'Eighth', ticks: TAG_ROLL_PPQ / 2 },
  { id: 'sixteenth', label: 'Sixteenth', ticks: TAG_ROLL_PPQ / 4 },
  { id: 'thirty-second', label: '32nd', ticks: TAG_ROLL_PPQ / 8 },
  { id: 'eighth-triplet', label: 'Eighth triplet', ticks: Math.round(TAG_ROLL_PPQ / 3) },
] as const

const activeDurationId = computed(() => {
  if (selectedNote.value) return nearestDurationId(selectedNote.value.durationTicks)
  return nearestDurationId(store.addDurationTicks)
})

function glyphSvg(id: string): string {
  return DURATION_GLYPH_SVG[id as DurationGlyphId] ?? ''
}

function setDuration(id: string): void {
  const preset = TAG_ROLL_DURATION_PRESETS.find((p) => p.id === id)
  if (!preset) return
  store.addDurationTicks = preset.ticks
  if (store.selectedNoteIds.length) {
    store.pushHistoryCheckpoint()
    for (const noteId of store.selectedNoteIds) {
      store.updateNoteLive(noteId, { durationTicks: preset.ticks })
    }
  }
}

function onMode(m: TagRollEditorMode): void {
  store.setMode(m)
  if (m !== 'lyrics' && !prefs.tagRollLyricsLaneCollapsed) {
    prefs.setTagRollLaneCollapsed('lyrics', true)
  }
}

function onDelete(): void {
  const exprId = store.selectedExpressionId
  if (exprId) {
    const marker = project.value?.tempoMarkers.find((m) => m.id === exprId)
    if (marker?.tick === 0) return
    if (marker) {
      store.deleteTempoMarker(exprId)
      return
    }
    const key = project.value?.keyMarkers?.find((m) => m.id === exprId)
    if (key?.tick === 0) return
    if (key) {
      store.deleteKeyMarker(exprId)
      return
    }
    store.deleteExpression(exprId)
    return
  }
  if (store.selectedNoteIds.length) store.deleteSelectedNotes()
}

/** Show Actual:Normal inputs while editing a non-preset create ratio. */
const tupletCustomOpen = ref(false)

function onTupletPreset(key: keyof typeof TUPLET_PRESETS): void {
  tupletCustomOpen.value = false
  store.setTupletCreateRatio(TUPLET_PRESETS[key])
}

function openTupletCustom(): void {
  tupletCustomOpen.value = true
}

function onTupletActual(raw: string): void {
  const n = Number(raw)
  if (!Number.isFinite(n)) return
  tupletCustomOpen.value = true
  store.setTupletCreateRatio({ actualNotes: n })
}

function onTupletNormal(raw: string): void {
  const n = Number(raw)
  if (!Number.isFinite(n)) return
  tupletCustomOpen.value = true
  store.setTupletCreateRatio({ normalNotes: n })
}

function onBpm(v: number): void {
  if (!Number.isFinite(v)) return
  pendingScope.value = { kind: 'tempo', bpm: v }
}

function onSnap(e: Event): void {
  const v = Number((e.target as HTMLSelectElement).value)
  if (Number.isFinite(v)) store.setSnapTicks(v)
}

function onMeter(e: Event): void {
  const raw = (e.target as HTMLSelectElement).value
  const [n, d] = raw.split('/').map(Number)
  if (n && d) store.setTimeSignature({ numerator: n, denominator: d })
}

function onClefFamily(e: Event): void {
  const v = (e.target as HTMLSelectElement).value
  store.setClefFamily(v === 'ssaa' ? 'ssaa' : 'ttbb')
}

function onSheetKey(e: Event): void {
  const choice = keyChoiceById((e.target as HTMLSelectElement).value)
  if (!choice) return
  pendingScope.value = {
    kind: 'key',
    tonality: choice.tonality,
    preferFlats: choice.preferFlats,
    mode: choice.mode,
  }
}

function cancelPendingScope(): void {
  pendingScope.value = null
}

function applyPendingScope(where: 'beginning' | 'cursor'): void {
  const pending = pendingScope.value
  pendingScope.value = null
  if (!pending) return
  const p = project.value
  if (!p) return
  if (pending.kind === 'tempo') {
    if (where === 'beginning') store.setBpm(pending.bpm)
    else store.setTempoAtTick(p.view.playheadTick, pending.bpm)
    return
  }
  if (where === 'beginning') {
    store.setTonality(pending.tonality, pending.preferFlats, pending.mode)
  } else {
    store.setKeyAtTick(p.view.playheadTick, {
      tonality: pending.tonality,
      preferFlats: pending.preferFlats,
      tonalityMode: pending.mode,
    })
  }
}

function onScoreSurface(surface: 'roll' | 'sheet'): void {
  store.setScoreSurface(surface)
}

function onSheetLayout(layout: 'continuous' | 'page'): void {
  store.setSheetLayout(layout)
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

const meterValue = computed(() => {
  const ts = project.value?.timeSignature
  return ts ? `${ts.numerator}/${ts.denominator}` : '4/4'
})

function durationTip(label: string, index: number): string {
  return tipByShortcutId(`dur-${index + 1}`, `${label} note`)
}

function modeTip(id: TagRollEditorMode, label: string): string {
  if (id === 'view') return tipByShortcutId('mode-view', label)
  return tipByShortcutId('mode-compose', label)
}

function onInsertBar(where: 'before' | 'after'): void {
  store.insertMeasure(where)
}

function onDeleteBar(where: 'before' | 'after'): void {
  store.deleteMeasure(where)
}

function onDocPointer(e: PointerEvent): void {
  const el = e.target as HTMLElement | null
  if (exportOpen.value && !el?.closest?.('.export-wrap')) {
    exportOpen.value = false
  }
  if (inputOpen.value && !el?.closest?.('.input-wrap')) {
    inputOpen.value = false
  }
  if (insertBarOpen.value && !el?.closest?.('.insert-bar-wrap')) {
    insertBarOpen.value = false
  }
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
  <div
    v-if="project"
    class="tr-tb"
    :class="{ 'tools-expanded': toolsExpanded }"
    role="toolbar"
    aria-label="Tag Studio tools"
  >
    <div class="row primary-row">
      <div class="modes modes-primary segment" role="group" aria-label="Editor mode">
        <button
          v-for="m in MODES"
          :key="m.id"
          type="button"
          class="seg-btn"
          :class="{ on: mode === m.id || (m.id === 'compose' && mode === 'lyrics') }"
          :aria-pressed="mode === m.id || (m.id === 'compose' && mode === 'lyrics')"
          :title="modeTip(m.id, m.label)"
          @click="onMode(m.id)"
        >
          {{ m.label }}
        </button>
      </div>

      <button
        type="button"
        class="btn sm tools-toggle"
        :aria-expanded="toolsExpanded"
        :title="toolsExpanded ? 'Hide tools' : 'Show tools'"
        @click="toolsExpanded = !toolsExpanded"
      >
        {{ toolsExpanded ? 'Less' : 'More' }}
      </button>

      <div class="sep" aria-hidden="true" />

      <div
        v-if="!isView"
        class="modes segment"
        role="group"
        aria-label="Pointer tool"
      >
        <button
          type="button"
          class="seg-btn ico"
          :class="{ on: store.pointerTool !== 'pan' && !store.tupletTool }"
          :aria-pressed="store.pointerTool !== 'pan' && !store.tupletTool"
          :title="tipByShortcutId('pointer-edit', 'Edit')"
          aria-label="Edit pointer"
          @click="store.setPointerTool('edit')"
        >
          <font-awesome-icon :icon="['fas', 'arrow-pointer']" class="tr-ico" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="seg-btn ico"
          :class="{ on: store.pointerTool === 'pan' }"
          :aria-pressed="store.pointerTool === 'pan'"
          :title="tipByShortcutId('pointer-pan', 'Hand')"
          aria-label="Hand tool — pan the grid"
          @click="store.setPointerTool('pan')"
        >
          <font-awesome-icon :icon="['fas', 'hand']" class="tr-ico" aria-hidden="true" />
        </button>
      </div>

      <div
        v-if="!isView"
        class="modes segment tuplet-tool-group"
        role="group"
        aria-label="Tuplet tool"
      >
        <button
          type="button"
          class="seg-btn"
          :class="{ on: store.tupletTool }"
          :aria-pressed="store.tupletTool"
          :title="tipByShortcutId('tuplet-tool', 'Tuplets — drag a written span')"
          aria-label="Tuplets — drag a written span on the roll"
          @click="store.setTupletTool(!store.tupletTool)"
        >
          Tuplets
        </button>
        <template v-if="store.tupletTool">
          <button
            v-for="key in (['triplet', 'sextuplet', 'quintuplet'] as const)"
            :key="key"
            type="button"
            class="seg-btn"
            :class="{
              on: !tupletCustomOpen && tupletCreatePresetKey(store.tupletCreateRatio) === key,
            }"
            :aria-pressed="
              !tupletCustomOpen && tupletCreatePresetKey(store.tupletCreateRatio) === key
            "
            :title="`Create ${formatTupletRatio(TUPLET_PRESETS[key])} spans`"
            :aria-label="`Create ratio ${formatTupletRatio(TUPLET_PRESETS[key])}`"
            @click="onTupletPreset(key)"
          >
            {{ formatTupletRatio(TUPLET_PRESETS[key]) }}
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{
              on:
                tupletCustomOpen || tupletCreatePresetKey(store.tupletCreateRatio) === 'custom',
            }"
            :aria-pressed="
              tupletCustomOpen || tupletCreatePresetKey(store.tupletCreateRatio) === 'custom'
            "
            title="Custom create ratio"
            aria-label="Custom create ratio"
            @click="openTupletCustom"
          >
            Custom
          </button>
          <template
            v-if="tupletCustomOpen || tupletCreatePresetKey(store.tupletCreateRatio) === 'custom'"
          >
            <label class="tuplet-ratio-field">
              <span class="tuplet-ratio-lab">Actual</span>
              <input
                class="tuplet-ratio-input"
                type="number"
                min="2"
                max="16"
                step="1"
                :value="store.tupletCreateRatio.actualNotes"
                aria-label="Actual notes in create ratio"
                @change="onTupletActual(($event.target as HTMLInputElement).value)"
              />
            </label>
            <span class="tuplet-ratio-colon" aria-hidden="true">:</span>
            <label class="tuplet-ratio-field">
              <span class="tuplet-ratio-lab">Normal</span>
              <input
                class="tuplet-ratio-input"
                type="number"
                min="1"
                max="16"
                step="1"
                :value="store.tupletCreateRatio.normalNotes"
                aria-label="Normal notes in create ratio"
                @change="onTupletNormal(($event.target as HTMLInputElement).value)"
              />
            </label>
          </template>
          <span class="tuplet-tool-hint" aria-live="polite">Drag a span</span>
        </template>
      </div>

      <div
        v-if="!isView"
        class="modes segment"
        role="group"
        aria-label="Undo redo"
      >
        <button
          type="button"
          class="seg-btn"
          :title="tipByShortcutId('undo')"
          :disabled="!store.canUndo"
          @click="store.undo()"
        >
          Undo
        </button>
        <button
          type="button"
          class="seg-btn"
          :title="tipByShortcutId('redo')"
          :disabled="!store.canRedo"
          @click="store.redo()"
        >
          Redo
        </button>
      </div>

      <div
        v-if="mode === 'view'"
        class="modes segment"
        role="group"
        aria-label="View surface"
      >
        <button
          type="button"
          class="seg-btn"
          :class="{ on: project.view.scoreSurface !== 'sheet' }"
          :aria-pressed="project.view.scoreSurface !== 'sheet'"
          :title="tagRollTip('Read-only piano roll')"
          @click="onScoreSurface('roll')"
        >
          Roll
        </button>
        <button
          type="button"
          class="seg-btn"
          :class="{ on: project.view.scoreSurface === 'sheet' }"
          :aria-pressed="project.view.scoreSurface === 'sheet'"
          :title="tagRollTip('Engraved sheet music')"
          @click="onScoreSurface('sheet')"
        >
          Sheet
        </button>
      </div>

      <div
        v-if="isView && project.view.scoreSurface === 'sheet'"
        class="modes segment"
        role="group"
        aria-label="Sheet layout"
      >
        <button
          type="button"
          class="seg-btn"
          :class="{ on: (project.view.sheetLayout ?? 'continuous') === 'continuous' }"
          :aria-pressed="(project.view.sheetLayout ?? 'continuous') === 'continuous'"
          :title="tagRollTip('Continuous — one horizontal system strip')"
          @click="onSheetLayout('continuous')"
        >
          Continuous
        </button>
        <button
          type="button"
          class="seg-btn"
          :class="{ on: project.view.sheetLayout === 'page' }"
          :aria-pressed="project.view.sheetLayout === 'page'"
          :title="tagRollTip('Page — wrap systems onto Letter (or custom) pages')"
          @click="onSheetLayout('page')"
        >
          Page
        </button>
      </div>

      <button
        v-if="isView && project.view.scoreSurface === 'sheet'"
        type="button"
        class="btn sm"
        :class="{ on: sheetFormatOpen }"
        :title="
          sheetFormatOpen
            ? tagRollTip('Close format / finish layout editing', 'Esc')
            : tagRollTip('Format sheet — move marks, measure lane, spacing')
        "
        :aria-pressed="sheetFormatOpen"
        :aria-expanded="sheetFormatOpen"
        @click="emit('openSheetFormat')"
      >
        Format
      </button>

      <button
        v-if="isView && project.view.scoreSurface === 'sheet' && project.view.sheetLayout === 'page'"
        type="button"
        class="btn sm"
        :title="tagRollTip('Print preview — Letter pages')"
        @click="emit('openSheetPrint')"
      >
        Print
      </button>

      <div
        v-if="isView && project.view.scoreSurface === 'sheet'"
        class="page-zoom"
        role="group"
        aria-label="Sheet zoom"
      >
        <button
          type="button"
          class="btn sm page-zoom-btn"
          :title="tagRollTip('Zoom out (display magnification)')"
          aria-label="Zoom out"
          @click.stop="store.nudgeSheetPageViewZoom(-0.1)"
        >
          −
        </button>
        <button
          type="button"
          class="page-zoom-pct"
          :title="tagRollTip('Reset zoom to 100%')"
          @click.stop="store.setSheetPageViewZoom(1)"
        >
          {{ pageZoomPct }}%
        </button>
        <button
          type="button"
          class="btn sm page-zoom-btn"
          :title="tagRollTip('Zoom in (display magnification)')"
          aria-label="Zoom in"
          @click.stop="store.nudgeSheetPageViewZoom(0.1)"
        >
          +
        </button>
      </div>

      <label
        v-if="!isView"
        class="field"
        :title="tagRollTip('TTBB (tenor 8va) or SSAA (bass 8va) clefs')"
      >
        <span class="lbl">Clefs</span>
        <select
          class="sel"
          :value="project.clefFamily"
          aria-label="Barbershop clef family"
          @change="onClefFamily"
        >
          <option value="ttbb">TTBB (tenor 8va)</option>
          <option value="ssaa">SSAA (bass 8va)</option>
        </select>
      </label>

      <label
        v-if="!isView"
        class="field"
        :title="tagRollTip('Concert key — engraved key signature')"
      >
        <span class="lbl">Key</span>
        <select
          class="sel"
          :value="keyChoiceId(project.tonality, project.preferFlats, project.tonalityMode ?? 'major')"
          aria-label="Key signature"
          @change="onSheetKey"
        >
          <optgroup label="Major">
            <option v-for="k in MAJOR_KEY_CHOICES" :key="k.id" :value="k.id">
              {{ k.label }}
            </option>
          </optgroup>
          <optgroup label="Minor">
            <option v-for="k in MINOR_KEY_CHOICES" :key="k.id" :value="k.id">
              {{ k.label }}
            </option>
          </optgroup>
        </select>
      </label>

      <template v-if="!isView">
        <div class="sep" aria-hidden="true" />

        <div class="dur-group" role="group" aria-label="Note length">
          <span class="lbl">Len</span>
          <button
            v-for="(p, i) in TAG_ROLL_DURATION_PRESETS"
            :key="p.id"
            type="button"
            class="btn sm dur-btn"
            :class="{ on: activeDurationId === p.id }"
            :title="durationTip(p.label, i)"
            :aria-label="`${p.label} note`"
            @click="setDuration(p.id)"
          >
            <span
              class="dur-glyph"
              aria-hidden="true"
              v-html="`<svg viewBox='${DURATION_GLYPH_VIEWBOX}'>${glyphSvg(p.id)}</svg>`"
            />
          </button>
        </div>

        <label class="field" :title="tagRollTip('Grid snap for placing and moving notes')">
          <span class="lbl">Grid</span>
          <select
            class="sel"
            :value="project.snapTicks"
            aria-label="Grid snap"
            @change="onSnap"
          >
            <option v-for="s in SNAP_PRESETS" :key="s.id" :value="s.ticks">
              {{ s.label }}
            </option>
          </select>
        </label>

        <button
          v-if="store.selectedNoteIds.length || store.selectedExpressionId"
          type="button"
          class="btn danger sm"
          :title="tipByShortcutId('delete', store.selectedNoteIds.length > 1 ? 'Delete selected notes' : 'Delete')"
          @click="onDelete"
        >
          Delete{{ store.selectedNoteIds.length > 1 ? ` (${store.selectedNoteIds.length})` : '' }}
        </button>

        <div class="sep" aria-hidden="true" />

        <label class="field" :title="tagRollTip('Time signature')">
          <span class="lbl">Meter</span>
          <select class="sel" :value="meterValue" aria-label="Time signature" @change="onMeter">
            <option
              v-for="ts in TAG_ROLL_TIME_SIGNATURE_PRESETS"
              :key="`${ts.numerator}/${ts.denominator}`"
              :value="`${ts.numerator}/${ts.denominator}`"
            >
              {{ ts.numerator }}/{{ ts.denominator }}
            </option>
          </select>
        </label>

        <label class="field" :title="tagRollTip('Tempo — choose beginning or cursor when you set BPM')">
          <span class="lbl">BPM</span>
          <TagRollBpmInput :model-value="project.bpm" aria-label="Tempo BPM" @change="onBpm" />
        </label>

        <label class="inline-check" :title="tagRollTip('Lock piano tote scroll')">
          <input
            type="checkbox"
            :checked="project.view.lockPiano"
            @change="store.setLockPiano(($event.target as HTMLInputElement).checked)"
          />
          Lock piano
        </label>
      </template>

      <div class="sep" aria-hidden="true" />

      <button
        v-if="!isView"
        type="button"
        class="btn sm"
        :class="{ on: harmonizeOpen }"
        :aria-expanded="harmonizeOpen"
        :title="tipByShortcutId('harmonize', 'Chords')"
        @click="emit('openHarmonize')"
      >
        Chords
      </button>

      <button
        v-if="!isView && betaFeatures"
        type="button"
        class="btn sm"
        :class="{ on: keyChangeOpen }"
        :aria-expanded="keyChangeOpen"
        :title="tagRollTip('Key change — assign keys, pick transition measures, apply a path', 'Key change')"
        @click="emit('openKeyChange')"
      >
        Key change
      </button>

      <button
        v-if="!isView"
        type="button"
        class="btn sm"
        :class="{ on: rolesOpen }"
        :aria-expanded="rolesOpen"
        :title="tagRollTip('Melody — Lead until a handoff to another part', 'Melody')"
        @click="emit('openRoles')"
      >
        Melody
      </button>

      <button
        v-if="!isSheet"
        type="button"
        class="btn sm"
        :class="{ on: marksOpen }"
        :aria-expanded="marksOpen"
        :title="tagRollTip('Toggle melody stripe, note names, and scale tint', 'Marks')"
        @click="emit('openMarks')"
      >
        Marks
      </button>

      <button
        v-if="!isView && arrangingEnabled && betaFeatures"
        type="button"
        class="btn sm"
        :class="{ on: coachOpen }"
        :aria-expanded="coachOpen"
        :title="tagRollTip('Arranging coach dock — Infer, Harmonize, Fix')"
        @click="emit('openCoach')"
      >
        Coach
      </button>

      <button
        v-if="!isSheet"
        type="button"
        class="btn sm"
        :class="{ on: voicingRangesOpen }"
        :aria-pressed="!!voicingRangesOpen"
        :title="tagRollTip('Show ensemble Ranges strip beside the piano — presets via ⚙ on the strip')"
        @click="emit('toggleVoicingRanges')"
      >
        Ranges
      </button>

      <button
        v-if="!isView"
        type="button"
        class="btn sm"
        :class="{ on: partsOpen }"
        :aria-expanded="partsOpen"
        :title="tagRollTip('Edit parts')"
        @click="emit('openParts')"
      >
        Parts
      </button>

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
              :title="tagRollTip('Delete the measure at the cursor')"
              :disabled="!store.canDeleteMeasure('before')"
              @click="onDeleteBar('before')"
            >
              Delete before
            </button>
            <button
              type="button"
              role="menuitem"
              :title="tagRollTip('Delete the measure after the cursor bar')"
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
            v-if="settingsOpen"
            ref="moreMenuRef"
            class="menu settings-menu-pop more-menu-fixed"
            role="menu"
            :style="moreMenuStyle"
            @pointerdown.stop
          >
            <label
              class="beta-row"
              :title="tagRollTip('Enable Beta Features — Coach, Key change, learning tips, Detected Tweaks')"
            >
              <input
                type="checkbox"
                :checked="betaFeatures"
                @change="
                  prefs.setTagRollBetaFeaturesEnabled(
                    ($event.target as HTMLInputElement).checked,
                  )
                "
              />
              <span>Beta features</span>
            </label>
            <button
              v-if="betaFeatures"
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
    </div>
  </div>

  <TagRollApplyScopeDialog
    :open="!!pendingScope"
    :title="pendingScope?.kind === 'tempo' ? 'Apply tempo where?' : 'Apply key where?'"
    :message="
      pendingScope?.kind === 'tempo'
        ? `Set tempo to ${pendingScope.bpm} BPM at the beginning of the song, or at the playhead cursor.`
        : 'Set this key signature at the beginning of the song, or at the playhead (Key change / Mods).'
    "
    @close="cancelPendingScope"
    @beginning="applyPendingScope('beginning')"
    @cursor="applyPendingScope('cursor')"
  />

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
</template>

<style scoped>
.tr-tb {
  display: grid;
  gap: 0.35rem;
}
.row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 0.5rem;
  min-width: 0;
}
.primary-row {
  padding: 0.35rem 0.45rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: color-mix(in srgb, var(--surface) 88%, var(--bg, var(--surface)));
}
.tools-toggle {
  margin-left: auto;
  font-weight: 650;
}
.sep {
  width: 1px;
  align-self: stretch;
  min-height: 1.6rem;
  background: var(--border);
  margin: 0 0.05rem;
  flex: 0 0 auto;
}
.field {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  flex: 0 0 auto;
  white-space: nowrap;
}
.chk {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.84rem;
  color: var(--text);
  white-space: nowrap;
  flex: 0 0 auto;
  cursor: pointer;
  user-select: none;
}
.chk input {
  margin: 0;
}
.inline-check {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.84rem;
  color: var(--text);
  white-space: nowrap;
  flex: 0 0 auto;
  cursor: pointer;
}
.dur-group {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  flex: 0 0 auto;
}
.bar-edit {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem;
  flex: 0 0 auto;
}
.dur-btn {
  min-width: 1.7rem;
  min-height: 30px;
  padding: 0.1rem 0.22rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.dur-glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: currentColor;
  line-height: 0;
  opacity: 0.92;
}
.dur-glyph :deep(svg) {
  display: block;
  width: 0.82rem;
  height: 1.28rem;
}
.segment {
  display: inline-flex;
  padding: 0.15rem;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--bg, var(--surface)) 65%, var(--surface));
  gap: 0.1rem;
  flex: 0 0 auto;
}
.seg-btn {
  min-height: 32px;
  padding: 0.18rem 0.65rem;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 650;
  cursor: pointer;
}
.seg-btn:disabled {
  opacity: 0.4;
  cursor: default;
}
.seg-btn.on {
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 1px 3px color-mix(in srgb, #000 10%, transparent);
}
.seg-btn.ico {
  min-width: 2.1rem;
  padding: 0.18rem 0.45rem;
}
.tr-ico {
  width: 0.95rem;
  height: 0.95rem;
}
.more-btn {
  min-width: 2.1rem;
  padding: 0.18rem 0.45rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.page-zoom {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  flex: 0 0 auto;
  padding: 0.1rem 0.15rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: color-mix(in srgb, var(--bg, var(--surface)) 65%, var(--surface));
}
.page-zoom-btn {
  min-width: 1.85rem;
  padding: 0.12rem 0.35rem;
  font-weight: 700;
}
.page-zoom-pct {
  min-width: 3.1rem;
  min-height: 30px;
  padding: 0.1rem 0.35rem;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
.page-zoom-pct:hover {
  background: var(--surface);
}
.lbl {
  font-size: 0.68rem;
  font-weight: 650;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
.sel,
.num {
  min-height: 34px;
  padding: 0.2rem 0.4rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 0.9rem;
}
.num {
  width: 4.2rem;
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
.beta-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.4rem 0.55rem 0.35rem;
  font-size: 0.86rem;
  color: var(--text);
  border-bottom: 1px solid var(--border);
  margin-bottom: 0.15rem;
  cursor: pointer;
  user-select: none;
  line-height: 1.25;
}
.beta-row input {
  margin: 0;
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
.tuplet-tool-group {
  flex-wrap: wrap;
  align-items: center;
  gap: 0.15rem;
}
.tuplet-tool-hint {
  padding: 0 0.35rem 0 0.2rem;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--muted);
  white-space: nowrap;
}
.tuplet-ratio-field {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  margin: 0;
}
.tuplet-ratio-lab {
  font-size: 0.68rem;
  font-weight: 650;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.02em;
}
.tuplet-ratio-colon {
  font-weight: 700;
  color: var(--muted);
  padding: 0 0.05rem;
}
.tuplet-ratio-input {
  width: 2.6rem;
  min-height: 1.7rem;
  padding: 0.1rem 0.25rem;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-variant-numeric: tabular-nums;
  font-weight: 650;
  text-align: center;
}
</style>
