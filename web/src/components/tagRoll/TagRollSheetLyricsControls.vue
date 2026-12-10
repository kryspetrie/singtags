<script setup lang="ts">
/**
 * Per-part lyric show + vertical nudge (Format → Lyrics).
 */
import { computed, nextTick, ref, watch } from 'vue'
import type { TagRollProject } from '../../lib/tagRoll/types'
import {
  isSheetLyricSizeOutsideSlider,
  SHEET_LYRIC_BACKSHIFT_DEFAULT,
  SHEET_LYRIC_BACKSHIFT_MAX,
  SHEET_LYRIC_BACKSHIFT_MIN,
  SHEET_LYRIC_DODGE_GAP_DEFAULT,
  SHEET_LYRIC_DODGE_GAP_MAX,
  SHEET_LYRIC_DODGE_GAP_MIN,
  SHEET_LYRIC_LINE_OFFSET_MAX,
  SHEET_LYRIC_LINE_OFFSET_MIN,
  SHEET_LYRIC_SIZE_DEFAULT,
  SHEET_LYRIC_SIZE_MAX,
  SHEET_LYRIC_SIZE_MIN,
  SHEET_LYRIC_SIZE_SLIDER_MAX,
  SHEET_LYRIC_SIZE_SLIDER_MIN,
} from '../../lib/tagRoll/sheetFormat'
import { isSheetLyricPartVisible } from '../../lib/tagRoll/sheetScore/sheetLyricLanes'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { useTagRollStore } from '../../stores/tagRoll'

const props = defineProps<{ project: TagRollProject }>()
const store = useTagRollStore()

const show = computed(() => props.project.view.sheetShowLyrics !== false)
const straight = computed(() => props.project.view.sheetStraightLyrics !== false)
const lyricSizePt = computed(
  () => props.project.view.sheetLyricSize ?? SHEET_LYRIC_SIZE_DEFAULT,
)
const dodgeGap = computed(
  () => props.project.view.sheetLyricDodgeGap ?? SHEET_LYRIC_DODGE_GAP_DEFAULT,
)
const backshift = computed(
  () => props.project.view.sheetLyricBackshift ?? SHEET_LYRIC_BACKSHIFT_DEFAULT,
)
const sizeOutsideSlider = computed(() =>
  isSheetLyricSizeOutsideSlider(lyricSizePt.value),
)
/** Number field for values beyond the slider band. */
const customSizeOpen = ref(false)
const customDraft = ref('')
const customInputRef = ref<HTMLInputElement | null>(null)
const customError = ref<string | null>(null)

watch(
  sizeOutsideSlider,
  (out) => {
    if (out) customSizeOpen.value = true
  },
  { immediate: true },
)

const dirty = computed(
  () =>
    Object.values(props.project.view.sheetLyricOffsets ?? {}).some((v) => v !== 0) ||
    Object.values(props.project.view.sheetLyricPartVisible ?? {}).some((v) => v === false),
)

/** Slider thumb position — clamped when the stored size is a custom outlier. */
const sliderDisplayPt = computed(() =>
  Math.max(
    SHEET_LYRIC_SIZE_SLIDER_MIN,
    Math.min(SHEET_LYRIC_SIZE_SLIDER_MAX, lyricSizePt.value),
  ),
)

function offsetLabel(v: number): string {
  if (v === 0) return '0'
  return v > 0 ? `+${v}` : `${v}`
}

function onOffset(partId: string, e: Event): void {
  store.setSheetLyricOffset(partId, Number((e.target as HTMLInputElement).value))
}

function onVisible(partId: string, e: Event): void {
  const on = (e.target as HTMLInputElement).checked
  const next = { ...(props.project.view.sheetLyricPartVisible ?? {}) }
  if (on) delete next[partId]
  else next[partId] = false
  store.patchView({ sheetLyricPartVisible: next })
}

function onSliderSize(e: Event): void {
  customError.value = null
  store.setSheetLyricSize(Number((e.target as HTMLInputElement).value))
  if (!sizeOutsideSlider.value) customSizeOpen.value = false
}

