/**
 * Digital Tuner settings — A4 / mic + just-chord pin details.
 * Temperament / key / display / range live on the Tune (and Analyze) panels.
 */
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import FilterSheet from '../FilterSheet.vue'
import UiSwitch from '../UiSwitch.vue'
import { BARBERSHOP_CHORDS } from '../../domain/arranging/chords/chords'
import { NATURE_AUTO_PRIORITY } from '../../domain/tuner/natureMatch'
import type { DigitalTunerPrefs } from '../../lib/preferences/digitalTuner'

const PC_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const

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
const chordLockDraft = ref(false)
const natureDraft = ref<string>('')
const rootDraft = ref<string>('')
const chordWindowDraft = ref(5)

const justTemperament = computed(() => props.prefs.keyGridTemperament === 'justTriad')

const natureOptions = computed(() => {
  const preferred = NATURE_AUTO_PRIORITY.map((id) => BARBERSHOP_CHORDS.find((c) => c.id === id)).filter(
    (c): c is (typeof BARBERSHOP_CHORDS)[number] => !!c,
  )
  const rest = BARBERSHOP_CHORDS.filter((c) => !(NATURE_AUTO_PRIORITY as readonly string[]).includes(c.id))
  return [...preferred, ...rest]
})

watch(
  () => [props.open, props.prefs] as const,
  ([open]) => {
    if (!open) return
    const p = props.prefs
    followPipe.value = p.a4Hz === 'followPitchPipe'
    a4Draft.value = typeof p.a4Hz === 'number' ? p.a4Hz : Math.round(props.resolvedA4)
    deviceDraft.value = p.inputDeviceId ?? ''
    chordLockDraft.value = p.keyGridTemperament === 'justTriad' && p.chordLockEnabled
    natureDraft.value = p.chordNatureId ?? ''
    rootDraft.value = p.pinnedRootPc == null ? '' : String(p.pinnedRootPc)
    chordWindowDraft.value = p.chordLockWindowCents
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
  const rootRaw = rootDraft.value
  const pinnedRootPc =
    rootRaw === '' ? null : Math.max(0, Math.min(11, Math.round(Number(rootRaw))))
  emit('patch', {
    a4Hz: followPipe.value ? 'followPitchPipe' : a4Draft.value,
    inputDeviceId: deviceDraft.value || null,
    chordLockEnabled: justTemperament.value && chordLockDraft.value,
    chordNatureId: natureDraft.value || null,
    pinnedRootPc: Number.isFinite(pinnedRootPc as number) ? pinnedRootPc : null,
    chordLockWindowCents: Math.max(1, Math.min(50, Math.round(chordWindowDraft.value))),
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

      <h3 class="section">Just chord targets</h3>
      <p v-if="!justTemperament" class="note">
        Requires Just temperament on the Tune panel. Equal temperament keeps piano-style targets
        only.
      </p>
      <template v-else>
        <div class="row switch-row">
          <span class="switch-copy">Retarget the Tune meter to just-intonation chord tones</span>
          <UiSwitch
            v-model="chordLockDraft"
            aria-label="Just chord targets"
          />
        </div>
        <label class="row">
          <span class="label">Nature</span>
          <select v-model="natureDraft" class="ctrl" :disabled="!chordLockDraft">
            <option value="">Auto (from spectrum)</option>
            <option v-for="n in natureOptions" :key="n.id" :value="n.id">
              {{ n.name }}{{ n.notation ? ` (${n.notation})` : '' }}
            </option>
          </select>
        </label>
        <label class="row">
          <span class="label">Root</span>
          <select v-model="rootDraft" class="ctrl" :disabled="!chordLockDraft">
            <option value="">Auto</option>
            <option v-for="(n, i) in PC_NAMES" :key="`root-${n}`" :value="String(i)">{{ n }}</option>
          </select>
        </label>
        <label class="row">
          <span class="label">Just chord window (±¢)</span>
          <input
            v-model.number="chordWindowDraft"
            class="ctrl"
            type="number"
            min="1"
            max="50"
            step="1"
            :disabled="!chordLockDraft"
          />
        </label>
        <p class="note">
          When on, the green “in tune” target follows barbershop just intervals for the chosen
          nature/root (for example a harmonic 7th sits ~31¢ flat of equal). Pin nature and root when
          FFT/Spec Assisted scoring asks for it; leave Auto to follow the live spectrum.
        </p>
      </template>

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
.section {
  margin: 0.35rem 0 0;
  font-size: 0.92rem;
  font-weight: 700;
  color: var(--text);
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
