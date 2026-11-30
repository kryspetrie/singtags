/**
 * 10-foot / Rehearsal — same Tune · FFT · Spec surfaces as Detail, larger, no control chrome.
 */
<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import type { ChordStackScore } from '../../domain/tuner/chordStack'
import type { FftSpectrumView } from '../../audio/tuner/fftPeaks'
import type { SpectrogramRing } from '../../audio/tuner/spectrogramRing'
import type { SpectrogramTrack } from '../../audio/tuner/spectrogramTracks'
import type { PitchHistoryPoint } from '../../composables/useTunerSessionStats'
import type { DigitalTunerPrefs } from '../../lib/preferences/digitalTuner'
import { acquireWakeLock, releaseWakeLock } from '../../lib/wakeLock'
import TunerStageCanvas from './TunerStageCanvas.vue'
import TunerSessionStrip from './TunerSessionStrip.vue'
import TunerFftView from './TunerFftView.vue'
import TunerSpectrogramView from './TunerSpectrogramView.vue'

const props = defineProps<{
  surface: DigitalTunerPrefs['analyzeSurface']
  cents: number | null
  inTune: boolean
  clarity: number
  displayMidi: number | null
  hz: number | null
  keyPc: number
  legend: string
  statusWord: string
  level: number
  tuneMode: 'needle' | 'strobe' | 'scope'
  strobeStyle: DigitalTunerPrefs['strobeStyle']
  holdProgress: number
  windowCents: number
  moodMehCents: number
  sessionStripEnabled: boolean
  history: PitchHistoryPoint[]
  hasVoice: boolean
  score: ChordStackScore | null
  chordStatusLabel: string | null
  spectrum: FftSpectrumView | null
  fftPaused: boolean
  prefs: DigitalTunerPrefs
  a4Hz: number
  specRing: SpectrogramRing
  specTracks: SpectrogramTrack[]
  specPaintGen: number
  specPaused: boolean
}>()

const emit = defineEmits<{
  exit: []
  setSurface: [DigitalTunerPrefs['analyzeSurface']]
  toggleFreeze: []
  clearSpec: []
  patch: [Partial<DigitalTunerPrefs>]
  resetSession: []
}>()

const showFreeze = computed(
  () => props.surface === 'fft' || props.surface === 'spectrogram',
)
const frozen = computed(() =>
  props.surface === 'spectrogram' ? props.specPaused : props.surface === 'fft' ? props.fftPaused : false,
)

const TABS = [
  { id: 'hidden' as const, label: 'Tune' },
  { id: 'fft' as const, label: 'FFT' },
  { id: 'spectrogram' as const, label: 'Spec' },
]

const exitBtnRef = ref<HTMLButtonElement | null>(null)
let priorFocus: HTMLElement | null = null

function onOverlayKeydown(ev: KeyboardEvent): void {
  if (ev.key === 'Escape') {
    ev.preventDefault()
    ev.stopPropagation()
    emit('exit')
  }
}

onMounted(() => {
  const active = document.activeElement
  priorFocus = active instanceof HTMLElement ? active : null
  void acquireWakeLock('tuner')
  window.addEventListener('keydown', onOverlayKeydown, true)
  void nextTick(() => exitBtnRef.value?.focus())
})

onUnmounted(() => {
  window.removeEventListener('keydown', onOverlayKeydown, true)
  void releaseWakeLock('tuner')
  if (priorFocus && document.contains(priorFocus)) {
    priorFocus.focus()
  }
  priorFocus = null
})
</script>

<template>
  <div class="glance" role="dialog" aria-modal="true" aria-label="Tuner 10-foot view">
    <header class="bar">
      <button
        ref="exitBtnRef"
        type="button"
        class="exit"
        title="Back to normal tuner (Esc)"
        @click="emit('exit')"
      >
        ← Exit 10-ft
      </button>
      <div class="tabs" role="tablist" aria-label="Tuner surface">
        <button
          v-for="t in TABS"
          :key="t.id"
          type="button"
          role="tab"
          class="tab"
          :class="{ on: surface === t.id }"
          :aria-selected="surface === t.id"
          @click="emit('setSurface', t.id)"
        >
          {{ t.label }}
        </button>
      </div>
      <div class="bar-end">
        <button
          v-if="showFreeze"
          type="button"
          class="freeze"
          :class="{ on: frozen }"
          :title="frozen ? 'Resume Analyze display' : 'Freeze Analyze display'"
          @click="emit('toggleFreeze')"
        >
          {{ frozen ? 'Frozen' : 'Freeze' }}
        </button>
        <button type="button" class="exit exit-secondary" @click="emit('exit')">Esc</button>
      </div>
    </header>

    <div class="body">
      <template v-if="surface === 'hidden'">
        <TunerStageCanvas
          glance
          :cents="cents"
          :in-tune="inTune"
          :clarity="clarity"
          :display-midi="displayMidi"
          :hz="hz"
          :key-pc="keyPc"
          :legend="legend"
          :status-word="statusWord"
          :level="level"
          :mode="tuneMode"
          :strobe-style="strobeStyle"
          :hold-progress="holdProgress"
          :active="true"
          :window-cents="windowCents"
          :mood-meh-cents="moodMehCents"
        />
        <TunerSessionStrip
          v-if="sessionStripEnabled"
          class="session"
          :history="history"
          :has-voice="hasVoice"
          :hold-progress="holdProgress"
          :window-cents="windowCents"
          :mood-meh-cents="moodMehCents"
          @reset="emit('resetSession')"
        />
      </template>

      <TunerFftView
        v-else-if="surface === 'fft'"
        glance
        :spectrum="spectrum"
        :paused="fftPaused"
        :prefs="prefs"
        :a4-hz="a4Hz"
        :window-cents="windowCents"
        :chord-score="score"
        :chord-status-label="chordStatusLabel"
        @patch="emit('patch', $event)"
      />

      <TunerSpectrogramView
        v-else-if="surface === 'spectrogram'"
        glance
        :ring="specRing"
        :tracks="specTracks"
        :paint-gen="specPaintGen"
        :paused="specPaused"
        :prefs="prefs"
        :a4-hz="a4Hz"
        :window-cents="windowCents"
        :chord-score="score"
        :chord-status-label="chordStatusLabel"
        @clear="emit('clearSpec')"
        @patch="emit('patch', $event)"
      />
    </div>
  </div>
