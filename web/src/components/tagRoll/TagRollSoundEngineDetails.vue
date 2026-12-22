<script setup lang="ts">
/** Instrument engine, pitch-pipe voice, and envelopes. */
import { computed, onUnmounted, ref, watch } from 'vue'
import { PIANO_SAMPLE_ENGINE_OPTIONS } from '../../audio/pianoSamples'
import { listPitchPipeSoundChoices } from '../../audio/pitchPipeVoice'
import {
  isTagRollSoundfontId,
  prefetchSoundfont,
  soundfontIsMultiInstrument,
  TAG_ROLL_SOUNDFONT_OPTIONS,
} from '../../audio/soundfonts'
import {
  groupSoundfontPresets,
  parseSoundfontPatchKey,
  soundfontFavoriteKey,
  soundfontPatchKey,
  soundfontPresetsFor,
  type TagRollSoundfontPreset,
} from '../../audio/soundfontPresets'
import {
  TAG_ROLL_ATTACK_SEC_MAX,
  TAG_ROLL_ATTACK_SEC_MIN,
  TAG_ROLL_DECAY_SEC_MAX,
  TAG_ROLL_DECAY_SEC_MIN,
  TAG_ROLL_ENVELOPE_SEC_STEP,
  TAG_ROLL_PHRASE_DECAY_SEC_MAX,
  TAG_ROLL_PHRASE_DECAY_SEC_MIN,
} from '../../lib/tagRoll/soundEnvelope'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { createInstrumentPreviewHandle } from '../../lib/tagRoll/soundPreview'
import { usePreferencesStore } from '../../stores/preferences'
import { useTagRollStore } from '../../stores/tagRoll'

const store = useTagRollStore()
const prefs = usePreferencesStore()
const project = computed(() => store.current)

const pitchSoundChoices = ref(listPitchPipeSoundChoices())
const instrumentSearch = ref('')
const previewing = ref(false)
let previewSignal = { cancelled: false }
let previewGen = 0
const preview = createInstrumentPreviewHandle()

function refreshPitchChoices(): void {
  pitchSoundChoices.value = listPitchPipeSoundChoices()
  const p = project.value
  if (!p) return
  if (!pitchSoundChoices.value.some((c) => c.value === p.pitchPipeSoundId)) {
    pitchSoundChoices.value = [
      ...pitchSoundChoices.value,
      { value: p.pitchPipeSoundId, label: p.pitchPipeSoundId },
    ]
  }
}

function onSound(e: Event): void {
  const v = (e.target as HTMLSelectElement).value
  if (v === 'synth' || v === 'samples' || v === 'soundfont') {
    store.setSoundEngine(v)
    if (v === 'soundfont') {
      const id = project.value?.soundfontId
      if (id) void prefetchSoundfont(id).catch(() => undefined)
    }
  }
}

function onPitchSound(e: Event): void {
  const v = (e.target as HTMLSelectElement).value
  if (v) store.setPitchPipeSoundId(v)
}

function onSoundfont(e: Event): void {
  const v = (e.target as HTMLSelectElement).value
  if (isTagRollSoundfontId(v)) {
    store.setSoundfontId(v)
    instrumentSearch.value = ''
    void prefetchSoundfont(v).catch(() => undefined)
  }
}

const soundfontPresets = computed(() => {
  const id = project.value?.soundfontId
  if (!id || !soundfontIsMultiInstrument(id)) return [] as TagRollSoundfontPreset[]
  return soundfontPresetsFor(id)
})

const showInstrumentPicker = computed(
  () => project.value?.soundEngine === 'soundfont' && soundfontPresets.value.length > 1,
)

const currentPatchKey = computed(() => {
  const p = project.value?.soundfontPatch
  return p ? soundfontPatchKey(p) : '0:0:0'
})

const currentFavoriteKey = computed(() => {
  const id = project.value?.soundfontId
  const p = project.value?.soundfontPatch
  if (!id || !p) return ''
  return soundfontFavoriteKey(id, p)
})

