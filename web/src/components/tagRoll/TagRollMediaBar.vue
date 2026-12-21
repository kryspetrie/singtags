<script setup lang="ts">
/**
 * Persistent bottom transport / mixer / sound / parts / zoom bar for Tag Studio.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { isPartAudible, sheetPartVisibilityMixPatch } from '../../lib/tagRoll/mix'
import { displayHotkeyForPart } from '../../lib/tagRoll/partHotkeys'
import { tagRollTip, tipByShortcutId } from '../../lib/tagRoll/shortcuts'
import { harmonyStripHowTo } from '../../lib/tagRoll/harmonyHowTo'
import { usePreferencesStore } from '../../stores/preferences'
import { useTagRollStore } from '../../stores/tagRoll'
import InfoTips from '../InfoTips.vue'
import HarmonyHowToSections from './HarmonyHowToSections.vue'
import TagRollMediaUtilStack from './TagRollMediaUtilStack.vue'

const props = defineProps<{
  playing: boolean
  mixerOpen?: boolean
  previewOpen?: boolean
}>()

const emit = defineEmits<{
  beginning: []
  prevMeasure: []
  nextMeasure: []
  returnOrigin: []
  playPause: []
  stop: []
  hearStack: []
  mixer: []
  preview: []
  nudgeTime: [delta: number]
  nudgePitch: [delta: number]
}>()

const store = useTagRollStore()
const prefs = usePreferencesStore()
const betaFeatures = computed(() => !!prefs.tagRollBetaFeaturesEnabled)
const stripHowTo = computed(() => harmonyStripHowTo(betaFeatures.value))

/** Mobile: collapse to a single transport row; expand for mixer / lanes / zoom. */
const MEDIA_COLLAPSE_MQ = '(max-width: 900px)'
const mediaExpanded = ref(false)
const mediaCollapseMq =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(MEDIA_COLLAPSE_MQ)
    : null
const narrowMedia = ref(mediaCollapseMq?.matches ?? true)
function onMediaMqChange(): void {
  narrowMedia.value = mediaCollapseMq?.matches ?? true
  if (!narrowMedia.value) mediaExpanded.value = false
}
onMounted(() => {
  mediaCollapseMq?.addEventListener('change', onMediaMqChange)
})
onUnmounted(() => {
  mediaCollapseMq?.removeEventListener('change', onMediaMqChange)
})

const project = computed(() => store.current)
const isView = computed(() => project.value?.view.mode === 'view')
/** Sheet music surface (View → Sheet) — hide roll-only chrome. */
const isSheetSurface = computed(() => {
  const p = project.value
  return !!p && p.view.mode === 'view' && p.view.scoreSurface === 'sheet'
})
const showPitchZoom = computed(() => !isSheetSurface.value)
/** Piano-roll bottom lanes do nothing on the sheet surface. */
const showLaneToggles = computed(() => !isSheetSurface.value)
/** Focus-active-part ghosts are roll-only. */
const showFocusPart = computed(() => !isView.value && !isSheetSurface.value)

/** Max part chips visible before carousel arrows appear. */
const PART_PAGE_SIZE = 6
const PART_COL_SIZE = 2

/** TTBB-first order, then any custom / extra parts in project order. */
const orderedParts = computed(() => {
  const parts = project.value?.parts ?? []
  const used = new Set<string>()
  const out: typeof parts = []
  for (const name of ['tenor', 'lead', 'bari', 'bass'] as const) {
    const hit = parts.find((p) => p.name.toLowerCase() === name)
    if (hit) {
      out.push(hit)
      used.add(hit.id)
    }
  }
  for (const p of parts) {
    if (!used.has(p.id)) out.push(p)
  }
  return out
})

const showPartCarousel = computed(() => orderedParts.value.length > PART_PAGE_SIZE)
const maxPartPage = computed(() =>
  Math.max(0, orderedParts.value.length - PART_PAGE_SIZE),
)

/** Index into orderedParts for the left edge of the visible window (even-aligned). */
const partPage = ref(0)

function clampPartPage(raw: number): number {
  const max = maxPartPage.value
  let next = Math.max(0, Math.min(max, raw))
  // Keep columns paired (2 stacked chips).
  next -= next % PART_COL_SIZE
  if (next > max) next = Math.max(0, max - (max % PART_COL_SIZE))
  return next
}

function shiftPartPage(dir: -1 | 1): void {
  partPage.value = clampPartPage(partPage.value + dir * PART_COL_SIZE)
}