</template>

<style scoped>
.glance {
  position: fixed;
  inset: 0;
  z-index: 400;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  width: 100%;
  height: 100dvh;
  max-height: 100dvh;
  overflow: hidden;
  box-sizing: border-box;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
    env(safe-area-inset-left);
  color: var(--text);
  background: var(--bg);
}
@supports (height: 100svh) {
  .glance {
    height: 100svh;
    max-height: 100svh;
  }
}

.bar {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.5rem;
  padding: 0.55rem 0.75rem;
  border-bottom: 1px solid color-mix(in srgb, var(--text) 14%, transparent);
  background: color-mix(in srgb, var(--surface) 92%, transparent);
  backdrop-filter: blur(10px);
}
.exit {
  min-height: 52px;
  min-width: 7.5rem;
  padding: 0.45rem 1rem;
  border-radius: 12px;
  border: 2px solid var(--accent);
  background: var(--accent);
  color: var(--on-accent);
  font: inherit;
  font-weight: 800;
  font-size: 1.05rem;
  cursor: pointer;
  box-shadow: 0 2px 0 color-mix(in srgb, var(--accent-hover, var(--accent)) 55%, transparent);
}
.exit:hover,
.exit:focus-visible {
  background: var(--accent-hover, var(--accent));
  border-color: var(--accent-hover, var(--accent));
}
.bar-end {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}
.freeze {
  min-height: 44px;
  min-width: 4.75rem;
  padding: 0.35rem 0.75rem;
  border-radius: 10px;
  border: 2px solid color-mix(in srgb, var(--text) 28%, transparent);
  background: color-mix(in srgb, var(--surface) 88%, transparent);
  color: var(--text);
  font: inherit;
  font-weight: 750;
  font-size: 0.95rem;
  cursor: pointer;
}
.freeze.on {
  border-color: var(--accent);
  color: var(--accent);
}
.exit-secondary {
  min-width: 3.5rem;
  border-color: color-mix(in srgb, var(--text) 35%, transparent);
  background: color-mix(in srgb, var(--surface) 88%, transparent);
  color: var(--text);
  font-size: 0.9rem;
  font-weight: 700;
  box-shadow: none;
}
.exit-secondary:hover,
.exit-secondary:focus-visible {
  background: var(--surface);
  border-color: var(--text);
}
.tabs {
  display: flex;
  flex-wrap: nowrap;
  justify-content: center;
  gap: 0.3rem;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}
.tabs::-webkit-scrollbar {
  display: none;
}
.tab {
  flex: 0 0 auto;
  min-height: 44px;
  padding: 0.3rem 0.75rem;
  border-radius: 10px;
  border: 2px solid color-mix(in srgb, var(--text) 22%, transparent);
  background: transparent;
  color: var(--text);
  font: inherit;
  font-weight: 700;
  font-size: 0.95rem;
  cursor: pointer;
}
.tab.on {
  background: var(--text);
  color: var(--bg);
  border-color: var(--text);
}

.body {
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  gap: 0.65rem;
  min-height: 0;
  padding: 0.65rem 0.85rem 0.85rem;
  width: min(72rem, 100%);
  max-width: 100%;
  margin: 0 auto;
  box-sizing: border-box;
  overflow: auto;
}
.body:has(.session) {
  grid-template-rows: minmax(0, 1.35fr) auto;
}
.session {
  min-height: 0;
}
.body :deep(.fft),
.body :deep(.spec) {
  min-height: 0;
  height: 100%;
}

@media (max-width: 640px) and (orientation: portrait) {
  .bar {
    grid-template-columns: auto minmax(0, 1fr);
  }
  .exit-secondary {
    display: none;
  }
}

@media (max-height: 520px) {
  .bar {
    padding: 0.28rem 0.45rem;
  }
  .exit {
    min-height: 40px;
    min-width: 5.5rem;
    padding: 0.25rem 0.65rem;
    font-size: 0.9rem;
  }
  .body {
    padding: 0.35rem 0.5rem 0.5rem;
    gap: 0.4rem;
  }
}
</style>