const currentIsFavorite = computed(() =>
  currentFavoriteKey.value ? prefs.isTagRollSoundfontFavorite(currentFavoriteKey.value) : false,
)

const favoritePresets = computed(() => {
  const id = project.value?.soundfontId
  if (!id) return [] as TagRollSoundfontPreset[]
  const byKey = new Map(soundfontPresets.value.map((p) => [soundfontPatchKey(p), p]))
  const out: TagRollSoundfontPreset[] = []
  for (const fav of prefs.tagRollSoundfontFavorites) {
    if (!fav.startsWith(`${id}|`)) continue
    const patch = parseSoundfontPatchKey(fav.slice(id.length + 1))
    if (!patch) continue
    const hit = byKey.get(soundfontPatchKey(patch))
    if (hit) out.push(hit)
  }
  return out
})

function instrumentSearchScore(p: TagRollSoundfontPreset, q: string): number {
  if (!q) return Infinity
  const name = p.name.toLowerCase()
  const key = soundfontPatchKey(p)
  const prog = String(p.program)
  let score = Infinity
  if (name === q) score = 0
  else if (name.startsWith(q)) score = 1
  else if (name.split(/[\s._/-]+/).some((w) => w.startsWith(q))) score = 2
  else if (name.includes(q)) score = 3
  else if (prog === q || key === q) score = 4
  else if (prog.startsWith(q) || key.includes(q)) score = 5
  else return Infinity
  if (p.drum) score += 40
  else if (p.bankMSB !== 0 || p.bankLSB !== 0) score += 10
  score += p.bankMSB * 0.01 + p.program * 0.0001
  return score
}

const rankedSearchHits = computed(() => {
  const q = instrumentSearch.value.trim().toLowerCase()
  if (!q) return [] as TagRollSoundfontPreset[]
  return soundfontPresets.value
    .map((p) => ({ p, score: instrumentSearchScore(p, q) }))
    .filter((x) => Number.isFinite(x.score))
    .sort((a, b) => a.score - b.score || a.p.name.localeCompare(b.p.name))
    .map((x) => x.p)
})

const filteredInstrumentGroups = computed(() => {
  const q = instrumentSearch.value.trim()
  if (!q) return groupSoundfontPresets(soundfontPresets.value)
  return rankedSearchHits.value.length
    ? [{ label: 'Matches', presets: rankedSearchHits.value }]
    : []
})

watch(rankedSearchHits, (hits) => {
  const q = instrumentSearch.value.trim()
  if (!q || !hits.length) return
  const best = hits[0]!
  const cur = project.value?.soundfontPatch
  if (cur && soundfontPatchKey(cur) === soundfontPatchKey(best)) return
  store.setSoundfontPatch(best)
})

function onSoundfontInstrument(e: Event): void {
  const key = (e.target as HTMLSelectElement).value
  const patch = parseSoundfontPatchKey(key)
  if (patch) store.setSoundfontPatch(patch)
}

function toggleCurrentInstrumentFavorite(): void {
  const key = currentFavoriteKey.value
  if (key) prefs.toggleTagRollSoundfontFavorite(key)
}

function presetOptionLabel(p: TagRollSoundfontPreset): string {
  const bank =
    p.bankMSB || p.bankLSB ? ` · bank ${p.bankMSB}${p.bankLSB ? `/${p.bankLSB}` : ''}` : ''
  return `${p.name} (#${p.program}${bank})`
}

function onAttack(e: Event): void {
  const v = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) store.setSoundEnvelope({ attackSec: v })
}
function onDecay(e: Event): void {
  const v = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) store.setSoundEnvelope({ decaySec: v })
}
function onPhraseDecay(e: Event): void {
  const v = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) store.setSoundEnvelope({ phraseDecaySec: v })
}

