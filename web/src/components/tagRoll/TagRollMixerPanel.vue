<script setup lang="ts">
/**
 * Sound Settings dock: Mix, Metronome, and Instrument tabs.
 */
import { computed, ref } from 'vue'
import { midiToNote, noteToMidi } from '../../audio/pianoSamples'
import { PAY_KEY_MAX_NOTE, PAY_KEY_MIN_NOTE } from '../../audio/pitchPlayer'
import { tonicMidiForPitchClass } from '../../lib/tagRoll/blowPitch'
import {
  mixAudiblePeakVolume,
  syncProjectMix,
  TAG_ROLL_DETECTED_MIX_ID,
  TAG_ROLL_METRONOME_MIX_ID,
  TAG_ROLL_SKETCH_MIX_ID,
  TAG_ROLL_VOLUME_MAX,
} from '../../lib/tagRoll/mix'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import {
  TAG_ROLL_OVERALL_VOLUME_MAX,
  TAG_ROLL_METRONOME_VOLUME_MAX,
  usePreferencesStore,
} from '../../stores/preferences'
import { useTagRollStore } from '../../stores/tagRoll'
import InfoTips from '../InfoTips.vue'
import UiSwitch from '../UiSwitch.vue'
import TagRollMetronomeClickDetails from './TagRollMetronomeClickDetails.vue'
import TagRollSoundEngineDetails from './TagRollSoundEngineDetails.vue'
import TagRollSoundSwingSection from './TagRollSoundSwingSection.vue'
import TagRollStageDock from './TagRollStageDock.vue'

defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

export type SoundSettingsTab = 'mix' | 'metronome' | 'instrument'
const TABS: { id: SoundSettingsTab; label: string }[] = [
  { id: 'mix', label: 'Mix' },
  { id: 'metronome', label: 'Metronome' },
  { id: 'instrument', label: 'Instrument' },
]
const tab = ref<SoundSettingsTab>('mix')

const store = useTagRollStore()
const prefs = usePreferencesStore()
const project = computed(() => store.current)

type MixRow = {
  id: string
  name: string
  color: string
  mix: { volume: number; pan: number; mute: boolean; solo: boolean }
  metronome: boolean
}

const blowPitchChoices = computed(() => {
  const min = noteToMidi(PAY_KEY_MIN_NOTE)
  const max = noteToMidi(PAY_KEY_MAX_NOTE)
  const out: { midi: number; label: string }[] = []
  for (let m = min; m <= max; m++) out.push({ midi: m, label: midiToNote(m) })
  return out
})

const rows = computed((): MixRow[] => {
  const p = project.value
  if (!p) return []
  const mix = syncProjectMix(p.parts, p.mix)
  const out: MixRow[] = p.parts.map((part) => {
    const m = mix.find((x) => x.partId === part.id)!
    return { id: part.id, name: part.name, color: part.color, mix: m, metronome: false }
  })
  const sketchMix = mix.find((x) => x.partId === TAG_ROLL_SKETCH_MIX_ID)
  if (sketchMix) {
    out.push({
      id: TAG_ROLL_SKETCH_MIX_ID,
      name: 'Sketch',
      color: '#6b7280',
      mix: sketchMix,
      metronome: false,
    })
  }
  const detectMix = mix.find((x) => x.partId === TAG_ROLL_DETECTED_MIX_ID)
  if (detectMix) {
    out.push({
      id: TAG_ROLL_DETECTED_MIX_ID,
      name: 'Detected',
      color: '#9ca3af',
      mix: detectMix,
      metronome: false,
    })
  }
  const metroMix = mix.find((x) => x.partId === TAG_ROLL_METRONOME_MIX_ID)
  if (metroMix) {
    out.push({
      id: TAG_ROLL_METRONOME_MIX_ID,
      name: 'Metronome',
      color: '#887f72',
      mix: { ...metroMix, volume: prefs.tagRollMetronomeVolume },
      metronome: true,
    })
  }
  return out
})

const expanded = ref<Record<string, boolean>>({})
function isExpanded(id: string): boolean {
  return !!expanded.value[id]
}
function toggleExpanded(id: string): void {
  expanded.value = { ...expanded.value, [id]: !expanded.value[id] }
}