async function openCustomSize(): Promise<void> {
  customDraft.value = String(lyricSizePt.value)
  customError.value = null
  customSizeOpen.value = true
  await nextTick()
  customInputRef.value?.focus()
  customInputRef.value?.select()
}

function commitCustomSize(): void {
  const raw = customDraft.value.trim()
  const n = Number(raw)
  if (!raw || !Number.isFinite(n)) {
    customError.value = `Enter a number (${SHEET_LYRIC_SIZE_MIN}–${SHEET_LYRIC_SIZE_MAX} pt)`
    return
  }
  const rounded = Math.round(n)
  if (rounded < SHEET_LYRIC_SIZE_MIN || rounded > SHEET_LYRIC_SIZE_MAX) {
    customError.value = `Use ${SHEET_LYRIC_SIZE_MIN}–${SHEET_LYRIC_SIZE_MAX} pt`
    return
  }
  customError.value = null
  store.setSheetLyricSize(rounded)
  customDraft.value = String(rounded)
  if (!isSheetLyricSizeOutsideSlider(rounded)) customSizeOpen.value = false
}

function onCustomKeydown(e: KeyboardEvent): void {
  if (e.key === 'Enter') {
    e.preventDefault()
    commitCustomSize()
  } else if (e.key === 'Escape') {
    e.preventDefault()
    customError.value = null
    customDraft.value = String(lyricSizePt.value)
    if (!sizeOutsideSlider.value) customSizeOpen.value = false
  }
}
</script>