async function onPreview(): Promise<void> {
  const p = project.value
  if (!p) return
  previewSignal.cancelled = true
  preview.stop()
  const signal = { cancelled: false }
  previewSignal = signal
  const gen = ++previewGen
  previewing.value = true
  try {
    await preview.playScale(p, signal)
  } catch {
    /* preview is best-effort */
  } finally {
    if (gen === previewGen) previewing.value = false
  }
}

watch(project, (p) => { if (p) refreshPitchChoices() }, { immediate: true })
onUnmounted(() => {
  previewSignal.cancelled = true
  preview.dispose()
})
</script>

<template>
  <section v-if="project" class="engine" role="group" aria-label="Instrument Settings">
    <div class="body">
      <div class="preview-row">
        <button
          type="button"
          class="preview-btn"
          :title="tagRollTip('Play an ascending scale with the current instrument')"
          aria-label="Preview instrument"
          @click="onPreview"
        >
          {{ previewing ? 'Playing…' : 'Preview' }}
        </button>
      </div>
      <label class="field">
        <span class="lbl">Engine</span>
        <select class="sel" :value="project.soundEngine" aria-label="Sound engine" @change="onSound">
          <option v-for="o in PIANO_SAMPLE_ENGINE_OPTIONS" :key="o.value" :value="o.value">
            {{ o.label }}
          </option>
        </select>
      </label>
      <label
        v-if="project.soundEngine === 'soundfont'"
        class="field wide"
        :title="tagRollTip('SoundFont bank for the SF2 piano engine')"
      >
        <span class="lbl">SoundFont</span>
        <select
          class="sel"
          :value="project.soundfontId"
          aria-label="SoundFont piano bank"
          @change="onSoundfont"
        >
          <option v-for="o in TAG_ROLL_SOUNDFONT_OPTIONS" :key="o.value" :value="o.value">
            {{ o.label }}
          </option>
        </select>
      </label>
      <template v-if="showInstrumentPicker">
        <label class="field wide" :title="tagRollTip('Filter instruments by name or program number')">
          <span class="lbl">Find</span>
          <input
            v-model="instrumentSearch"
            type="search"
            class="sel"
            placeholder="Search instruments…"
            aria-label="Search SoundFont instruments"
          />
        </label>
        <div class="instrument-row">
          <label class="instrument-sel" :title="tagRollTip('MIDI instrument in this SoundFont')">
            <span class="lbl">Instrument</span>
            <select
              class="sel"
              :value="currentPatchKey"
              aria-label="SoundFont instrument"
              @change="onSoundfontInstrument"
            >
              <optgroup v-if="favoritePresets.length" label="★ Favorites">
                <option
                  v-for="p in favoritePresets"
                  :key="`fav-${soundfontPatchKey(p)}`"
                  :value="soundfontPatchKey(p)"
                >
                  {{ presetOptionLabel(p) }}
                </option>
              </optgroup>
              <optgroup v-for="g in filteredInstrumentGroups" :key="g.label" :label="g.label">
                <option
                  v-for="p in g.presets"
                  :key="soundfontPatchKey(p)"
                  :value="soundfontPatchKey(p)"
                >
                  {{ presetOptionLabel(p) }}
                </option>
              </optgroup>
            </select>
          </label>
          <button
            type="button"
            class="fav-btn"
            :class="{ on: currentIsFavorite }"
            :title="currentIsFavorite ? tagRollTip('Remove from favorites') : tagRollTip('Add to favorites')"
            :aria-label="currentIsFavorite ? 'Unfavorite instrument' : 'Favorite instrument'"
            :aria-pressed="currentIsFavorite"
            @click="toggleCurrentInstrumentFavorite"
          >
            {{ currentIsFavorite ? '★' : '☆' }}
          </button>
        </div>
      </template>
      <label
        v-if="project.soundEngine === 'synth'"
        class="field wide"
        :title="tagRollTip('Pitch pipe voice for the synth engine')"
      >
        <span class="lbl">Pitch pipe</span>
        <select
          class="sel"
          :value="project.pitchPipeSoundId"
          aria-label="Pitch pipe sound"
          @change="onPitchSound"
        >
          <option v-for="o in pitchSoundChoices" :key="o.value" :value="o.value">
            {{ o.label }}
          </option>
        </select>
      </label>
      <label
        v-if="project.soundEngine === 'synth'"
        class="field wide"
        :title="tagRollTip('Note attack')"
      >
        <span class="lbl">Attack</span>
        <input
          class="range"
          type="range"
          :min="TAG_ROLL_ATTACK_SEC_MIN"
          :max="TAG_ROLL_ATTACK_SEC_MAX"
          :step="TAG_ROLL_ENVELOPE_SEC_STEP"
          :value="project.soundEnvelope.attackSec"
          aria-label="Attack seconds"
          @input="onAttack"
        />
        <span class="val">{{ project.soundEnvelope.attackSec.toFixed(3) }}s</span>
      </label>
      <label
        v-if="project.soundEngine !== 'soundfont'"
        class="field wide"
        :title="tagRollTip('Decay into the next note on the same part')"
      >
        <span class="lbl">Decay</span>
        <input
          class="range"
          type="range"
          :min="TAG_ROLL_DECAY_SEC_MIN"
          :max="TAG_ROLL_DECAY_SEC_MAX"
          :step="TAG_ROLL_ENVELOPE_SEC_STEP"
          :value="project.soundEnvelope.decaySec"
          aria-label="Decay seconds into next note"
          @input="onDecay"
        />
        <span class="val">{{ project.soundEnvelope.decaySec.toFixed(3) }}s</span>
      </label>
      <label
        v-if="project.soundEngine !== 'soundfont'"
        class="field wide"
        :title="tagRollTip('Phrase decay — fade when a note ends with silence after it')"
      >
        <span class="lbl">Phrase</span>
        <input
          class="range"
          type="range"
          :min="TAG_ROLL_PHRASE_DECAY_SEC_MIN"
          :max="TAG_ROLL_PHRASE_DECAY_SEC_MAX"
          :step="TAG_ROLL_ENVELOPE_SEC_STEP"
          :value="project.soundEnvelope.phraseDecaySec"
          aria-label="Phrase-end decay seconds"
          @input="onPhraseDecay"
        />
        <span class="val">{{ project.soundEnvelope.phraseDecaySec.toFixed(3) }}s</span>
      </label>
    </div>
  </section>