const visibleParts = computed(() => {
  const all = orderedParts.value
  if (all.length <= PART_PAGE_SIZE) return all
  const start = clampPartPage(partPage.value)
  return all.slice(start, start + PART_PAGE_SIZE)
})

/** Stacked pairs: [Tenor, Lead], [Bari, Bass], then custom pairs. */
const partColumns = computed(() => {
  const parts = visibleParts.value
  const cols: (typeof parts)[] = []
  for (let i = 0; i < parts.length; i += PART_COL_SIZE) {
    cols.push(parts.slice(i, i + PART_COL_SIZE))
  }
  return cols
})

const canPartPrev = computed(() => showPartCarousel.value && partPage.value > 0)
const canPartNext = computed(
  () => showPartCarousel.value && partPage.value < maxPartPage.value,
)

function partTitle(part: { id: string; name: string; hotkey?: string }): string {
  const hk = displayHotkeyForPart(part as never)
  if (isSheetSurface.value) {
    const on = partAudible(part.id)
    return tagRollTip(
      on ? `Hide ${part.name} on sheet (mute)` : `Show ${part.name} on sheet (unmute)`,
      hk,
    )
  }
  return tagRollTip(`Select ${part.name}`, hk)
}

function partAudible(partId: string): boolean {
  const mix = project.value?.mix
  if (!mix) return true
  return isPartAudible(partId, mix)
}

/** Sheet: toggle mute (and join solo bus if needed). Roll: select active part. */
function onPartChip(partId: string): void {
  if (!isSheetSurface.value) {
    store.setActivePart(partId)
    return
  }
  const mix = project.value?.mix ?? []
  store.patchPartMix(partId, sheetPartVisibilityMixPatch(partId, mix))
}

watch(
  () => orderedParts.value.map((p) => p.id).join(','),
  () => {
    partPage.value = clampPartPage(partPage.value)
  },
)

/** Keep the active part in the carousel window (e.g. after C / hotkey). */
watch(
  () => project.value?.view.activePartId,
  (id) => {
    if (!id || !showPartCarousel.value) return
    const idx = orderedParts.value.findIndex((p) => p.id === id)
    if (idx < 0) return
    const start = clampPartPage(partPage.value)
    if (idx >= start && idx < start + PART_PAGE_SIZE) return
    let page = idx - (idx % PART_COL_SIZE)
    if (page + PART_PAGE_SIZE > orderedParts.value.length) {
      page = clampPartPage(orderedParts.value.length - PART_PAGE_SIZE)
    }
    partPage.value = page
  },
)

</script>

