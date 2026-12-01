/**
 * 10-foot / Rehearsal — same Tune · FFT · Spectrogram surfaces as Detail, larger.
 * Interaction (cursor, hold-to-hear, Hear stack) stays live; ✕ exits fullscreen.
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
import {
  TUNER_SURFACE_LABELS,
  TUNER_SURFACE_TAB_LABELS,
} from '../../domain/tuner/surfaceLabels'
import TunerFftView from './TunerFftView.vue'
import TunerSpectrogramView from './TunerSpectrogramView.vue'
import TunerOscilloscopeView from './TunerOscilloscopeView.vue'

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
  oscHop: Float32Array | null
  oscSampleRate: number
  oscPaused: boolean
  /** Drop behind Export / Settings sheets while they are open. */
  sheetOpen?: boolean
}>()

const emit = defineEmits<{
  exit: []
  setSurface: [DigitalTunerPrefs['analyzeSurface']]
  toggleFreeze: []
  clearSpec: []
  patch: [Partial<DigitalTunerPrefs>]
  resetSession: []
  holdPeakStart: [hz: number[]]
  holdPeakMove: [hz: number]
  holdPeakEnd: []
  openExport: []
}>()

const showFreeze = computed(
  () =>
    props.surface === 'fft' ||
    props.surface === 'spectrogram' ||
    props.surface === 'oscilloscope',
)
const frozen = computed(() => {
  if (props.surface === 'spectrogram') return props.specPaused
  if (props.surface === 'fft') return props.fftPaused
  if (props.surface === 'oscilloscope') return props.oscPaused
  return false
})

const TABS = [
  {
    id: 'hidden' as const,
    label: TUNER_SURFACE_TAB_LABELS.hidden,
    title: TUNER_SURFACE_LABELS.hidden,
  },
  {
    id: 'fft' as const,
    label: TUNER_SURFACE_TAB_LABELS.fft,
    title: TUNER_SURFACE_LABELS.fft,
  },
  {
    id: 'spectrogram' as const,
    label: TUNER_SURFACE_TAB_LABELS.spectrogram,
    title: TUNER_SURFACE_LABELS.spectrogram,
  },
  {
    id: 'oscilloscope' as const,
    label: TUNER_SURFACE_TAB_LABELS.oscilloscope,
    title: TUNER_SURFACE_LABELS.oscilloscope,
  },
]

const closeBtnRef = ref<HTMLButtonElement | null>(null)
let priorFocus: HTMLElement | null = null

function exit(): void {
  emit('exit')
}

function onOverlayKeydown(ev: KeyboardEvent): void {
  if (ev.key === 'Escape') {
    ev.preventDefault()
    ev.stopPropagation()
    exit()
  }
}

