/**
 * Export menu — PNG snapshot (default) or downsampled CSV/JSON grids.
 */
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import FilterSheet from '../FilterSheet.vue'
import type { DigitalTunerPrefs } from '../../lib/preferences/digitalTuner'
import {
  estimateExportCells,
  type TunerExportFreqRange,
  type TunerExportTimeRange,
} from '../../domain/tuner/exportMatrix'
import type { TunerExportFormat } from '../../domain/tuner/downloadExport'

const props = defineProps<{
  open: boolean
  surface: DigitalTunerPrefs['analyzeSurface']
}>()

const emit = defineEmits<{
  close: []
  export: [
    {
      format: TunerExportFormat
      timeSteps: number
      freqBuckets: number
      timeRange: TunerExportTimeRange
      freqRange: TunerExportFreqRange
    },
  ]
}>()

const format = ref<TunerExportFormat>('png')
const timeSteps = ref(60)
const freqBuckets = ref(64)
const timeRange = ref<TunerExportTimeRange>('all')
const freqRange = ref<TunerExportFreqRange>('window')

watch(
  () => props.open,
  (open) => {
    if (!open) return
    format.value = 'png'
  },
)

const isSpec = computed(() => props.surface === 'spectrogram')
const isFft = computed(() => props.surface === 'fft')
const showDataOpts = computed(() => format.value !== 'png' && (isSpec.value || isFft.value))

const cellCount = computed(() => {
  const t = isSpec.value ? timeSteps.value : 1
  return estimateExportCells(t, freqBuckets.value)
})

const sizeHint = computed(() => {
  if (format.value === 'png') {
    return 'PNG of the current view · at least 1200px wide'
  }
  if (props.surface === 'hidden') {
    return 'Current pitch / chord rows only'
  }
  const n = cellCount.value
  const approxKb = Math.max(1, Math.round((n * 24) / 1024))
  return `~${n.toLocaleString()} magnitude cells · ~${approxKb} KB text`
})

function submit(): void {
  emit('export', {
    format: format.value,
    timeSteps: timeSteps.value,
    freqBuckets: freqBuckets.value,
    timeRange: timeRange.value,
    freqRange: freqRange.value,
  })
  emit('close')
}
</script>

<template>
  <FilterSheet :open="open" title="Export" fit-content elevated @close="$emit('close')">
    <div class="form">
      <fieldset class="fmt">
        <legend>Format</legend>
        <label class="radio">
          <input v-model="format" type="radio" value="png" />
          PNG image
        </label>
        <label class="radio">
          <input v-model="format" type="radio" value="csv" />
          CSV
        </label>
        <label class="radio">
          <input v-model="format" type="radio" value="json" />
          JSON
        </label>
      </fieldset>

      <template v-if="showDataOpts">
        <label v-if="isSpec" class="row">
          <span class="label">Time steps</span>
          <select v-model.number="timeSteps" class="ctrl">
            <option :value="30">30</option>
            <option :value="60">60</option>
            <option :value="120">120</option>
            <option :value="240">240 (max history)</option>
          </select>
        </label>
        <label class="row">
          <span class="label">Freq buckets</span>
          <select v-model.number="freqBuckets" class="ctrl">
            <option :value="32">32</option>
            <option :value="64">64</option>
            <option :value="128">128</option>
            <option :value="256">256</option>
          </select>
        </label>
        <label v-if="isSpec" class="row">
          <span class="label">Time range</span>
          <select v-model="timeRange" class="ctrl">
            <option value="all">Full history (subsample)</option>
            <option value="recent">Recent steps only</option>
          </select>
        </label>
        <label v-if="isSpec" class="row">
          <span class="label">Pitch range</span>
          <select v-model="freqRange" class="ctrl">
            <option value="window">Current window</option>
            <option value="full">Full hearing (20 Hz–20 kHz)</option>
          </select>
        </label>
        <p v-if="isFft" class="note">
          Fast Fourier Transform (FFT) exports the current analysis window (one frame). Peaks are
          included alongside the spectrum buckets.
        </p>
      </template>

      <p class="hint">{{ sizeHint }}</p>

      <div class="actions">
        <button type="button" class="btn" @click="$emit('close')">Cancel</button>
        <button type="button" class="btn primary" @click="submit">Download</button>
      </div>
    </div>
  </FilterSheet>
</template>

<style scoped>
.form {
  display: grid;
  gap: 0.85rem;
}
.fmt {
  margin: 0;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  display: grid;
  gap: 0.35rem;
}
.fmt legend {
  padding: 0 0.25rem;
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--muted);
}
.radio {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 36px;
  font-size: 0.95rem;
}
.row {
  display: grid;
  gap: 0.25rem;
}
.label {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--muted);
}
.ctrl {
  min-height: 40px;
  padding: 0.35rem 0.5rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
}
.note,
.hint {
  margin: 0;
  font-size: 0.82rem;
  color: var(--muted);
  line-height: 1.35;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: flex-end;
}
.btn {
  min-height: 40px;
  padding: 0.35rem 0.85rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  font: inherit;
  cursor: pointer;
}
.btn.primary {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}
</style>
