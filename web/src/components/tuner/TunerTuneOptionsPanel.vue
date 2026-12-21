<script setup lang="ts">
import type { DigitalTunerPrefs, PitchRangeId } from '../../lib/preferences/digitalTuner'
import { PITCH_RANGE_PRESETS, pitchRangeMenuLabel } from '../../domain/tuner/pitchRange'
import UiSwitch from '../UiSwitch.vue'

const PC_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const

export type TuneTipId = 'temperament' | 'key' | 'justChord' | 'smoothing' | 'inTune' | null

defineProps<{
  prefs: DigitalTunerPrefs
  tuneRangeId: PitchRangeId
  justTemperament: boolean
  tipOpen: TuneTipId
}>()

const emit = defineEmits<{
  toggleOpen: []
  toggleTip: [id: Exclude<TuneTipId, null>, ev?: Event]
  displayChange: [ev: Event]
  rangeChange: [ev: Event]
  smoothInput: [ev: Event]
  windowInput: [ev: Event]
  temperamentChange: [ev: Event]
  keyPcChange: [ev: Event]
  chordLockChange: [on: boolean]
}>()
</script>

<template>
  <div class="tune-options" :class="{ open: prefs.tuneOptionsOpen }">
    <button
      type="button"
      class="tune-options-toggle"
      :aria-expanded="prefs.tuneOptionsOpen"
      aria-controls="tune-options-panel"
      @click="emit('toggleOpen')"
    >
      <span>Tune options</span>
      <span class="tune-options-chevron" aria-hidden="true">{{
        prefs.tuneOptionsOpen ? '▾' : '▸'
      }}</span>
    </button>
    <div
      v-show="prefs.tuneOptionsOpen"
      id="tune-options-panel"
      class="tune-chrome"
      role="group"
      aria-label="Tune options"
    >
      <label class="tune-ctrl">
        <span class="tune-ctrl-label">Display</span>
        <select
          class="tune-select"
          :value="prefs.tuneDisplay"
          @change="emit('displayChange', $event)"
        >
          <option value="needle">Meter</option>
          <option value="scope">Scope</option>
        </select>
      </label>
      <label class="tune-ctrl">
        <span class="tune-ctrl-label">Range</span>
        <select class="tune-select" :value="tuneRangeId" @change="emit('rangeChange', $event)">
          <option v-for="p in PITCH_RANGE_PRESETS" :key="p.id" :value="p.id">
            {{ pitchRangeMenuLabel(p) }}
          </option>
        </select>
      </label>
      <label class="tune-ctrl">
        <span class="tune-ctrl-label">
          <span class="tune-ctrl-title">
            Smoothing
            <span class="tune-tip" :class="{ open: tipOpen === 'smoothing' }">
              <button
                type="button"
                class="tune-tip-btn"
                aria-label="About smoothing"
                :aria-expanded="tipOpen === 'smoothing'"
                @click="emit('toggleTip', 'smoothing', $event)"
              >
                i
              </button>
              <span class="tune-tip-pop" role="tooltip">
                How long to average pitch for a steady center. Higher values calm vibrato;
                lower values track faster.
              </span>
            </span>
          </span>
          <span class="tune-ctrl-val">{{
            `${(prefs.pitchSmoothMs / 1000).toFixed(1)}s`
          }}</span>
        </span>
        <input
          class="tune-range"
          type="range"
          min="100"
          max="3000"
          step="100"
          :value="prefs.pitchSmoothMs"
          :aria-valuetext="`${(prefs.pitchSmoothMs / 1000).toFixed(1)} seconds`"
          @input="emit('smoothInput', $event)"
        />
      </label>
      <label class="tune-ctrl">
        <span class="tune-ctrl-label">
          <span class="tune-ctrl-title">
            In tune
            <span class="tune-tip" :class="{ open: tipOpen === 'inTune' }">
              <button
                type="button"
                class="tune-tip-btn"
                aria-label="About in-tune window"
                :aria-expanded="tipOpen === 'inTune'"
                @click="emit('toggleTip', 'inTune', $event)"
              >
                i
              </button>
              <span class="tune-tip-pop" role="tooltip">
                Green band width in cents. Yellow (“close”) automatically sits at twice this
                window.
              </span>
            </span>
          </span>
          <span class="tune-ctrl-val">±{{ prefs.inTuneWindowCents }}¢</span>
        </span>
        <input
          class="tune-range"
          type="range"
          min="1"
          max="40"
          step="1"
          :value="prefs.inTuneWindowCents"
          :aria-valuetext="`plus or minus ${prefs.inTuneWindowCents} cents`"
          @input="emit('windowInput', $event)"
        />
      </label>
      <label class="tune-ctrl">
        <span class="tune-ctrl-label">
          <span class="tune-ctrl-title">
            Temperament
            <span class="tune-tip" :class="{ open: tipOpen === 'temperament' }">
              <button
                type="button"
                class="tune-tip-btn"
                aria-label="About temperament"
                :aria-expanded="tipOpen === 'temperament'"
                @click="emit('toggleTip', 'temperament', $event)"
              >
                i
              </button>
              <span class="tune-tip-pop" role="tooltip">
                Equal: piano-style 12 equal steps. Just: key-centered pure thirds/fifths for
                ringing.
              </span>
            </span>
          </span>
        </span>
        <select
          class="tune-select"
          :value="prefs.keyGridTemperament"
          @change="emit('temperamentChange', $event)"
        >
          <option value="equal">Equal</option>
          <option value="justTriad">Just</option>
        </select>
      </label>
      <label v-if="justTemperament" class="tune-ctrl">
        <span class="tune-ctrl-label">
          <span class="tune-ctrl-title">
            Key
            <span class="tune-tip" :class="{ open: tipOpen === 'key' }">
              <button
                type="button"
                class="tune-tip-btn"
                aria-label="About key center"
                :aria-expanded="tipOpen === 'key'"
                @click="emit('toggleTip', 'key', $event)"
              >
                i
              </button>
              <span class="tune-tip-pop" role="tooltip">
                Tonic for Just temperament.
              </span>
            </span>
          </span>
        </span>
        <select
          class="tune-select"
          :value="prefs.keyPc"
          @change="emit('keyPcChange', $event)"
        >
          <option v-for="(n, i) in PC_NAMES" :key="`tune-key-${n}`" :value="i">{{ n }}</option>
        </select>
      </label>
      <div v-if="justTemperament" class="tune-ctrl tune-switch">
        <span class="tune-ctrl-label">
          <span class="tune-ctrl-title">
            Just chord targets
            <span class="tune-tip" :class="{ open: tipOpen === 'justChord' }">
              <button
                type="button"
                class="tune-tip-btn"
                aria-label="About just chord targets"
                :aria-expanded="tipOpen === 'justChord'"
                @click="emit('toggleTip', 'justChord', $event)"
              >
                i
              </button>
              <span class="tune-tip-pop" role="tooltip">
                With Just temperament, retargets the Tune meter to barbershop chord-tone
                intervals (for example a harmonic 7th ~31¢ flat of equal). Nature and root
                follow the live spectrum (Auto).
              </span>
            </span>
          </span>
        </span>
        <div
          class="tune-switch-row"
          @click="emit('chordLockChange', !prefs.chordLockEnabled)"
        >
          <span>{{ prefs.chordLockEnabled ? 'On' : 'Off' }}</span>
          <UiSwitch
            :model-value="prefs.chordLockEnabled"
            aria-label="Just chord targets"
            @click.stop
            @update:model-value="emit('chordLockChange', $event)"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tune-options {
  display: grid;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
  overflow: visible;
}
.tune-options-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  width: 100%;
  margin: 0;
  padding: 0.4rem 0.55rem;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 0.85rem;
  font-weight: 650;
  cursor: pointer;
  text-align: left;
}
.tune-options.open .tune-options-toggle {
  border-bottom: 1px solid var(--border);
  border-radius: 8px 8px 0 0;
}
.tune-options-toggle:hover {
  color: var(--accent-hover, var(--accent));
}
.tune-options-chevron {
  color: var(--muted);
  font-size: 0.9rem;
}
.tune-chrome {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.45rem 0.85rem;
  align-items: end;
  padding: 0.45rem 0.55rem;
  border: 0;
  border-radius: 0 0 8px 8px;
  background: transparent;
}
.tune-ctrl {
  display: grid;
  gap: 0.2rem;
  min-width: 0;
  font-size: 0.75rem;
  color: var(--muted);
  font-weight: 600;
}
.tune-ctrl.inert {
  opacity: 0.45;
}
.tune-ctrl-label {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  min-height: 1.15rem;
}
.tune-ctrl-title {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  min-width: 0;
}
.tune-ctrl-val {
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.tune-range {
  width: 100%;
  accent-color: var(--accent);
}
.tune-select {
  min-height: 36px;
  width: 100%;
  padding: 0.25rem 0.4rem;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
}
.tune-switch {
  align-content: stretch;
}
.tune-switch-row {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.55rem;
  min-height: 36px;
  padding: 0.2rem 0.45rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: color-mix(in srgb, var(--bg, var(--surface)) 70%, var(--border));
  cursor: pointer;
}
.tune-switch-row:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.tune-tip {
  position: relative;
  display: inline-flex;
  flex: 0 0 auto;
}
.tune-tip-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.15rem;
  height: 1.15rem;
  margin: 0;
  padding: 0;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--ink, var(--text)) 22%, var(--border));
  background: color-mix(in srgb, var(--surface) 88%, var(--border));
  color: var(--muted);
  font: inherit;
  font-size: 0.68rem;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
}
.tune-tip-btn:hover,
.tune-tip.open .tune-tip-btn {
  color: var(--accent-hover, var(--accent));
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
}
.tune-tip-pop {
  display: none;
  position: absolute;
  z-index: 30;
  top: calc(100% + 0.35rem);
  left: 0;
  width: min(16.5rem, 70vw);
  padding: 0.55rem 0.65rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.14);
  font-size: 0.78rem;
  font-weight: 500;
  line-height: 1.35;
  text-align: left;
  white-space: normal;
}
.tune-tip.open .tune-tip-pop {
  display: block;
}
.tune-chrome > :nth-child(3n) .tune-tip-pop {
  left: auto;
  right: 0;
}
@media (max-width: 720px) {
  .tune-chrome {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .tune-chrome > :nth-child(3n) .tune-tip-pop {
    left: 0;
    right: auto;
  }
  .tune-chrome > :nth-child(2n) .tune-tip-pop {
    left: auto;
    right: 0;
  }
}
@media (max-width: 420px) {
  .tune-chrome {
    grid-template-columns: minmax(0, 1fr);
  }
  .tune-chrome > :nth-child(2n) .tune-tip-pop {
    left: 0;
    right: auto;
  }
}
</style>