<template>
  <label class="toggle-row" :class="{ on: show }">
    <span class="toggle-title">Show lyrics</span>
    <input
      type="checkbox"
      class="setting-switch"
      role="switch"
      :checked="show"
      @change="store.setSheetShowLyrics(($event.target as HTMLInputElement).checked)"
    />
  </label>
  <template v-if="show">
    <label
      class="toggle-row"
      :class="{ on: straight }"
      :title="tagRollTip('Tenor/bari above staff, lead/bass below — one straight line each')"
    >
      <span class="toggle-title">Straight lyric lines</span>
      <input
        type="checkbox"
        class="setting-switch"
        role="switch"
        :checked="straight"
        @change="
          store.patchView({
            sheetStraightLyrics: ($event.target as HTMLInputElement).checked,
          })
        "
      />
    </label>
    <div
      class="size-block"
      :title="tagRollTip('Lyric type size in points (typographic)')"
    >
      <div class="size-head">
        <span class="slider-label">Lyric size</span>
        <template v-if="customSizeOpen">
          <span class="size-edit">
            <input
              ref="customInputRef"
              type="number"
              class="size-num"
              :class="{ err: !!customError }"
              :min="SHEET_LYRIC_SIZE_MIN"
              :max="SHEET_LYRIC_SIZE_MAX"
              step="1"
              :value="customDraft"
              aria-label="Custom lyric size in points"
              @input="customDraft = ($event.target as HTMLInputElement).value"
              @change="commitCustomSize"
              @keydown="onCustomKeydown"
            />
            <span class="size-unit">pt</span>
          </span>
          <button
            type="button"
            class="custom-btn"
            :title="tagRollTip('Apply custom size')"
            @click="commitCustomSize"
          >
            Apply
          </button>
        </template>
        <template v-else>
          <span class="size-readout" :class="{ custom: sizeOutsideSlider }">
            {{ lyricSizePt }} pt
          </span>
          <button
            type="button"
            class="custom-btn icon-btn"
            :title="
              tagRollTip(
                `Custom size (${SHEET_LYRIC_SIZE_MIN}–${SHEET_LYRIC_SIZE_MAX} pt)`,
              )
            "
            aria-label="Custom lyric size"
            @click="openCustomSize"
          >
            <font-awesome-icon :icon="['fas', 'pen']" aria-hidden="true" />
          </button>
        </template>
      </div>
      <input
        type="range"
        class="slider"
        :min="SHEET_LYRIC_SIZE_SLIDER_MIN"
        :max="SHEET_LYRIC_SIZE_SLIDER_MAX"
        step="1"
        :value="sliderDisplayPt"
        :aria-valuetext="
          sizeOutsideSlider
            ? `${lyricSizePt} pt (custom)`
            : `${lyricSizePt} pt`
        "
        @input="onSliderSize"
      />
      <p v-if="customError" class="size-error" role="alert">{{ customError }}</p>
      <p v-else-if="sizeOutsideSlider" class="size-hint">
        Custom size — slider covers {{ SHEET_LYRIC_SIZE_SLIDER_MIN }}–{{
          SHEET_LYRIC_SIZE_SLIDER_MAX
        }}
        pt
      </p>
    </div>
    <label
      v-if="straight"
      class="slider-row"
      :title="
        tagRollTip(
          'How far stacked syllables separate vertically when they would overlap (in lyric em)',
        )
      "
    >
      <span class="slider-label">Dodge gap</span>
      <span class="slider-val">{{ dodgeGap.toFixed(1) }}×</span>
      <input
        type="range"
        class="slider"
        :min="SHEET_LYRIC_DODGE_GAP_MIN"
        :max="SHEET_LYRIC_DODGE_GAP_MAX"
        step="0.1"
        :value="dodgeGap"
        @input="
          store.setSheetLyricDodgeGap(
            Number(($event.target as HTMLInputElement).value),
          )
        "
      />
    </label>
    <label
      v-if="straight"
      class="slider-row"
      :title="
        tagRollTip(
          'How far an earlier syllable may slide left to keep both on one line before stacking (lyric em; 0 = stack only)',
        )
      "
    >
      <span class="slider-label">Left nudge</span>
      <span class="slider-val">{{ backshift.toFixed(1) }}×</span>
      <input
        type="range"
        class="slider"
        :min="SHEET_LYRIC_BACKSHIFT_MIN"
        :max="SHEET_LYRIC_BACKSHIFT_MAX"
        step="0.1"
        :value="backshift"
        @input="
          store.setSheetLyricBackshift(
            Number(($event.target as HTMLInputElement).value),
          )
        "
      />
    </label>
    <div class="weight-row">
      <span class="slider-label">Lyric weight</span>
      <div class="segment" role="group" aria-label="Lyric weight">
        <button
          type="button"
          class="seg-btn"
          :class="{ on: (project.view.sheetLyricWeight ?? 'normal') === 'normal' }"
          :aria-pressed="(project.view.sheetLyricWeight ?? 'normal') === 'normal'"
          @click="store.setSheetLyricWeight('normal')"
        >
          Regular
        </button>
        <button
          type="button"
          class="seg-btn"
          :class="{ on: project.view.sheetLyricWeight === 'medium' }"
          :aria-pressed="project.view.sheetLyricWeight === 'medium'"
          @click="store.setSheetLyricWeight('medium')"
        >
          Medium
        </button>
        <button
          type="button"
          class="seg-btn"
          :class="{ on: project.view.sheetLyricWeight === 'bold' }"
          :aria-pressed="project.view.sheetLyricWeight === 'bold'"
          @click="store.setSheetLyricWeight('bold')"
        >
          Bold
        </button>
      </div>
    </div>
    <p class="hint">
      {{
        straight
          ? 'Show and nudge each part’s straight lyric lane (chords lift with above-staff shift). In Edit layout, drag individual syllables.'
          : 'Show and move each part’s lyric line below its staff.'
      }}
    </p>
    <div v-for="part in project.parts" :key="part.id" class="lyric-part">
      <label
        class="lyric-part-on"
        :title="tagRollTip(`Show ${part.name} lyrics`)"
      >
        <input
          type="checkbox"
          :checked="isSheetLyricPartVisible(project.view, part.id)"
          @change="onVisible(part.id, $event)"
        />
        <span class="lyric-part-name" :style="{ color: part.color }">{{
          part.name
        }}</span>
      </label>
      <span class="slider-val">{{
        offsetLabel(project.view.sheetLyricOffsets?.[part.id] ?? 0)
      }}</span>
      <input
        type="range"
        class="slider"
        :min="SHEET_LYRIC_LINE_OFFSET_MIN"
        :max="SHEET_LYRIC_LINE_OFFSET_MAX"
        step="0.5"
        :disabled="!isSheetLyricPartVisible(project.view, part.id)"
        :value="project.view.sheetLyricOffsets?.[part.id] ?? 0"
        :title="tagRollTip(`Vertical nudge for ${part.name} lyrics`)"
        @input="onOffset(part.id, $event)"
      />
    </div>
    <button
      v-if="dirty"
      type="button"
      class="reset-link"
      @click="store.resetSheetLyricOffsets()"
    >
      Reset lyric parts
    </button>
  </template>
