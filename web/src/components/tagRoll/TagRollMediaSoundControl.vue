<script setup lang="ts">
/** Sound setup popover for the Tag Studio media bar. */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { METRONOME_SOUND_PAIRS } from '../../audio/metronomeSamples'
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
  MAJOR_KEY_CHOICES,
  MINOR_KEY_CHOICES,
  keyChoiceById,
  keyChoiceId,
} from '../../lib/tagRoll/keySignature'
import {
  TAG_ROLL_ATTACK_SEC_MAX,
  TAG_ROLL_ATTACK_SEC_MIN,
  TAG_ROLL_DECAY_SEC_MAX,
  TAG_ROLL_DECAY_SEC_MIN,
  TAG_ROLL_ENVELOPE_SEC_STEP,
  TAG_ROLL_PHRASE_DECAY_SEC_MAX,
  TAG_ROLL_PHRASE_DECAY_SEC_MIN,
} from '../../lib/tagRoll/soundEnvelope'
import { TAG_ROLL_SWING_SHUFFLE_AMOUNT } from '../../lib/tagRoll/swingMap'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { usePreferencesStore } from '../../stores/preferences'
import { useTagRollStore } from '../../stores/tagRoll'
import TagRollApplyScopeDialog from '../TagRollApplyScopeDialog.vue'

const store = useTagRollStore()
const prefs = usePreferencesStore()
const project = computed(() => store.current)

const pendingKeyScope = ref<{
  tonality: number
  preferFlats: boolean
  mode: 'major' | 'minor'
} | null>(null)

const soundOpen = ref(false)
const soundWrap = ref<HTMLElement | null>(null)
const pitchSoundChoices = ref(listPitchPipeSoundChoices())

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

const instrumentSearch = ref('')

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

function onBlowPitch(e: Event): void {
  store.setBlowPitchEnabled((e.target as HTMLInputElement).checked)
}

function onMetronome(e: Event): void {
  store.setMetronomeEnabled((e.target as HTMLInputElement).checked)
}

function onMetronomeSwing(e: Event): void {
  store.setMetronomeSwing((e.target as HTMLInputElement).checked)
}

function onSwingEnabled(e: Event): void {
  store.setSwing({ enabled: (e.target as HTMLInputElement).checked })
}

function onSwingUnit(e: Event): void {
  const v = (e.target as HTMLSelectElement).value
  if (v === 'eighth' || v === 'sixteenth') store.setSwing({ unit: v })
}

function onSwingStyle(e: Event): void {
  const v = (e.target as HTMLSelectElement).value
  if (v === 'triplet' || v === 'ratio') store.setSwing({ style: v })
}

function onSwingAmount(e: Event): void {
  const v = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) store.setSwing({ amount: v, enabled: v > 0 })
}

function snapSwingShuffle(): void {
  store.setSwing({ enabled: true, style: 'triplet', amount: TAG_ROLL_SWING_SHUFFLE_AMOUNT })
}

function onMetronomeSound(e: Event): void {
  prefs.setTagRollMetronomeSound((e.target as HTMLSelectElement).value)
}

function onKey(e: Event): void {
  const choice = keyChoiceById((e.target as HTMLSelectElement).value)
  if (!choice) return
  pendingKeyScope.value = {
    tonality: choice.tonality,
    preferFlats: choice.preferFlats,
    mode: choice.mode,
  }
}

function cancelKeyScope(): void {
  pendingKeyScope.value = null
}