function onMute(partId: string, mute: boolean): void {
  if (mute) store.patchPartMix(partId, { mute: true, solo: false })
  else store.patchPartMix(partId, { mute: false })
}
function onSolo(partId: string, solo: boolean): void {
  if (solo) store.patchPartMix(partId, { solo: true, mute: false })
  else store.patchPartMix(partId, { solo: false })
}
function onVolume(partId: string, e: Event): void {
  const v = Number((e.target as HTMLInputElement).value)
  if (!Number.isFinite(v)) return
  if (partId === TAG_ROLL_METRONOME_MIX_ID) {
    prefs.setTagRollMetronomeVolume(v)
    return
  }
  store.patchPartMix(partId, { volume: v }, { history: false })
}
function onOverallVolume(e: Event): void {
  const v = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) prefs.setTagRollOverallVolume(v)
}
function normalizedPct(volume: number): number | null {
  const p = project.value
  if (!p) return null
  const peak = mixAudiblePeakVolume(syncProjectMix(p.parts, p.mix))
  if (!(peak > 0)) return null
  return Math.round((volume / peak) * 100)
}
function onPan(partId: string, e: Event): void {
  const v = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) store.patchPartMix(partId, { pan: v }, { history: false })
}
function panLabel(pan: number): string {
  if (Math.abs(pan) < 0.05) return 'C'
  if (pan < 0) return `L${Math.round(Math.abs(pan) * 100)}`
  return `R${Math.round(pan * 100)}`
}
const overridePitchOn = computed(
  () => project.value?.blowPitchMidi != null && Number.isFinite(project.value.blowPitchMidi),
)

function onOverridePitch(on: boolean): void {
  if (!on) {
    store.setBlowPitchMidi(null)
    return
  }
  const p = project.value
  if (!p) return
  store.setBlowPitchMidi(tonicMidiForPitchClass(p.tonality))
}

function onBlowPitchMidi(e: Event): void {
  const n = Number((e.target as HTMLSelectElement).value)
  if (Number.isFinite(n)) store.setBlowPitchMidi(n)
}
</script>