<template>
  <div
    v-if="project"
    class="media-bar"
    :class="{ 'media-expanded': mediaExpanded }"
    role="region"
    aria-label="Transport and sound"
  >
    <div class="side left">
      <TagRollMediaUtilStack
        :mixer-open="mixerOpen"
        :preview-open="previewOpen"
        @mixer="emit('mixer')"
        @preview="emit('preview')"
      />

      <div class="zoom" role="group" aria-label="Zoom">
        <div class="zoom-axis" role="group" aria-label="Horizontal zoom">
          <button
            type="button"
            class="zoom-btn"
            aria-label="Zoom in time"
            :title="tagRollTip('Wider cells (time)')"
            @click="emit('nudgeTime', 4)"
          >
            +
          </button>
          <span class="zoom-lbl" title="Time zoom">W</span>
          <button
            type="button"
            class="zoom-btn"
            aria-label="Zoom out time"
            :title="tagRollTip('Narrower cells (time)')"
            @click="emit('nudgeTime', -2)"
          >
            −
          </button>
        </div>
        <div
          v-if="showPitchZoom"
          class="zoom-axis"
          role="group"
          aria-label="Vertical zoom"
        >
          <button
            type="button"
            class="zoom-btn"
            aria-label="Zoom in pitch"
            :title="tagRollTip('Taller cells (pitch)')"
            @click="emit('nudgePitch', 1)"
          >
            +
          </button>
          <span class="zoom-lbl" title="Pitch zoom">H</span>
          <button
            type="button"
            class="zoom-btn"
            aria-label="Zoom out pitch"
            :title="tagRollTip('Shorter cells (pitch)')"
            @click="emit('nudgePitch', -1)"
          >
            −
          </button>
        </div>
      </div>

      <div
        v-if="showLaneToggles"
        class="lane-toggles"
        role="group"
        aria-label="Bottom lanes"
      >
        <div class="lane-grid">
          <div class="lane-col">
            <button type="button" class="lane-tog" :class="{ on: !prefs.tagRollLyricsLaneCollapsed }"
              :aria-pressed="!prefs.tagRollLyricsLaneCollapsed"
              :title="tipByShortcutId('mode-lyrics', 'Show Lyrics lane')"
              @click="prefs.toggleTagRollLane('lyrics')">Lyrics</button>
            <button type="button" class="lane-tog" :class="{ on: !prefs.tagRollChordsLaneCollapsed }"
              :aria-pressed="!prefs.tagRollChordsLaneCollapsed"
              :title="tagRollTip('Show Sketch lane — optional harmony map')"
              @click="prefs.toggleTagRollLane('chords')">Sketch</button>
          </div>
          <div class="lane-col">
            <button type="button" class="lane-tog" :class="{ on: !prefs.tagRollDetectedLaneCollapsed }"
              :aria-pressed="!prefs.tagRollDetectedLaneCollapsed"
              :title="tagRollTip('Show Detected chords lane')"
              @click="prefs.toggleTagRollLane('detected')">Detected</button>
            <button type="button" class="lane-tog" :class="{ on: !prefs.tagRollExpressionLaneCollapsed }"
              :aria-pressed="!prefs.tagRollExpressionLaneCollapsed"
              :title="tagRollTip('Show Mods lane (tempo, fermata, ramps)')"
              @click="prefs.toggleTagRollLane('mods')">Mods</button>
          </div>
          <div class="lane-col">
            <button
              v-if="betaFeatures"
              type="button"
              class="lane-tog"
              :class="{ on: !prefs.tagRollCoachLaneCollapsed }"
              :aria-pressed="!prefs.tagRollCoachLaneCollapsed"
              :title="tagRollTip('Show Coach lane')"
              @click="prefs.toggleTagRollLane('coach')"
            >Coach</button>
            <InfoTips
              class="lane-howto"
              label="How to use bottom lanes"
              :title="betaFeatures ? 'Sketch, Detected, Mods, Coach, and Lyrics' : 'Sketch, Detected, Mods, and Lyrics'"
            >
              <HarmonyHowToSections :sections="stripHowTo" />
            </InfoTips>
          </div>
        </div>
      </div>
    </div>

    <div class="transport" role="group" aria-label="Transport">
      <button
        type="button"
        class="tr-btn media-toggle"
        :aria-expanded="mediaExpanded"
        :title="mediaExpanded ? 'Hide mixer and lanes' : 'Show mixer and lanes'"
        :aria-label="mediaExpanded ? 'Hide mixer and lanes' : 'Show mixer and lanes'"
        @click="mediaExpanded = !mediaExpanded"
      >
        {{ mediaExpanded ? '▾' : '▴' }}
      </button>
      <button
        type="button"
        class="tr-btn"
        :title="tipByShortcutId('return-zero', 'Go to beginning')"
        aria-label="Go to beginning"
        @click="emit('beginning')"
      >
        <font-awesome-icon :icon="['fas', 'backward-step']" class="tr-ico" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="tr-btn"
        :title="tagRollTip('Previous measure')"
        aria-label="Previous measure"
        @click="emit('prevMeasure')"
      >
        <font-awesome-icon :icon="['fas', 'backward-fast']" class="tr-ico" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="tr-btn"
        :title="tagRollTip('Return to playback start')"
        aria-label="Return to playback start"
        @click="emit('returnOrigin')"
      >
        <font-awesome-icon :icon="['fas', 'rotate-left']" class="tr-ico" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="tr-btn primary"
        :title="
          props.playing
            ? tipByShortcutId('pause-enter', 'Play / pause in place')
            : tipByShortcutId('play-pause', 'Play')
        "
        :aria-label="props.playing ? 'Pause' : 'Play'"
        @click="emit('playPause')"
      >
        <font-awesome-icon
          :icon="props.playing ? ['fas', 'pause'] : ['fas', 'play']"
          class="tr-ico"
          aria-hidden="true"
        />
      </button>
      <button
        type="button"
        class="tr-btn"
        :title="tipByShortcutId('stop', 'Stop — return to playback start')"
        aria-label="Stop"
        @click="emit('stop')"
      >
        <font-awesome-icon :icon="['fas', 'stop']" class="tr-ico" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="tr-btn"
        :title="tagRollTip('Next measure')"
        aria-label="Next measure"
        @click="emit('nextMeasure')"
      >
        <font-awesome-icon :icon="['fas', 'forward-fast']" class="tr-ico" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="tr-btn stack"
        :title="tipByShortcutId('hear-stack', 'Play stack')"
        aria-label="Play stack"
        @click="emit('hearStack')"
      >
        <font-awesome-icon :icon="['fas', 'layer-group']" class="tr-ico" aria-hidden="true" />
      </button>
    </div>

    <div class="side right">
      <div
        class="parts"
        role="group"
        :aria-label="isSheetSurface ? 'Part visibility' : 'Active part'"
      >
        <button
          v-if="showPartCarousel"
          type="button"
          class="part-nav"
          :disabled="!canPartPrev"
          :title="tagRollTip('Previous parts')"
          aria-label="Previous parts"
          @click="shiftPartPage(-1)"
        >
          <font-awesome-icon :icon="['fas', 'chevron-left']" class="nav-ico" aria-hidden="true" />
        </button>
        <div class="part-grid">
          <div
            v-for="(col, ci) in partColumns"
            :key="ci"
            class="part-col"
          >
            <div v-for="part in col" :key="part.id" class="chip-wrap">
              <button
                type="button"
                class="chip"
                :class="
                  isSheetSurface
                    ? { on: partAudible(part.id), muted: !partAudible(part.id) }
                    : { on: project.view.activePartId === part.id }
                "
                :style="{ '--part': part.color }"
                :title="partTitle(part)"
                :aria-pressed="isSheetSurface ? partAudible(part.id) : project.view.activePartId === part.id"
                @click="onPartChip(part.id)"
              >
                <span class="chip-name">{{ part.name }}</span>
                <kbd v-if="displayHotkeyForPart(part)" class="chip-key">{{
                  displayHotkeyForPart(part)
                }}</kbd>
              </button>
            </div>
          </div>
        </div>
        <button
          v-if="showPartCarousel"
          type="button"
          class="part-nav"
          :disabled="!canPartNext"
          :title="tagRollTip('More parts')"
          aria-label="More parts"
          @click="shiftPartPage(1)"
        >
          <font-awesome-icon :icon="['fas', 'chevron-right']" class="nav-ico" aria-hidden="true" />
        </button>
        <button
          v-if="showFocusPart"
          type="button"
          class="focus-btn"
          :class="{ on: project.view.focusActivePart }"
          :title="tagRollTip('Only edit the current part — others show as ghosts but still play')"
          :aria-pressed="project.view.focusActivePart"
          aria-label="Current part only"
          @click="store.setFocusActivePart(!project.view.focusActivePart)"
        >
          <font-awesome-icon :icon="['fas', 'eye']" class="focus-ico" aria-hidden="true" />
        </button>
      </div>
    </div>
  </div>