function applyKeyScope(where: 'beginning' | 'cursor'): void {
  const pending = pendingKeyScope.value
  pendingKeyScope.value = null
  if (!pending || !project.value) return
  if (where === 'beginning') {
    store.setTonality(pending.tonality, pending.preferFlats, pending.mode)
  } else {
    store.setKeyAtTick(project.value.view.playheadTick, {
      tonality: pending.tonality,
      preferFlats: pending.preferFlats,
      tonalityMode: pending.mode,
    })
  }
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

function onDocPointer(e: PointerEvent): void {
  if (!soundOpen.value) return
  const t = e.target as Node | null
  if (soundWrap.value?.contains(t)) return
  soundOpen.value = false
}

function onDocKey(e: KeyboardEvent): void {
  if (e.key !== 'Escape' || !soundOpen.value) return
  e.preventDefault()
  e.stopPropagation()
  soundOpen.value = false
}

watch(soundOpen, (open) => {
  if (open) refreshPitchChoices()
})

onMounted(() => {
  document.addEventListener('pointerdown', onDocPointer, true)
  document.addEventListener('keydown', onDocKey, true)
})
onUnmounted(() => {
  document.removeEventListener('pointerdown', onDocPointer, true)
  document.removeEventListener('keydown', onDocKey, true)
})
</script>

<template>
  <template v-if="project">
        <div ref="soundWrap" class="sound-wrap">
          <button
            type="button"
            class="link-btn"
            :class="{ on: soundOpen }"
            :aria-expanded="soundOpen"
            :title="tagRollTip('Synth / sample sound setup')"
            @click="soundOpen = !soundOpen"
          >
            Sound
          </button>
          <div v-if="soundOpen" class="sound-pop" role="dialog" aria-label="Sound setup">
            <label class="field">
              <span class="lbl">Engine</span>
              <select
                class="sel"
                :value="project.soundEngine"
                aria-label="Sound engine"
                @change="onSound"
              >
                <option
                  v-for="o in PIANO_SAMPLE_ENGINE_OPTIONS"
                  :key="o.value"
                  :value="o.value"
                >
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
                <option
                  v-for="o in TAG_ROLL_SOUNDFONT_OPTIONS"
                  :key="o.value"
                  :value="o.value"
                >
                  {{ o.label }}
                </option>
              </select>
            </label>
            <template v-if="showInstrumentPicker">
              <label
                class="field wide"
                :title="tagRollTip('Filter instruments by name or program number')"
              >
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
                    <optgroup
                      v-for="g in filteredInstrumentGroups"
                      :key="g.label"
                      :label="g.label"
                    >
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
                  :title="
                    currentIsFavorite
                      ? tagRollTip('Remove from favorites')
                      : tagRollTip('Add to favorites')
                  "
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
              :title="tagRollTip('Pitch pipe voice — used for blow-pitch and synth engine')"
            >
              <span class="lbl">Pitch pipe</span>
              <select
                class="sel"
                :value="project.pitchPipeSoundId"
                aria-label="Pitch pipe sound"
                @change="onPitchSound"
              >
                <option
                  v-for="o in pitchSoundChoices"
                  :key="o.value"
                  :value="o.value"
                >
                  {{ o.label }}
                </option>
              </select>
            </label>
            <label
              class="field"
              :title="tagRollTip('Blow a centered pitch-pipe tonic for one measure before the first notes')"
            >
              <span class="lbl">Blow pitch</span>
              <input
                type="checkbox"
                class="chk"
                :checked="project.blowPitchEnabled"
                aria-label="Blow pitch before arrangement"
                @change="onBlowPitch"
              />
            </label>
            <label
              class="field"
              :title="tagRollTip('Click the meter during playback — different sound on beat 1')"
            >
              <span class="lbl">Metronome</span>
              <input
                type="checkbox"
                class="chk"
                :checked="project.metronomeEnabled"
                aria-label="Metronome during playback"
                @change="onMetronome"
              />
            </label>
            <label
              class="field"
              :title="tagRollTip('With swing on, click swung subdivisions (8ths/16ths) instead of beats only')"
            >
              <span class="lbl">Swing click</span>
              <input
                type="checkbox"
                class="chk"
                :checked="project.metronomeSwing !== false"
                :disabled="!project.metronomeEnabled || !project.swing?.enabled"
                aria-label="Metronome swing subdivisions"
                @change="onMetronomeSwing"
              />
            </label>
            <label
              class="field"
              :title="tagRollTip('Swing feel for playback and MP3 (edit grid stays straight; playhead may drift within a beat)')"
            >
              <span class="lbl">Swing</span>
              <input
                type="checkbox"
                class="chk"
                :checked="project.swing?.enabled"
                aria-label="Enable swing"
                @change="onSwingEnabled"
              />
            </label>
            <label
              class="field"
              :title="tagRollTip('Which even subdivision is delayed')"
            >
              <span class="lbl">Unit</span>
              <select
                class="sel"
                :value="project.swing?.unit ?? 'eighth'"
                :disabled="!project.swing?.enabled"
                aria-label="Swing unit"
                @change="onSwingUnit"
              >
                <option value="eighth">8th</option>
                <option value="sixteenth">16th</option>
              </select>
            </label>
            <label
              class="field"
              :title="tagRollTip('Shuffle locks toward triplets; Heavy goes toward a dotted split')"
            >
              <span class="lbl">Feel</span>
              <select
                class="sel"
                :value="project.swing?.style ?? 'triplet'"
                :disabled="!project.swing?.enabled"
                aria-label="Swing style"
                @change="onSwingStyle"
              >
                <option value="triplet">Shuffle</option>
                <option value="ratio">Heavy</option>
              </select>
            </label>
            <label
              class="field wide"
              :title="tagRollTip('0 = straight · ~0.67 = classic shuffle · 1 = full')"
            >
              <span class="lbl">Amount {{ Math.round((project.swing?.amount ?? 0) * 100) }}%</span>
              <input
                type="range"
                class="range"
                min="0"
                max="1"
                step="0.01"
                list="tag-roll-swing-notches"
                :value="project.swing?.amount ?? 0"
                :disabled="!project.swing?.enabled"
                aria-label="Swing amount"
                @input="onSwingAmount"
              />
              <datalist id="tag-roll-swing-notches">
                <option :value="0" label="Straight"></option>
                <option :value="TAG_ROLL_SWING_SHUFFLE_AMOUNT" label="Shuffle"></option>
                <option :value="1" label="Full"></option>
              </datalist>
              <button
                type="button"
                class="link-btn swing-notch"
                :title="tagRollTip('Snap to classic shuffle (~67%)')"
                @click="snapSwingShuffle"
              >
                Shuffle
              </button>
            </label>
            <label
              class="field"
              :title="tagRollTip('Metronome click sample pair (saved as a setting)')"
            >
              <span class="lbl">Click</span>
              <select
                class="sel"
                :value="prefs.tagRollMetronomeSound"
                aria-label="Metronome sound"
                @change="onMetronomeSound"
              >
                <option v-for="o in METRONOME_SOUND_PAIRS" :key="o.id" :value="o.id">
                  {{ o.label }}
                </option>
              </select>
            </label>
            <label
              class="field"
              :title="tagRollTip('Key — choose beginning or cursor when you change it')"
            >
              <span class="lbl">Key</span>
              <select
                class="sel"
                :value="
                  keyChoiceId(
                    project.tonality,
                    project.preferFlats,
                    project.tonalityMode ?? 'major',
                  )
                "
                aria-label="Key"
                @change="onKey"
              >
                <optgroup label="Major">
                  <option v-for="o in MAJOR_KEY_CHOICES" :key="o.id" :value="o.id">
                    {{ o.label }}
                  </option>
                </optgroup>
                <optgroup label="Minor">
                  <option v-for="o in MINOR_KEY_CHOICES" :key="o.id" :value="o.id">
                    {{ o.label }}
                  </option>
                </optgroup>
              </select>
            </label>
            <label class="field wide" :title="tagRollTip('Note attack')">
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
              class="field wide"
              :title="tagRollTip('Phrase decay — fade when a note ends with silence after it (no following note on that part), including after fermatas')"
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
        </div>
    <TagRollApplyScopeDialog
      :open="!!pendingKeyScope"
      title="Apply key where?"
      message="Set this key signature at the beginning of the song, or at the playhead cursor (Mods key change)."
      @close="cancelKeyScope"
      @beginning="applyKeyScope('beginning')"
      @cursor="applyKeyScope('cursor')"
    />
  </template>
</template>

<style scoped>
.link-btn {
  min-height: 28px;
  min-width: 3.6rem;
  padding: 0.15rem 0.5rem;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 650;
  cursor: pointer;
}
.link-btn.on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
}
.sound-wrap {
  position: relative;
}
.sound-pop {
  position: absolute;
  left: 0;
  bottom: calc(100% + 8px);
  z-index: 40;
  width: min(26rem, 92vw);
  display: grid;
  gap: 0.45rem;
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  box-shadow: 0 10px 28px color-mix(in srgb, #000 16%, transparent);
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
  min-height: 34px;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg, var(--surface));
  color: var(--muted);
  font-size: 1.05rem;
  line-height: 1;
  cursor: pointer;
}
.fav-btn:hover {
  color: var(--text);
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
}
.fav-btn.on {
  color: #c9a227;
  border-color: color-mix(in srgb, #c9a227 55%, var(--border));
  background: color-mix(in srgb, #c9a227 12%, var(--surface));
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
  min-width: 0;
  font-size: 0.68rem;
  font-weight: 700;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.03em;
  white-space: nowrap;
  line-height: 1.2;
}
.sel {
  flex: 1 1 auto;
  min-width: 0;
  width: 100%;
  max-width: 100%;
  min-height: 34px;
  padding: 0.2rem 0.4rem;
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
.chk {
  width: 1.05rem;
  height: 1.05rem;
  accent-color: var(--accent);
}
.swing-notch {
  flex: 0 0 auto;
  font-size: 0.75rem;
  padding: 0.15rem 0.4rem;
}
</style>
