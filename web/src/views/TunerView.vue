<script setup lang="ts">
/**
 * Digital Tuner shell — Tune | FFT | Spectrogram | Oscilloscope.
 */
import TunerStageCanvas from '../components/tuner/TunerStageCanvas.vue'
import TunerTuneOptionsPanel from '../components/tuner/TunerTuneOptionsPanel.vue'
import { useTunerView } from '../composables/useTunerView'

const tv = useTunerView()
const {
  TunerFftView,
  TunerSpectrogramView,
  TunerOscilloscopeView,
  TunerSessionStrip,
  TunerSettingsSheet,
  TunerExportSheet,
  TunerGlanceOverlay,
  mode,
  settingsOpen,
  exportOpen,
  glanceOpen,
  enterGlance,
  exitGlance,
  analyzeFrozen,
  analyzeCanFreeze,
  toggleFreeze,
  ensureListening,
  capture,
  MODE_TABS,
  surface,
  setSurface,
  tunerPrefs,
  onTuneOptionsToggle,
  tuneTipOpen,
  toggleTuneTip,
  onTuneDisplayChange,
  tuneRangeId,
  onTuneRangeChange,
  onTuneSmoothInput,
  onTuneWindowInput,
  onTuneTemperamentChange,
  justTemperament,
  onTuneKeyPcChange,
  onTuneChordLockChange,
  meterCents,
  inTune,
  live,
  legend,
  legendShort,
  tuneStatusWord,
  tuneStageMode,
  sessionStats,
  windowCents,
  fftSpectrum,
  fftPaused,
  a4Hz,
  spectrumChordScore,
  spectrumChordStatus,
  onFftPlayPeak,
  onFftHoldStart,
  onFftHoldMove,
  onFftHoldEnd,
  onFftAudition,
  onSettingsPatch,
  specRing,
  specTracks,
  specPaintGen,
  specPaused,
  clearSpectrogram,
  oscHop,
  oscSampleRate,
  oscPaused,
  onExport,
} = tv
</script>