</template>

<style scoped>
.media-bar {
  display: grid;
  grid-template-columns: minmax(0, auto) minmax(min-content, 1fr) minmax(0, auto);
  grid-template-areas: 'left transport right';
  align-items: center;
  column-gap: 0.75rem;
  row-gap: 0.4rem;
  flex: 0 0 auto;
  padding: 0.4rem 0.75rem calc(0.4rem + env(safe-area-inset-bottom, 0));
  border-top: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface) 92%, var(--bg, var(--surface)));
  overflow: visible;
  position: relative;
  z-index: 30;
}
.side {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
}
.side.left {
  grid-area: left;
  justify-content: flex-start;
  /* Lane toggles sit beside Mixer/Sound/W/H; wrap under only when the cluster is tight. */
  flex-wrap: wrap;
  row-gap: 0.35rem;
}
.side.right {
  grid-area: right;
  justify-content: flex-end;
}
.transport {
  grid-area: transport;
  display: inline-flex;
  flex-wrap: nowrap;
  align-items: center;
  justify-content: center;
  justify-self: center;
  gap: 0.35rem;
  /* Keep the control cluster intact — wrap the whole bar row, not individual buttons. */
  flex-shrink: 0;
}
.lane-toggles {
  display: inline-flex;
  align-items: stretch;
  min-width: 0;
  padding-left: 0.45rem;
  border-left: 1px solid var(--border);
}
.zoom {
  display: inline-flex;
  align-items: stretch;
  gap: 0.25rem;
  padding-left: 0.45rem;
  border-left: 1px solid var(--border);
}
.zoom-axis {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 0.05rem;
  padding: 0.1rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--bg, var(--surface)) 55%, var(--surface));
}
.zoom-lbl {
  min-width: 0.9rem;
  text-align: center;
  font-size: 0.58rem;
  font-weight: 750;
  letter-spacing: 0.04em;
  color: var(--muted);
  user-select: none;
  line-height: 1;
}
.zoom-btn {
  min-width: 1.45rem;
  min-height: 1.35rem;
  padding: 0;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
}
.zoom-btn:hover {
  background: color-mix(in srgb, var(--accent) 12%, transparent);
}
.lane-grid { display: inline-flex; align-items: stretch; gap: 0.28rem; }
.lane-col { display: inline-flex; flex-direction: column; gap: 0.2rem; }
.lane-tog {
  display: inline-flex; align-items: center; justify-content: center;
  flex: 1 1 auto; min-height: 1.55rem; min-width: 3.6rem; padding: 0.1rem 0.4rem;
  border: 1px solid var(--border); border-radius: 8px; background: var(--surface);
  color: var(--muted); font: inherit; font-size: 0.7rem; font-weight: 700;
  letter-spacing: 0.02em; cursor: pointer; white-space: nowrap;
}
.lane-tog:hover {
  color: var(--text);
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
}
.lane-tog.on {
  color: var(--text);
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
}
/* Match the lane toggles: same min width, shape and height, even when the
   Coach button above is hidden (the column then holds only this button). */
