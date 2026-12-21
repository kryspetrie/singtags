<script setup lang="ts">
import {
  isMusicalScaleMode,
  type DigitalTunerPrefs,
  type SpectrogramResolution,
  type SpectrogramScrollSpeed,
} from '../../lib/preferences/digitalTuner'
import type { SpectrogramFreqScale } from '../../audio/tuner/spectrogramRing'
import {
  SPECTROGRAM_COLORMAPS,
  type SpectrogramColormap,
} from '../../audio/tuner/spectrogramColormap'
import {
  customPitchRangeMenuLabel,
  PITCH_RANGE_PRESETS,
  pitchRangeMenuLabel,
} from '../../domain/tuner/pitchRange'
import { TUNER_SURFACE_LABELS } from '../../domain/tuner/surfaceLabels'
import UiSwitch from '../UiSwitch.vue'

const PC_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const

defineProps<{
  prefs: DigitalTunerPrefs
  freqPreset: string
  editWindow: boolean
}>()

const emit = defineEmits<{
  'update:editWindow': [boolean]
  patch: [Partial<DigitalTunerPrefs>]
  clear: []
  setFreqPreset: [id: string]
  setScale: [scale: SpectrogramFreqScale]
  setResolution: [res: SpectrogramResolution]
  setScrollSpeed: [speed: SpectrogramScrollSpeed]
  setColormap: [map: SpectrogramColormap]
  setGuideLines: [on: boolean]
  setTracks: [on: boolean]
  toggleOpen: []
}>()
</script>

<template>
  <div class="analyze-options" :class="{ open: prefs.specOptionsOpen }">
    <button
      type="button"
      class="analyze-options-toggle"
      :aria-expanded="prefs.specOptionsOpen"
      aria-controls="spec-options-panel"
      @click="emit('toggleOpen')"
    >
      <span>Spectrogram options</span>
      <span class="analyze-options-chevron" aria-hidden="true">{{
        prefs.specOptionsOpen ? '▾' : '▸'
      }}</span>
    </button>
    <div
      v-show="prefs.specOptionsOpen"
      id="spec-options-panel"
      class="controls"
      role="group"
      :aria-label="`${TUNER_SURFACE_LABELS.spectrogram} options`"
    >
      <button
        type="button"
        class="btn edit-win"
        :class="{ on: editWindow }"
        :title="
          editWindow
            ? 'Done editing — move to read note + Hz'
            : 'Edit frequency window — drag to pan, scroll to zoom'
        "
        :aria-pressed="editWindow"
        @click="emit('update:editWindow', !editWindow)"
      >
        <span class="edit-win-sizer" aria-hidden="true">Edit window</span>
        <span class="edit-win-label">{{ editWindow ? 'Done' : 'Edit window' }}</span>
      </button>
      <button type="button" class="btn" @click="emit('clear')">Clear</button>
      <label class="ctrl">
        <span>Freq axis</span>
        <select
          :value="prefs.specFreqScale"
          @change="emit('setScale', ($event.target as HTMLSelectElement).value as SpectrogramFreqScale)"
        >
          <option value="log">Log</option>
          <option value="linear">Linear</option>
        </select>
      </label>
      <label class="ctrl">
        <span>Window</span>
        <select :value="freqPreset" @change="emit('setFreqPreset', ($event.target as HTMLSelectElement).value)">
          <option v-for="p in PITCH_RANGE_PRESETS" :key="p.id" :value="p.id">
            {{ pitchRangeMenuLabel(p) }}
          </option>
          <option value="custom">
            {{ customPitchRangeMenuLabel(prefs.specFMinHz, prefs.specFMaxHz) }}
          </option>
        </select>
      </label>
      <label class="ctrl">
        <span>Resolution</span>
        <select
          :value="prefs.specResolution"
          @change="emit('setResolution', ($event.target as HTMLSelectElement).value as SpectrogramResolution)"
        >
          <option value="coarse">Coarse</option>
          <option value="medium">Medium</option>
          <option value="fine">Fine</option>
          <option value="ultra">Ultra</option>
        </select>
      </label>
      <label class="ctrl">
        <span>Scroll</span>
        <select
          :value="prefs.specScrollSpeed"
          @change="
            emit('setScrollSpeed', ($event.target as HTMLSelectElement).value as SpectrogramScrollSpeed)
          "
        >
          <option value="slow">Slow</option>
          <option value="medium">Medium</option>
          <option value="fast">Fast</option>
        </select>
      </label>
      <label class="ctrl">
        <span>Color</span>
        <select
          :value="prefs.specColormap"
          @change="emit('setColormap', ($event.target as HTMLSelectElement).value as SpectrogramColormap)"
        >
          <option v-for="m in SPECTROGRAM_COLORMAPS" :key="m.id" :value="m.id">{{ m.label }}</option>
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
          <option v-for="(n, i) in PC_NAMES" :key="`root-${n}`" :value="i">{{ n }}</option>
        </select>
      </label>
      <div
        class="check"
        :class="{
          inert: !isMusicalScaleMode(prefs.scaleMode),
          on: prefs.specGuideLines,
        }"
        @click="isMusicalScaleMode(prefs.scaleMode) && emit('setGuideLines', !prefs.specGuideLines)"
      >
        <span class="analyze-check-label">Guide lines</span>
        <UiSwitch
          :model-value="prefs.specGuideLines"
          :disabled="!isMusicalScaleMode(prefs.scaleMode)"
          aria-label="Guide lines"
          @click.stop
          @update:model-value="emit('setGuideLines', $event)"
        />
      </div>
      <div
        class="check"
        :class="{ on: prefs.specShowTracks }"
        @click="emit('setTracks', !prefs.specShowTracks)"
      >
        <span class="analyze-check-label">Pitch detection</span>
        <UiSwitch
          :model-value="prefs.specShowTracks"
          aria-label="Pitch detection"
          @click.stop
          @update:model-value="emit('setTracks', $event)"
        />
      </div>
    </div>
  </div>
</template>

<style src="./analyze-options.css"></style>
<style scoped>
.btn {
  min-height: 40px;
  padding: 0.35rem 0.75rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  font: inherit;
  cursor: pointer;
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
.controls {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem 0.65rem;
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
</style>