<template>
  <TagRollStageDock
    v-if="open && project"
    class="tr-mix"
    label="Sound"
    title="Sound"
    @close="emit('close')"
  >
    <template #actions>
      <button
        v-if="tab === 'mix'"
        type="button"
        class="btn ghost sm"
        :title="tagRollTip('Clear all part solos')"
        @click="store.clearMixSolos()"
      >
        Clear solos
      </button>
    </template>

    <div class="tabs" role="tablist" aria-label="Sound">
      <button
        v-for="t in TABS"
        :key="t.id"
        type="button"
        role="tab"
        class="tab"
        :class="{ on: tab === t.id }"
        :aria-selected="tab === t.id"
        @click="tab = t.id"
      >
        {{ t.label }}
      </button>
    </div>

    <div v-if="tab === 'mix'" class="pane mix-pane" role="tabpanel" aria-label="Mix">
    <p class="hint">Expand a part for pan. Strip levels always normalize so the loudest part sits at 100% of Main Mix.</p>

    <div class="overall" aria-label="Main Mix">
      <label class="slider vol overall-vol" :title="tagRollTip('Main Mix volume')">
        <span class="lbl">Main Mix</span>
        <input
          type="range"
          min="0"
          :max="TAG_ROLL_OVERALL_VOLUME_MAX"
          step="0.01"
          :value="prefs.tagRollOverallVolume"
          aria-label="Main Mix volume"
          @input="onOverallVolume"
        />
        <span class="val" :class="{ od: prefs.tagRollOverallVolume > 1 }">
          {{ Math.round(prefs.tagRollOverallVolume * 100) }}%{{
            prefs.tagRollOverallVolume > 1 ? ' OD' : ''
          }}
        </span>
      </label>
    </div>

    <ul class="list" role="list">
      <li
        v-for="row in rows"
        :key="row.id"
        class="row"
        :class="{
          expanded: !row.metronome && isExpanded(row.id),
          soloed: row.mix.solo,
          'metro-row': row.metronome,
          'metro-off': row.metronome && !project.metronomeEnabled,
        }"
      >
        <button
          v-if="!row.metronome"
          type="button"
          class="expand"
          :aria-expanded="isExpanded(row.id)"
          :aria-label="isExpanded(row.id) ? `Collapse ${row.name}` : `Expand ${row.name} for pan`"
          :title="isExpanded(row.id) ? 'Hide pan' : 'Show pan'"
          @click="toggleExpanded(row.id)"
        >
          {{ isExpanded(row.id) ? '▾' : '▸' }}
        </button>
        <span v-else class="expand-spacer" aria-hidden="true" />
        <span
          class="swatch"
          :class="{ 'metro-swatch': row.metronome }"
          :style="row.metronome ? undefined : { background: row.color }"
          aria-hidden="true"
        />
        <span class="name">{{ row.name }}</span>

        <div
          class="ms-tog"
          role="group"
          :aria-label="row.metronome ? `${row.name} on or off` : `${row.name} mute and solo`"
        >
          <template v-if="row.metronome">
            <button
              type="button"
              class="ms-btn power"
              :class="{ on: project.metronomeEnabled }"
              :aria-pressed="project.metronomeEnabled"
              :title="tagRollTip('Metronome on during playback')"
              @click="store.setMetronomeEnabled(!project.metronomeEnabled)"
            >
              {{ project.metronomeEnabled ? 'On' : 'Off' }}
            </button>
          </template>
          <template v-else>
            <button
              type="button"
              class="ms-btn mute"
              :class="{ on: row.mix.mute }"
              :aria-pressed="row.mix.mute"
              :title="tagRollTip(`${row.name} mute`)"
              @click="onMute(row.id, !row.mix.mute)"
            >
              M
            </button>
            <button
              type="button"
              class="ms-btn solo"
              :class="{ on: row.mix.solo }"
              :aria-pressed="row.mix.solo"
              :title="tagRollTip(`${row.name} solo`)"
              @click="onSolo(row.id, !row.mix.solo)"
            >
              S
            </button>
          </template>
        </div>

        <label class="slider vol" :title="tagRollTip(`${row.name} volume`)">
          <span class="lbl">Vol</span>
          <input
            type="range"
            min="0"
            :max="row.metronome ? TAG_ROLL_METRONOME_VOLUME_MAX : TAG_ROLL_VOLUME_MAX"
            step="0.01"
            :value="row.mix.volume"
            :aria-label="`${row.name} volume`"
            @input="onVolume(row.id, $event)"
          />
          <span
            class="val"
            :class="{ od: row.mix.volume > 1 }"
            :title="
              !row.metronome && normalizedPct(row.mix.volume) != null
                ? `Plays at ${normalizedPct(row.mix.volume)}% of Main Mix`
                : undefined
            "
          >
            {{ Math.round(row.mix.volume * 100) }}%{{ row.mix.volume > 1 ? ' OD' : '' }}
          </span>
        </label>
        <label
          v-if="!row.metronome && isExpanded(row.id)"
          class="slider pan"
          :title="tagRollTip(`${row.name} pan`)"
        >
          <span class="lbl">Pan</span>
          <input
            type="range"
            min="-1"
            max="1"
            step="0.05"
            :value="row.mix.pan"
            :aria-label="`${row.name} pan`"
            @input="onPan(row.id, $event)"
          />
          <span class="val">{{ panLabel(row.mix.pan) }}</span>
        </label>
      </li>
    </ul>

    <section class="blow" aria-label="Blow pitch">
      <div class="field blow-head">
        <span class="lbl">Blow pitch</span>
        <UiSwitch
          :model-value="project.blowPitchEnabled"
          aria-label="Blow pitch"
          @update:model-value="store.setBlowPitchEnabled($event)"
        />
        <InfoTips
          label="About blow pitch"
          title="Blow pitch"
        >
          <p class="tip-copy">
            Blow pitch sounds one measure of pitch-pipe tone before the first notes.
            The tone fades in and fades out across that measure.
            It applies only when you start playback from the beginning of the piece.
            The metronome stays silent during the pitch.
          </p>
        </InfoTips>
      </div>
      <div class="field blow-head">
        <span class="lbl">Lead-in</span>
        <UiSwitch
          :model-value="project.leadInMeasureEnabled"
          aria-label="Lead-in measure"
          @update:model-value="store.setLeadInMeasureEnabled($event)"
        />
        <InfoTips
          label="About lead-in measure"
          title="Lead-in measure"
        >
          <p class="tip-copy">
            Lead-in plays one measure of metronome after blow pitch, then the song.
            It applies only when you start playback from the beginning. Mute the
            mixer metronome strip to silence those clicks.
          </p>
        </InfoTips>
      </div>
      <template v-if="project.blowPitchEnabled">
        <div class="field">
          <span class="lbl">Override Pitch</span>
          <UiSwitch
            :model-value="overridePitchOn"
            aria-label="Override Pitch"
            @update:model-value="onOverridePitch"
          />
        </div>
        <label
          v-if="overridePitchOn"
          class="field"
          :title="tagRollTip('Pitch to blow instead of the song-key tonic')"
        >
          <span class="lbl">Pitch Override</span>
          <select
            class="sel"
            :value="project.blowPitchMidi ?? ''"
            aria-label="Pitch Override"
            @change="onBlowPitchMidi"
          >
            <option v-for="o in blowPitchChoices" :key="o.midi" :value="o.midi">
              {{ o.label }}
            </option>
          </select>
        </label>
      </template>
    </section>
    </div>

    <div v-else-if="tab === 'metronome'" class="pane" role="tabpanel" aria-label="Metronome">
      <h3 class="sec-title">Metronome Settings</h3>
      <TagRollSoundSwingSection />
      <TagRollMetronomeClickDetails />
    </div>
    <div v-else class="pane" role="tabpanel" aria-label="Instrument">
      <h3 class="sec-title">Instrument Settings</h3>
      <TagRollSoundEngineDetails />
    </div>
  </TagRollStageDock>
</template>

