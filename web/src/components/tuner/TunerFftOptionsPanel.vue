<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import {
  isMusicalScaleMode,
  type DigitalTunerPrefs,
} from '../../lib/preferences/digitalTuner'
import {
  customPitchRangeMenuLabel,
  PITCH_RANGE_PRESETS,
  pitchRangeMenuLabel,
} from '../../domain/tuner/pitchRange'
import { TUNER_SURFACE_LABELS } from '../../domain/tuner/surfaceLabels'
import UiSwitch from '../UiSwitch.vue'

const PC_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const

const props = defineProps<{
  prefs: DigitalTunerPrefs
  freqPreset: string
  editWindow: boolean
}>()

const emit = defineEmits<{
  'update:editWindow': [boolean]
  patch: [Partial<DigitalTunerPrefs>]
  setFreqPreset: [id: string]
  toggleOpen: []
}>()

const harmonicsTipOpen = ref(false)

function toggleHarmonicsTip(ev?: Event): void {
  ev?.preventDefault()
  ev?.stopPropagation()
  harmonicsTipOpen.value = !harmonicsTipOpen.value
}

function closeHarmonicsTip(): void {
  harmonicsTipOpen.value = false
}

function onHarmonicsTipDocPointer(ev: PointerEvent): void {
  if (!harmonicsTipOpen.value) return
  const t = ev.target
  if (t instanceof Element && t.closest('.analyze-tip')) return
  closeHarmonicsTip()
}

function onHarmonicsTipKeydown(ev: KeyboardEvent): void {
  if (ev.key !== 'Escape' || !harmonicsTipOpen.value) return
  closeHarmonicsTip()
  ev.preventDefault()
}

function onToggle(): void {
  closeHarmonicsTip()
  emit('toggleOpen')
}

onMounted(() => {
  document.addEventListener('pointerdown', onHarmonicsTipDocPointer, true)
  window.addEventListener('keydown', onHarmonicsTipKeydown)
})

onUnmounted(() => {
  document.removeEventListener('pointerdown', onHarmonicsTipDocPointer, true)
  window.removeEventListener('keydown', onHarmonicsTipKeydown)
})

defineExpose({ closeHarmonicsTip })
</script>