</template>

<style scoped>
.hint {
  margin: 0.25rem 0 0.15rem;
  font-size: 0.72rem;
  color: var(--muted);
  line-height: 1.35;
}
.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.2rem 0;
  font-size: 0.8rem;
}
.toggle-title {
  font-weight: 600;
}
.setting-switch {
  width: 2.2rem;
  height: 1.2rem;
  accent-color: var(--accent);
}
.size-block {
  display: grid;
  gap: 0.3rem;
  margin: 0.2rem 0 0.15rem;
  font-size: 0.78rem;
}
.size-head {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}
.slider-row {
  display: grid;
  grid-template-columns: 6.5rem 3.2rem 1fr;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.78rem;
}
.slider-label {
  color: var(--fg);
  min-width: 6.5rem;
}
.size-readout {
  font-variant-numeric: tabular-nums;
  color: var(--muted);
  font-size: 0.78rem;
  font-weight: 650;
}
.size-readout.custom {
  color: var(--fg);
}
.size-edit {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
}
.size-num {
  width: 3.2rem;
  min-height: 1.6rem;
  padding: 0.15rem 0.25rem;
  border: 1px solid var(--border);
  border-radius: 5px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 0.78rem;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.size-num.err {
  border-color: color-mix(in srgb, #c45c26 65%, var(--border));
}
.size-unit {
  color: var(--muted);
  font-size: 0.72rem;
  font-weight: 650;
}
.custom-btn {
  border: 1px solid var(--border);
  border-radius: 5px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 0.72rem;
  font-weight: 650;
  padding: 0.18rem 0.45rem;
  cursor: pointer;
}
.custom-btn.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.7rem;
  height: 1.7rem;
  padding: 0;
  font-size: 0.72rem;
  color: var(--muted);
}
.custom-btn:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
  color: var(--text);
}
.size-error {
  margin: 0;
  font-size: 0.7rem;
  color: #a84820;
}
.size-hint {
  margin: 0;
  font-size: 0.7rem;
  color: var(--muted);
}
.slider-val {
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--muted);
  font-size: 0.72rem;
}
.slider {
  width: 100%;
  accent-color: var(--accent);
}
.weight-row {
  display: grid;
  grid-template-columns: 6.5rem 1fr;
  align-items: center;
  gap: 0.35rem;
  margin: 0.35rem 0 0.15rem;
  font-size: 0.78rem;
}
.segment {
  display: inline-flex;
  border: 1px solid color-mix(in srgb, var(--border) 80%, transparent);
  border-radius: 6px;
  overflow: hidden;
}
.seg-btn {
  border: 0;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 0.72rem;
  padding: 0.28rem 0.45rem;
  cursor: pointer;
}
.seg-btn + .seg-btn {
  border-left: 1px solid color-mix(in srgb, var(--border) 80%, transparent);
}
.seg-btn.on {
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  color: var(--fg);
  font-weight: 650;
}
.lyric-part {
  display: grid;
  grid-template-columns: minmax(4.5rem, auto) 2.2rem 1fr;
  align-items: center;
  gap: 0.35rem 0.5rem;
  margin: 0.35rem 0;
}
.lyric-part-on {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
  cursor: pointer;
}
.lyric-part-on input {
  margin: 0;
  flex: 0 0 auto;
}
.lyric-part-name {
  font-size: 0.78rem;
  font-weight: 650;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.reset-link {
  align-self: flex-start;
  border: 0;
  background: transparent;
  color: var(--accent);
  font-size: 0.72rem;
  font-weight: 600;
  padding: 0.15rem 0;
  cursor: pointer;
  text-decoration: underline;
}
</style>