onMounted(() => {
  const active = document.activeElement
  priorFocus = active instanceof HTMLElement ? active : null
  void acquireWakeLock('tuner')
  window.addEventListener('keydown', onOverlayKeydown, true)
  void nextTick(() => closeBtnRef.value?.focus())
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
  <div
    class="glance"
    :class="{ behind: sheetOpen }"
    role="dialog"
    aria-modal="true"
    aria-label="Tuner 10-foot view"
  >
    <!-- Always-on exit — fixed so tabs / Freeze never crowd it off-screen. -->
    <button
      ref="closeBtnRef"
      type="button"
      class="exit"
      title="Close 10-foot view (Esc)"
      aria-label="Close 10-foot view"
      @click="exit"
    >
      <span class="exit-x" aria-hidden="true">✕</span>
      <span class="exit-label">Close</span>
    </button>

    <header class="bar">
      <div class="tabs" role="tablist" aria-label="Tuner surface">
        <button
          v-for="t in TABS"
          :key="t.id"
          type="button"
          role="tab"
          class="tab"
          :class="{ on: surface === t.id }"
          :title="t.title"
          :aria-label="t.title"
          :aria-selected="surface === t.id"
          @click="emit('setSurface', t.id)"
        >
          {{ t.label }}
        </button>
      </div>
      <div class="bar-end">
        <button
          type="button"
          class="tool"
          title="Export PNG, CSV, or JSON"
          @click="emit('openExport')"
        >
          Export
        </button>
        <button
          v-if="showFreeze"
          type="button"
          class="tool"
          :class="{ on: frozen }"
          :title="frozen ? 'Resume Analyze display' : 'Freeze Analyze display'"
          @click="emit('toggleFreeze')"
        >
          {{ frozen ? 'Frozen' : 'Freeze' }}
        </button>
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
        @hold-peak-start="emit('holdPeakStart', $event)"
        @hold-peak-move="emit('holdPeakMove', $event)"
        @hold-peak-end="emit('holdPeakEnd')"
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
        @hold-peak-start="emit('holdPeakStart', $event)"
        @hold-peak-move="emit('holdPeakMove', $event)"
        @hold-peak-end="emit('holdPeakEnd')"
      />

      <TunerOscilloscopeView
        v-else-if="surface === 'oscilloscope'"
        glance
        :hop="oscHop"
        :sample-rate="oscSampleRate"
        :paused="oscPaused"
        :prefs="prefs"
        :a4-hz="a4Hz"
        :hz="hz"
        :clarity="clarity"
        :window-cents="windowCents"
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
.glance.behind {
  z-index: 40;
  pointer-events: none;
}
@supports (height: 100svh) {
  .glance {
    height: 100svh;
    max-height: 100svh;
  }
}

.exit {
  position: absolute;
  top: calc(0.45rem + env(safe-area-inset-top));
  right: calc(0.55rem + env(safe-area-inset-right));
  z-index: 5;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  min-height: 48px;
  min-width: 48px;
  padding: 0.4rem 0.85rem;
  border-radius: 12px;
  border: 2px solid var(--accent);
  background: var(--accent);
  color: var(--on-accent);
  font: inherit;
  font-weight: 800;
  font-size: 1.05rem;
  line-height: 1;
  cursor: pointer;
  box-shadow: 0 2px 10px color-mix(in srgb, #000 28%, transparent);
}
.exit-x {
  font-size: 1.2rem;
  font-weight: 500;
}
.exit:hover,
.exit:focus-visible {
  background: var(--accent-hover, var(--accent));
  border-color: var(--accent-hover, var(--accent));
  outline: 2px solid var(--on-accent);
  outline-offset: 2px;
}

.bar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.5rem;
  /* Leave room for the fixed Close control. */
  padding: 0.55rem 7.5rem 0.55rem 0.75rem;
  border-bottom: 1px solid color-mix(in srgb, var(--text) 14%, transparent);
  background: color-mix(in srgb, var(--surface) 92%, transparent);
  backdrop-filter: blur(10px);
}
.bar-end {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  justify-self: end;
}
.tool {
  min-height: 44px;
  min-width: 4.75rem;
  padding: 0.35rem 0.75rem;
  border-radius: 12px;
  border: 2px solid color-mix(in srgb, var(--text) 28%, transparent);
  background: color-mix(in srgb, var(--surface) 88%, transparent);
  color: var(--text);
  font: inherit;
  font-weight: 750;
  font-size: 1rem;
  cursor: pointer;
}
.tool.on {
  border-color: var(--accent);
  color: var(--accent);
}
.tabs {
  display: flex;
  flex-wrap: nowrap;
  justify-content: flex-start;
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
.body :deep(.spec),
.body :deep(.osc) {
  min-height: 0;
  height: 100%;
}

@media (max-width: 520px) {
  .exit-label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }
  .exit {
    padding: 0;
    width: 48px;
  }
  .bar {
    padding-right: 4rem;
  }
}

@media (max-height: 520px) {
  .bar {
    padding: 0.28rem 4.5rem 0.28rem 0.45rem;
  }
  .exit {
    min-height: 40px;
    min-width: 40px;
    font-size: 0.95rem;
  }
  .tool {
    min-height: 40px;
    font-size: 0.95rem;
  }
  .body {
    padding: 0.35rem 0.5rem 0.5rem;
    gap: 0.4rem;
  }
}
</style>