.lane-howto { flex: 1 1 auto; display: flex; align-items: stretch; min-width: 3.6rem; }
.lane-howto :deep(.info-tips-btn) {
  width: 100%; min-height: 1.55rem; height: auto; font-size: 0.82rem;
  border-radius: 8px;
}

.parts {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
}
.part-grid {
  display: inline-flex;
  align-items: stretch;
  gap: 0.3rem;
}
.part-col {
  display: inline-flex;
  flex-direction: column;
  gap: 0.2rem;
}
.part-nav {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  align-self: stretch;
  min-width: 1.55rem;
  padding: 0.1rem;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  cursor: pointer;
}
.part-nav:disabled {
  opacity: 0.35;
  cursor: default;
}
.part-nav:not(:disabled):hover {
  background: color-mix(in srgb, var(--accent) 12%, var(--surface));
}
.nav-ico {
  width: 0.7rem;
  height: 0.7rem;
}
.focus-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  align-self: stretch;
  min-width: 2rem;
  min-height: 2rem;
  padding: 0.2rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--muted);
  cursor: pointer;
}
.focus-btn:hover {
  color: var(--text);
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
}
.focus-btn.on {
  color: var(--accent);
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
}
.focus-ico {
  width: 0.95rem;
  height: 0.95rem;
}
.chip-wrap {
  display: inline-flex;
  align-items: stretch;
  border-radius: 8px;
  border: 1px solid var(--border);
  overflow: hidden;
  background: var(--surface);
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  min-height: 26px;
  min-width: 4.2rem;
  padding: 0.05rem 0.4rem;
  border: none;
  background: color-mix(in srgb, var(--part, var(--accent)) 14%, var(--surface));
  color: var(--text);
  font: inherit;
  font-size: 0.74rem;
  font-weight: 650;
  cursor: pointer;
}
.chip.on {
  background: color-mix(in srgb, var(--part, var(--accent)) 28%, var(--surface));
  box-shadow: inset 0 -2px 0 var(--part, var(--accent));
}
.chip.muted {
  opacity: 0.42;
  filter: grayscale(0.35);
  box-shadow: none;
  background: color-mix(in srgb, var(--part, var(--accent)) 6%, var(--surface));
  color: var(--muted);
}
.chip-name {
  max-width: 3.6rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chip-key {
  font-size: 0.6rem;
  font-weight: 700;
  padding: 0.02rem 0.18rem;
  border-radius: 3px;
  border: 1px solid var(--border);
  background: var(--bg, var(--surface));
  color: var(--muted);
}
.view-hint {
  margin: 0;
  font-size: 0.78rem;
  color: var(--muted);
}
.tr-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 2.55rem;
  min-height: 2.55rem;
  padding: 0.2rem 0.4rem;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  line-height: 1;
  cursor: pointer;
}
.tr-ico {
  width: 0.95rem;
  height: 0.95rem;
}
.tr-btn.primary {
  min-width: 3rem;
  min-height: 2.85rem;
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
  color: var(--accent);
}
.tr-btn.primary .tr-ico {
  width: 1.1rem;
  height: 1.1rem;
}
.tr-btn.stack {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
  color: var(--accent);
}
.tr-btn:active {
  transform: translateY(1px);
}
</style>
