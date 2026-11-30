/**
 * Digital Tuner settings — essentials only (A4, mic, display, pitch band).
 * Day-to-day knobs (smoothing / in-tune window) live on the Tune panel.
 */
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import FilterSheet from '../FilterSheet.vue'
import {
  prefsForPitchRange,
  type DigitalTunerPrefs,
  type PitchRangeId,
} from '../../lib/preferences/digitalTuner'
import { PITCH_RANGE_PRESETS } from '../../domain/tuner/pitchRange'

const props = defineProps<{
  open: boolean
  prefs: DigitalTunerPrefs
  devices: MediaDeviceInfo[]
  resolvedA4: number
}>()

const emit = defineEmits<{
  close: []
  patch: [Partial<DigitalTunerPrefs>]
}>()

const followPipe = ref(true)
const a4Draft = ref(440)
const deviceDraft = ref<string>('')
const displayDraft = ref<'needle' | 'strobe' | 'scope'>('needle')
const strobeStyleDraft = ref<'horizontal' | 'radial'>('horizontal')
const sessionStripDraft = ref(true)
const pitchRangeDraft = ref<PitchRangeId>('quartet')

watch(
  () => [props.open, props.prefs] as const,
  ([open]) => {
    if (!open) return
    const p = props.prefs
    followPipe.value = p.a4Hz === 'followPitchPipe'
    a4Draft.value = typeof p.a4Hz === 'number' ? p.a4Hz : Math.round(props.resolvedA4)
    deviceDraft.value = p.inputDeviceId ?? ''
    displayDraft.value = p.tuneDisplay
    strobeStyleDraft.value = p.strobeStyle
    sessionStripDraft.value = p.sessionStripEnabled
    pitchRangeDraft.value = p.pitchRangeId === 'custom' ? 'quartet' : p.pitchRangeId
  },
  { immediate: true },
)

const deviceOptions = computed(() => {
  const list = props.devices.map((d, i) => ({
    id: d.deviceId,
    label: d.label || `Microphone ${i + 1}`,
  }))
  if (deviceDraft.value && !list.some((d) => d.id === deviceDraft.value)) {
    list.unshift({ id: deviceDraft.value, label: 'Current device' })
  }
  return list
})

function apply(): void {
  const pitch = prefsForPitchRange(pitchRangeDraft.value)
  emit('patch', {
    a4Hz: followPipe.value ? 'followPitchPipe' : a4Draft.value,
    inputDeviceId: deviceDraft.value || null,
    ...pitch,
    tuneDisplay: displayDraft.value,
    strobeStyle: strobeStyleDraft.value,
    sessionStripEnabled: sessionStripDraft.value,
  })
  emit('close')
}
</script>

<template>
  <FilterSheet :open="open" title="Tuner settings" fit-content @close="$emit('close')">
    <div class="form">
      <label class="row">
        <span class="label">Display</span>
        <select v-model="displayDraft" class="ctrl">
          <option value="needle">Meter</option>
          <option value="strobe">Strobe</option>
          <option value="scope">Scope</option>
        </select>
      </label>
      <label v-if="displayDraft === 'strobe'" class="row">
        <span class="label">Strobe style</span>
        <select v-model="strobeStyleDraft" class="ctrl">
          <option value="horizontal">Horizontal</option>
          <option value="radial">Radial</option>
        </select>
      </label>

      <label class="row check">
        <input v-model="sessionStripDraft" type="checkbox" />
        <span>Show phrase pitch graph under Tune</span>
      </label>

      <label class="row">
        <span class="label">
          Voice range
          <span class="hint">What pitches the tuner listens for</span>
        </span>
        <select v-model="pitchRangeDraft" class="ctrl">
          <option v-for="p in PITCH_RANGE_PRESETS" :key="p.id" :value="p.id">
            {{ p.label }}
          </option>
        </select>
      </label>

      <label class="row check">
        <input v-model="followPipe" type="checkbox" />
        <span>A4 follows Pitch Pipe ({{ Math.round(resolvedA4) }} Hz)</span>
      </label>
      <label v-if="!followPipe" class="row">
        <span class="label">Concert A (Hz)</span>
        <input
          v-model.number="a4Draft"
          class="ctrl"
          type="number"
          min="400"
          max="480"
          step="0.1"
        />
      </label>

      <label class="row">
        <span class="label">Microphone</span>
        <select v-model="deviceDraft" class="ctrl">
          <option value="">Default</option>
          <option v-for="d in deviceOptions" :key="d.id" :value="d.id">{{ d.label }}</option>
        </select>
      </label>

      <p class="note">
        Smoothing and the in-tune window are on the Tune panel — adjust them while you sing.
      </p>

      <div class="actions">
        <button type="button" class="btn" @click="$emit('close')">Cancel</button>
        <button type="button" class="btn primary" @click="apply">Save</button>
      </div>
    </div>
  </FilterSheet>
</template>

<style scoped>
.form {
  display: grid;
  gap: 0.75rem;
  padding: 0.25rem 0 0.5rem;
}
.row {
  display: grid;
  gap: 0.35rem;
}
.row.check {
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: 0.5rem;
}
.label {
  font-size: 0.85rem;
  color: var(--muted);
  font-weight: 600;
}
.hint {
  display: block;
  font-weight: 500;
  font-size: 0.75rem;
  opacity: 0.85;
}
.note {
  margin: 0;
  font-size: 0.8rem;
  color: var(--muted);
  line-height: 1.35;
}
.ctrl {
  min-height: 44px;
  padding: 0.45rem 0.65rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: flex-end;
  margin-top: 0.35rem;
}
.btn {
  min-height: 44px;
  padding: 0.45rem 0.9rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  cursor: pointer;
}
.btn.primary {
  background: var(--accent);
  color: var(--on-accent);
  border-color: var(--accent);
}
</style>