<template>
  <section class="tuner" :data-layout="mode" @pointerdown="ensureListening">
    <header class="toolbar">
      <div class="title-row">
        <h1 class="title">Digital Tuner</h1>
        <div class="title-actions">
          <button type="button" class="btn icon" title="Settings" @click="settingsOpen = true">
            Settings
          </button>
          <button
            type="button"
            class="btn icon"
            title="10-foot / Rehearsal fullscreen"
            @click="enterGlance"
          >
            10-foot
          </button>
          <button
            type="button"
            class="btn icon freeze-btn"
            :class="{ on: analyzeFrozen }"
            :disabled="!analyzeCanFreeze"
            :title="
              analyzeCanFreeze
                ? analyzeFrozen
                  ? 'Resume Analyze display'
                  : 'Freeze Analyze display'
                : 'Freeze is for FFT, Spectrogram, and Oscilloscope'
            "
            @click="toggleFreeze"
          >
            <span class="freeze-sizer" aria-hidden="true">Frozen</span>
            <span class="freeze-label">{{ analyzeFrozen ? 'Frozen' : 'Freeze' }}</span>
          </button>
          <button
            type="button"
            class="btn icon"
            title="Export PNG, CSV, or JSON"
            @click="exportOpen = true"
          >
            Export
          </button>
        </div>
      </div>
      <p class="privacy">
        On-device only — mic audio never leaves this browser. Analysis clears when you leave.
      </p>
      <div class="mode-tabs" role="tablist" aria-label="Tuner mode">
        <button
          v-for="m in MODE_TABS"
          :id="`tuner-tab-${m.id}`"
          :key="m.id"
          type="button"
          role="tab"
          class="mode-tab"
          :class="{ on: surface === m.id }"
          :title="m.title"
          :aria-label="m.title"
          :aria-selected="surface === m.id"
          @click="setSurface(m.id)"
        >
          {{ m.label }}
        </button>
      </div>
    </header>

    <p v-if="capture.errorMessage.value" class="err" role="alert">
      {{ capture.errorMessage.value }}
      <button type="button" class="btn link" @click="ensureListening">Retry</button>
    </p>

    <div v-if="!glanceOpen" class="tuner-body">
      <template v-if="surface === 'hidden'">
        <TunerTuneOptionsPanel
          :prefs="tunerPrefs"
          :tune-range-id="tuneRangeId"
          :just-temperament="justTemperament"
          :tip-open="tuneTipOpen"
          @toggle-open="onTuneOptionsToggle"
          @toggle-tip="toggleTuneTip"
          @display-change="onTuneDisplayChange"
          @range-change="onTuneRangeChange"
          @smooth-input="onTuneSmoothInput"
          @window-input="onTuneWindowInput"
          @temperament-change="onTuneTemperamentChange"
          @key-pc-change="onTuneKeyPcChange"
          @chord-lock-change="onTuneChordLockChange"
        />
        <TunerStageCanvas
          :cents="meterCents"
          :in-tune="inTune"
          :clarity="live.clarity"
          :display-midi="live.displayMidi"
          :hz="live.hz"
          :key-pc="tunerPrefs.keyPc"
          :legend="mode === 'narrow-landscape' ? legendShort : legend"
          :status-word="tuneStatusWord"
          :level="capture.reading.value.level"
          :mode="tuneStageMode"
          :hold-progress="sessionStats.holdProgress.value"
          :active="capture.running.value"
          :window-cents="windowCents"
          :mood-meh-cents="tunerPrefs.moodMehCents"
        />
      </template>

      <TunerFftView
        v-else-if="surface === 'fft'"
        :spectrum="fftSpectrum"
        :paused="fftPaused"
        :prefs="tunerPrefs"
        :a4-hz="a4Hz"
        :window-cents="windowCents"
        :chord-score="spectrumChordScore"
        :chord-status-label="spectrumChordStatus"
        @play-peak="onFftPlayPeak"
        @hold-peak-start="onFftHoldStart"
        @hold-peak-move="onFftHoldMove"
        @hold-peak-end="onFftHoldEnd"
        @audition-selected="onFftAudition"
        @patch="onSettingsPatch"
      />

      <TunerSpectrogramView
        v-else-if="surface === 'spectrogram'"
        :ring="specRing"
        :tracks="specTracks"
        :paint-gen="specPaintGen"
        :paused="specPaused"
        :prefs="tunerPrefs"
        :a4-hz="a4Hz"
        :window-cents="windowCents"
        :chord-score="spectrumChordScore"
        :chord-status-label="spectrumChordStatus"
        @clear="clearSpectrogram"
        @patch="onSettingsPatch"
        @hold-peak-start="onFftHoldStart"
        @hold-peak-move="onFftHoldMove"
        @hold-peak-end="onFftHoldEnd"
      />

      <TunerOscilloscopeView
        v-else-if="surface === 'oscilloscope'"
        :hop="oscHop"
        :sample-rate="oscSampleRate"
        :paused="oscPaused"
        :prefs="tunerPrefs"
        :a4-hz="a4Hz"
        :hz="live.hz"
        :clarity="live.clarity"
        :window-cents="windowCents"
        @patch="onSettingsPatch"
      />

      <TunerSessionStrip
        v-if="surface === 'hidden'"
        :history="sessionStats.history.value"
        :has-voice="sessionStats.hasVoice.value"
        :hold-progress="sessionStats.holdProgress.value"
        :window-cents="windowCents"
        :mood-meh-cents="tunerPrefs.moodMehCents"
        @reset="sessionStats.reset()"
      />

      <p
        v-if="surface === 'hidden'"
        class="hint"
        :class="{ ghost: tuneStageMode !== 'scope' }"
        :aria-hidden="tuneStageMode !== 'scope'"
      >
        Scope — wave freezes when you are in tune; scrolls when sharp or flat.
      </p>

      <div v-if="surface !== 'hidden'" class="level" aria-hidden="true">
        <div
          class="level-fill"
          :style="{ width: `${Math.round(capture.reading.value.level * 100)}%` }"
        />
      </div>
    </div>

    <TunerSettingsSheet
      :open="settingsOpen"
      :prefs="tunerPrefs"
      :devices="capture.devices.value"
      :resolved-a4="a4Hz"
      @close="settingsOpen = false"
      @patch="onSettingsPatch"
    />

    <TunerExportSheet
      :open="exportOpen"
      :surface="surface"
      @close="exportOpen = false"
      @export="onExport"
    />

    <Teleport to="body">
      <!--
        Body-level Close: sits above the overlay (and sheets) so every 10-ft
        surface (Tune / FFT / Spec / Osc) can exit with a click, not only Esc.
      -->
      <button
        v-if="glanceOpen"
        :ref="(el) => { tv.glanceCloseBtn.value = el as HTMLButtonElement | null }"
        type="button"
        class="tuner-glance-close"
        title="Close 10-foot view (Esc)"
        aria-label="Close 10-foot view"
        @click.stop.prevent="exitGlance"
      >
        ✕
      </button>
      <TunerGlanceOverlay
        v-if="glanceOpen"
        :surface="surface"
        :cents="meterCents"
        :in-tune="inTune"
        :clarity="live.clarity"
        :display-midi="live.displayMidi"
        :hz="live.hz"
        :key-pc="tunerPrefs.keyPc"
        :legend="mode === 'narrow-landscape' ? legendShort : legend"
        :status-word="tuneStatusWord"
        :level="capture.reading.value.level"
        :tune-mode="tuneStageMode"
        :hold-progress="sessionStats.holdProgress.value"
        :window-cents="windowCents"
        :mood-meh-cents="tunerPrefs.moodMehCents"
        :history="sessionStats.history.value"
        :has-voice="sessionStats.hasVoice.value"
        :score="spectrumChordScore"
        :chord-status-label="spectrumChordStatus"
        :spectrum="fftSpectrum"
        :fft-paused="fftPaused"
        :prefs="tunerPrefs"
        :a4-hz="a4Hz"
        :spec-ring="specRing"
        :spec-tracks="specTracks"
        :spec-paint-gen="specPaintGen"
        :spec-paused="specPaused"
        :osc-hop="oscHop"
        :osc-sample-rate="oscSampleRate"
        :osc-paused="oscPaused"
        :sheet-open="exportOpen || settingsOpen"
        @exit="exitGlance"
        @set-surface="setSurface"
        @toggle-freeze="toggleFreeze"
        @clear-spec="clearSpectrogram"
        @patch="onSettingsPatch"
        @reset-session="sessionStats.reset()"
        @hold-peak-start="onFftHoldStart"
        @hold-peak-move="onFftHoldMove"
        @hold-peak-end="onFftHoldEnd"
        @open-export="exportOpen = true"
      />
    </Teleport>
  </section>
</template>

<style scoped src="./TunerView.css"></style>
