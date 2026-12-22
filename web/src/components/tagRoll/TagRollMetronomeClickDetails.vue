<script setup lang="ts">
/** Device click kit, optional shared sample, and measure vs beat trim. */
import { onUnmounted, ref } from 'vue'
import { METRONOME_SOUND_PAIRS } from '../../audio/metronomeSamples'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { playMetronomeMeasurePreview } from '../../lib/tagRoll/soundPreview'
import { usePreferencesStore } from '../../stores/preferences'
import { useTagRollStore } from '../../stores/tagRoll'
import UiSwitch from '../UiSwitch.vue'

const prefs = usePreferencesStore()
const store = useTagRollStore()
const previewing = ref(false)
const previewSignal = { cancelled: false }

function onSound(e: Event): void {
  prefs.setTagRollMetronomeSound((e.target as HTMLSelectElement).value)
}
function onMeasureGain(e: Event): void {
  const v = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) prefs.setTagRollMetronomeMeasureGain(v)
}
function onBeatGain(e: Event): void {
  const v = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) prefs.setTagRollMetronomeBeatGain(v)
}
function pct(v: number): string {
  return `${Math.round(v * 100)}%`
}

async function onPreview(): Promise<void> {
  const project = store.current
  if (!project || previewing.value) return
  previewSignal.cancelled = false
  previewing.value = true
  try {
    await playMetronomeMeasurePreview(
      project,
      {
        soundId: prefs.tagRollMetronomeSound,
        sameSample: prefs.tagRollMetronomeSameSample,
        measureGain: prefs.tagRollMetronomeMeasureGain,
        beatGain: prefs.tagRollMetronomeBeatGain,
        volume: prefs.tagRollMetronomeVolume,
        overallVolume: prefs.tagRollOverallVolume,
      },
      previewSignal,
    )
  } catch {
    /* preview is best-effort */
  } finally {
    previewing.value = false
  }
}

onUnmounted(() => {
  previewSignal.cancelled = true
})
</script>

<template>
  <section class="click" role="group" aria-label="Click sound">
    <div class="click-head">
      <h4 class="click-title">Click sound</h4>
      <button
        type="button"
        class="preview-btn"
        :disabled="previewing"
        :title="tagRollTip('Play one measure of the current click sound')"
        aria-label="Preview metronome"
        @click="onPreview"
      >
        {{ previewing ? 'Playing…' : 'Preview' }}
      </button>
    </div>
    <label
      class="field"
      :title="tagRollTip('Device kit for measure and beat clicks (saved as a setting)')"
    >
      <span class="lbl">Kit</span>
      <select
        class="sel"
        :value="prefs.tagRollMetronomeSound"
        aria-label="Click sound kit"
        @change="onSound"
      >
        <option v-for="o in METRONOME_SOUND_PAIRS" :key="o.id" :value="o.id">
          {{ o.label }}
        </option>
      </select>
    </label>
    <div
      class="field"
      :title="tagRollTip('Play the measure click sample on every beat')"
    >
      <span class="lbl">Same sample</span>
      <UiSwitch
        :model-value="prefs.tagRollMetronomeSameSample"
        aria-label="Same sample for measure and beat clicks"
        @update:model-value="prefs.setTagRollMetronomeSameSample($event)"
      />
    </div>
    <label
      class="field wide"
      :title="tagRollTip('Volume of the measure downbeat click, relative to the metronome fader')"
    >
      <span class="lbl">Measure {{ pct(prefs.tagRollMetronomeMeasureGain) }}</span>
      <input
        type="range"
        class="range"
        min="0"
        max="1"
        step="0.01"
        :value="prefs.tagRollMetronomeMeasureGain"
        aria-label="Measure click volume"
        @input="onMeasureGain"
      />
    </label>
    <label
      class="field wide"
      :title="tagRollTip('Volume of the other beat clicks, relative to the metronome fader')"
    >
      <span class="lbl">Beat {{ pct(prefs.tagRollMetronomeBeatGain) }}</span>
      <input
        type="range"
        class="range"
        min="0"
        max="1"
        step="0.01"
        :value="prefs.tagRollMetronomeBeatGain"
        aria-label="Beat click volume"
        @input="onBeatGain"
      />
    </label>
  </section>
</template>

<style scoped>
.click {
  display: grid;
  gap: 0.5rem;
  padding: 0.5rem 0.55rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: color-mix(in srgb, var(--bg, var(--surface)) 55%, transparent);
}
.click-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
}
.click-title {
  margin: 0;
  font-size: 0.78rem;
  font-weight: 700;
}
.preview-btn {
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg, var(--surface));
  color: var(--text);
  font: inherit;
  font-size: 0.75rem;
  font-weight: 700;
  padding: 0.35rem 0.65rem;
  cursor: pointer;
}
.preview-btn:disabled {
  opacity: 0.6;
  cursor: default;
}
.field {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
}
.field.wide {
  display: grid;
  grid-template-columns: 6.4rem minmax(0, 1fr);
  align-items: center;
  gap: 0.45rem;
}
.lbl {
  flex: 0 0 auto;
  min-width: 6.4rem;
  font-size: 0.68rem;
  font-weight: 700;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.03em;
  white-space: nowrap;
}
.sel {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 2.7rem;
  padding: 0.7rem 0.85rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg, var(--surface));
  color: var(--text);
  font: inherit;
}
.range {
  width: 100%;
  accent-color: var(--accent);
}
</style>