<style scoped>
.tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
  background: color-mix(in srgb, var(--bg, var(--surface)) 55%, transparent);
}
.tab {
  min-height: 1.85rem;
  padding: 0.2rem 0.25rem;
  border: none;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 0.74rem;
  font-weight: 700;
  cursor: pointer;
}
.tab + .tab {
  border-left: 1px solid var(--border);
}
.tab.on {
  color: var(--text);
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
}
.pane {
  display: grid;
  gap: 0.4rem;
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  align-content: start;
}
.mix-pane {
  grid-template-rows: auto auto minmax(0, 1fr) auto;
  overflow: auto;
  align-content: stretch;
  padding-bottom: 3.6rem;
}
.hint {
  margin: 0;
  font-size: 0.72rem;
  color: var(--muted);
  line-height: 1.3;
}
.overall {
  display: grid;
  gap: 0.35rem;
  padding: 0.4rem 0.45rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: color-mix(in srgb, var(--bg, var(--surface)) 55%, transparent);
}
.overall-vol .lbl {
  width: auto;
  min-width: 3.6rem;
  white-space: nowrap;
}
.sec-title {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 750;
}
.list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-height: 0;
  overflow: auto;
}
.row {
  display: grid;
  grid-template-columns: 1.15rem 0.55rem minmax(0, 1fr) auto;
  grid-template-areas:
    'expand swatch name ms'
    'vol vol vol vol';
  align-items: center;
  gap: 0.25rem 0.35rem;
  padding: 0.3rem 0.3rem;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--border) 80%, transparent);
  background: var(--surface);
}
.row.expanded {
  grid-template-areas:
    'expand swatch name ms'
    'vol vol vol vol'
    'pan pan pan pan';
}
.row.soloed {
  border-color: color-mix(in srgb, var(--accent) 50%, var(--border));
  background: color-mix(in srgb, var(--accent) 8%, var(--surface));
}
.metro-off {
  opacity: 0.72;
}
.expand {
  grid-area: expand;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.15rem;
  height: 1.15rem;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 0.7rem;
  cursor: pointer;
}
.expand-spacer {
  grid-area: expand;
  width: 1.15rem;
  height: 1.15rem;
}
.swatch {
  grid-area: swatch;
  width: 0.55rem;
  height: 1.15rem;
  border-radius: 3px;
}
.metro-swatch {
  background: color-mix(in srgb, var(--muted) 55%, var(--accent));
}
.name {
  grid-area: name;
  font-size: 0.8rem;
  font-weight: 650;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
.ms-tog {
  grid-area: ms;
  display: inline-flex;
  align-items: stretch;
  border: 1px solid var(--border);
  border-radius: 7px;
  overflow: hidden;
  background: color-mix(in srgb, var(--bg, var(--surface)) 70%, transparent);
}
.ms-btn {
  min-width: 1.55rem;
  padding: 0.12rem 0.35rem;
  border: none;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
}
.ms-btn + .ms-btn {
  border-left: 1px solid var(--border);
}
.ms-btn.mute.on {
  background: color-mix(in srgb, var(--muted) 28%, var(--surface));
  color: var(--text);
}
.ms-btn.solo.on,
.ms-btn.power.on {
  background: color-mix(in srgb, var(--accent) 28%, var(--surface));
  color: var(--accent);
}
.ms-btn.power {
  min-width: 2.1rem;
}
.slider.vol {
  grid-area: vol;
}
.slider.pan {
  grid-area: pan;
}
.slider {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  min-width: 0;
}
.lbl {
  font-size: 0.62rem;
  color: var(--muted);
  width: 1.4rem;
  flex-shrink: 0;
}
.slider input[type='range'] {
  flex: 1;
  min-width: 0;
}
.val {
  font-size: 0.62rem;
  color: var(--muted);
  min-width: 2.2rem;
  text-align: right;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.val.od {
  color: var(--accent);
  font-weight: 700;
}
.blow {
  display: grid;
  gap: 0.35rem;
  padding: 0.45rem 0.5rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: color-mix(in srgb, var(--bg, var(--surface)) 55%, transparent);
}
.blow .field {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
}
.blow-head {
  justify-content: flex-start;
}
.blow .lbl {
  width: auto;
  min-width: 6.4rem;
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
.blow .sel {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 2.7rem;
  padding: 0.7rem 0.85rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg, var(--surface));
  color: var(--text);
  font: inherit;
}
.tip-copy {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.35;
}
.chk {
  width: 1.05rem;
  height: 1.05rem;
  accent-color: var(--accent);
}
.btn {
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text);
  border-radius: 6px;
  padding: 0.15rem 0.4rem;
  font: inherit;
  font-size: 0.72rem;
  cursor: pointer;
}
.btn.sm {
  padding: 0.12rem 0.3rem;
}
.btn.ghost {
  background: transparent;
}
</style>