</template>

<style scoped>
.engine {
  min-height: 0;
}
.body {
  display: grid;
  gap: 0.55rem;
}
.preview-row {
  display: flex;
  justify-content: flex-end;
}
.preview-btn {
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg, var(--surface));
  color: var(--text);
  font: inherit;
  font-size: 0.75rem;
  font-weight: 700;
  padding: 0.35rem 0.65rem;
  cursor: pointer;
}
.instrument-row {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: end;
  gap: 0.35rem;
}
.instrument-sel {
  display: grid;
  grid-template-columns: 5.75rem minmax(0, 1fr);
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
}
.fav-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 2.1rem;
  min-height: 2.7rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg, var(--surface));
  color: var(--muted);
  font-size: 1.05rem;
  cursor: pointer;
}
.fav-btn.on {
  color: #c9a227;
  border-color: color-mix(in srgb, #c9a227 55%, var(--border));
}
.field {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
}
.field.wide {
  display: grid;
  grid-template-columns: 5.75rem minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.4rem;
}
.lbl {
  flex: 0 0 auto;
  font-size: 0.68rem;
  font-weight: 700;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.03em;
  white-space: nowrap;
}
.sel {
  flex: 1 1 auto;
  min-width: 0;
  width: 100%;
  min-height: 2.7rem;
  padding: 0.7rem 0.85rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg, var(--surface));
  color: var(--text);
  font: inherit;
}
.range {
  width: 100%;
  accent-color: var(--accent);
}
.val {
  font-size: 0.75rem;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  color: var(--muted);
  min-width: 2.6rem;
  text-align: right;
}
</style>
