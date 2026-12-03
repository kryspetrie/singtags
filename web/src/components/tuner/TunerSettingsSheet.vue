/**
 * Digital Tuner settings — A4 / microphone.
 * Temperament, key, display, range, and just-chord controls live on the Tune panel.
 */
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import FilterSheet from '../FilterSheet.vue'
import UiSwitch from '../UiSwitch.vue'
import type { DigitalTunerPrefs } from '../../lib/preferences/digitalTuner'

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

watch(
  () => [props.open, props.prefs] as const,
  ([open]) => {
    if (!open) return
    const p = props.prefs
    followPipe.value = p.a4Hz === 'followPitchPipe'
    a4Draft.value = typeof p.a4Hz === 'number' ? p.a4Hz : Math.round(props.resolvedA4)
    deviceDraft.value = p.inputDeviceId ?? ''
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
  emit('patch', {
    a4Hz: followPipe.value ? 'followPitchPipe' : a4Draft.value,
    inputDeviceId: deviceDraft.value || null,
  })
  emit('close')
}
</script>

<template>
  <FilterSheet :open="open" title="Tuner settings" fit-content @close="$emit('close')">
    <div class="form">
      <div class="row switch-row">
        <span class="switch-copy">A4 follows Pitch Pipe ({{ Math.round(resolvedA4) }} Hz)</span>
        <UiSwitch
          v-model="followPipe"
          aria-label="A4 follows Pitch Pipe"
        />
      </div>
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
        Temperament, key, display, range, and smoothing are on the Tune panel. FFT, Spectrogram, and
        Oscilloscope keep their own analysis controls.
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
.row.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.45rem 0.55rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
}
.switch-copy {
  min-width: 0;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--text);
  line-height: 1.3;
}
.label {
  font-size: 0.85rem;
  color: var(--muted);
  font-weight: 600;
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