<template>
  <div class="analyze-options" :class="{ open: prefs.fftOptionsOpen }">
    <button
      type="button"
      class="analyze-options-toggle"
      :aria-expanded="prefs.fftOptionsOpen"
      aria-controls="fft-options-panel"
      @click="onToggle"
    >
      <span>FFT options</span>
      <span class="analyze-options-chevron" aria-hidden="true">{{
        prefs.fftOptionsOpen ? '▾' : '▸'
      }}</span>
    </button>
    <div
      v-show="prefs.fftOptionsOpen"
      id="fft-options-panel"
      class="controls"
      role="group"
      :aria-label="`${TUNER_SURFACE_LABELS.fft} options`"
    >
      <button
        type="button"
        class="btn edit-win"
        :class="{ on: editWindow }"
        :title="
          editWindow
            ? 'Done editing — press-hold to sound pitch under cursor'
            : 'Edit frequency window — drag to pan, scroll to zoom'
        "
        :aria-pressed="editWindow"
        @click="emit('update:editWindow', !editWindow)"
      >
        <span class="edit-win-sizer" aria-hidden="true">Edit window</span>
        <span class="edit-win-label">{{ editWindow ? 'Done' : 'Edit window' }}</span>
      </button>
      <label class="ctrl">
        <span>Window</span>
        <select :value="freqPreset" @change="emit('setFreqPreset', ($event.target as HTMLSelectElement).value)">
          <option v-for="p in PITCH_RANGE_PRESETS" :key="p.id" :value="p.id">
            {{ pitchRangeMenuLabel(p) }}
          </option>
          <option value="custom">
            {{ customPitchRangeMenuLabel(prefs.pitchFMinHz, prefs.pitchFMaxHz) }}
          </option>
        </select>
      </label>
      <label class="ctrl">
        <span>Resolution</span>
        <select
          :value="prefs.fftSize"
          @change="
            emit('patch', {
              fftSize: Number(($event.target as HTMLSelectElement).value),
            })
          "
        >
          <option :value="2048">2048</option>
          <option :value="4096">4096</option>
          <option :value="8192">8192</option>
          <option :value="16384">16384</option>
        </select>
      </label>
      <label class="ctrl">
        <span>Guides</span>
        <select
          :value="prefs.scaleMode"
          @change="
            emit('patch', {
              scaleMode: ($event.target as HTMLSelectElement).value as DigitalTunerPrefs['scaleMode'],
            })
          "
        >
          <option value="off">Off</option>
          <option value="hz">Hz</option>
          <option value="octaves">Octaves</option>
          <option value="chromatic">Chromatic</option>
          <option value="major">Major</option>
          <option value="minor">Minor</option>
        </select>
      </label>
      <label class="ctrl" :class="{ inert: !isMusicalScaleMode(prefs.scaleMode) }">
        <span>Root</span>
        <select
          :value="prefs.keyPc"
          :disabled="!isMusicalScaleMode(prefs.scaleMode)"
          @change="emit('patch', { keyPc: Number(($event.target as HTMLSelectElement).value) })"
        >
          <option v-for="(n, i) in PC_NAMES" :key="`fft-root-${n}`" :value="i">{{ n }}</option>
        </select>
      </label>
      <div
        class="check"
        :class="{
          inert: !isMusicalScaleMode(prefs.scaleMode),
          on: prefs.fftGuideLines,
        }"
        @click="
          isMusicalScaleMode(prefs.scaleMode) &&
            emit('patch', { fftGuideLines: !prefs.fftGuideLines })
        "
      >
        <span class="analyze-check-label">Guide lines</span>
        <UiSwitch
          :model-value="prefs.fftGuideLines"
          :disabled="!isMusicalScaleMode(prefs.scaleMode)"
          aria-label="Guide lines"
          @click.stop
          @update:model-value="emit('patch', { fftGuideLines: $event })"
        />
      </div>
      <div
        class="check"
        :class="{ on: prefs.fftSmoothing }"
        @click="emit('patch', { fftSmoothing: !prefs.fftSmoothing })"
      >
        <span class="analyze-check-label">Smooth bars</span>
        <UiSwitch
          :model-value="prefs.fftSmoothing"
          aria-label="Smooth bars"
          @click.stop
          @update:model-value="emit('patch', { fftSmoothing: $event })"
        />
      </div>
      <div
        class="check"
        :class="{ on: prefs.fftPeakHold }"
        @click="emit('patch', { fftPeakHold: !prefs.fftPeakHold })"
      >
        <span class="analyze-check-label">Peak hold</span>
        <UiSwitch
          :model-value="prefs.fftPeakHold"
          aria-label="Peak hold"
          @click.stop
          @update:model-value="emit('patch', { fftPeakHold: $event })"
        />
      </div>
      <div
        class="check"
        :class="{ on: prefs.fftHarmonicsOverlay }"
        @click="emit('patch', { fftHarmonicsOverlay: !prefs.fftHarmonicsOverlay })"
      >
        <span class="analyze-check-label">
          Harmonic markers
          <span class="analyze-tip align-end" :class="{ open: harmonicsTipOpen }">
            <button
              type="button"
              class="analyze-tip-btn"
              aria-label="About harmonic markers"
              :aria-expanded="harmonicsTipOpen"
              @click="toggleHarmonicsTip($event)"
            >
              i
            </button>
            <span class="analyze-tip-pop" role="tooltip">
              Draws 1×, 2×, 3×… markers on integer multiples of the strongest peak’s frequency.
              Use it to check whether energy at higher frequencies is overtones of that note
              versus separate pitches.
            </span>
          </span>
        </span>
        <UiSwitch
          :model-value="prefs.fftHarmonicsOverlay"
          aria-label="Harmonic markers"
          @click.stop
          @update:model-value="emit('patch', { fftHarmonicsOverlay: $event })"
        />
      </div>
    </div>
  </div>
</template>

<style src="./analyze-options.css"></style>
<style scoped>
.controls {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem 0.75rem;
  align-items: end;
  padding: 0.45rem 0.55rem;
  border: 0;
  border-radius: 0 0 8px 8px;
  background: transparent;
  min-height: 3.6rem;
}
.ctrl {
  display: grid;
  gap: 0.2rem;
  font-size: 0.75rem;
  color: var(--muted);
  font-weight: 600;
}
.ctrl.inert {
  opacity: 0.45;
}
.ctrl select {
  min-height: 36px;
  padding: 0.25rem 0.4rem;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
}
.ctrl select:disabled {
  cursor: default;
}
.check {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.55rem;
  min-height: 36px;
  min-width: 9.75rem;
  padding: 0.2rem 0.45rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: color-mix(in srgb, var(--bg, var(--surface)) 70%, var(--border));
  cursor: pointer;
}
.check.inert {
  opacity: 0.45;
  cursor: default;
}
.check.on {
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
}
.btn {
  min-height: 40px;
  padding: 0.35rem 0.75rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  font: inherit;
  cursor: pointer;
}
.btn:disabled {
  opacity: 0.45;
  cursor: default;
}
.btn.on {
  border-color: var(--accent);
  color: var(--accent);
}
.edit-win {
  display: inline-grid;
  place-items: center;
}
.edit-win-sizer,
.edit-win-label {
  grid-area: 1 / 1;
  white-space: nowrap;
}
.edit-win-sizer {
  visibility: hidden;
}
</style>
