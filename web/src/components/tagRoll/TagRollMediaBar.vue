<script setup lang="ts">
/**
 * Persistent bottom transport / mixer / sound / parts / zoom bar for Tag Studio.
 */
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
import { isPartAudible, sheetPartVisibilityMixPatch } from '../../lib/tagRoll/mix'
import { displayHotkeyForPart } from '../../lib/tagRoll/partHotkeys'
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
import { tagRollTip, tipByShortcutId } from '../../lib/tagRoll/shortcuts'
import { HARMONY_STRIP_HOWTO } from '../../lib/tagRoll/harmonyHowTo'
import { usePreferencesStore } from '../../stores/preferences'
import { useTagRollStore } from '../../stores/tagRoll'
import InfoTips from '../InfoTips.vue'
import HarmonyHowToSections from './HarmonyHowToSections.vue'
import TagRollApplyScopeDialog from '../TagRollApplyScopeDialog.vue'

const props = defineProps<{
  playing: boolean
  mixerOpen?: boolean
}>()

const emit = defineEmits<{
  beginning: []
  prevMeasure: []
  nextMeasure: []
  returnOrigin: []
  playPause: []
  stop: []
  hearStack: []
  mixer: []
  nudgeTime: [delta: number]
  nudgePitch: [delta: number]
}>()

const store = useTagRollStore()
const prefs = usePreferencesStore()
const betaFeatures = computed(() => !!prefs.tagRollBetaFeaturesEnabled)

/** Mobile: collapse to a single transport row; expand for mixer / lanes / zoom. */
const MEDIA_COLLAPSE_MQ = '(max-width: 900px)'
const mediaExpanded = ref(false)
const mediaCollapseMq =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(MEDIA_COLLAPSE_MQ)
    : null
const narrowMedia = ref(mediaCollapseMq?.matches ?? true)
function onMediaMqChange(): void {
  narrowMedia.value = mediaCollapseMq?.matches ?? true
  if (!narrowMedia.value) mediaExpanded.value = false
}
onMounted(() => {
  mediaCollapseMq?.addEventListener('change', onMediaMqChange)
})
onUnmounted(() => {
  mediaCollapseMq?.removeEventListener('change', onMediaMqChange)
})

const project = computed(() => store.current)
const isView = computed(() => project.value?.view.mode === 'view')
const mixerOpen = computed(() => !!props.mixerOpen)
const pendingKeyScope = ref<{
  tonality: number
  preferFlats: boolean
  mode: 'major' | 'minor'
} | null>(null)
/** Sheet music surface (View → Sheet) — hide roll-only chrome. */
const isSheetSurface = computed(() => {
  const p = project.value
  return !!p && p.view.mode === 'view' && p.view.scoreSurface === 'sheet'
})
const showPitchZoom = computed(() => !isSheetSurface.value)
/** Piano-roll bottom lanes do nothing on the sheet surface. */
const showLaneToggles = computed(() => !isSheetSurface.value)
/** Focus-active-part ghosts are roll-only. */
const showFocusPart = computed(() => !isView.value && !isSheetSurface.value)

/** Max part chips visible before carousel arrows appear. */
const PART_PAGE_SIZE = 6
const PART_COL_SIZE = 2

/** TTBB-first order, then any custom / extra parts in project order. */
const orderedParts = computed(() => {
  const parts = project.value?.parts ?? []
  const used = new Set<string>()
  const out: typeof parts = []
  for (const name of ['tenor', 'lead', 'bari', 'bass'] as const) {
    const hit = parts.find((p) => p.name.toLowerCase() === name)
    if (hit) {
      out.push(hit)
      used.add(hit.id)
    }
  }
  for (const p of parts) {
    if (!used.has(p.id)) out.push(p)
  }
  return out
})

const showPartCarousel = computed(() => orderedParts.value.length > PART_PAGE_SIZE)
const maxPartPage = computed(() =>
  Math.max(0, orderedParts.value.length - PART_PAGE_SIZE),
)

/** Index into orderedParts for the left edge of the visible window (even-aligned). */
const partPage = ref(0)

function clampPartPage(raw: number): number {
  const max = maxPartPage.value
  let next = Math.max(0, Math.min(max, raw))
  // Keep columns paired (2 stacked chips).
  next -= next % PART_COL_SIZE
  if (next > max) next = Math.max(0, max - (max % PART_COL_SIZE))
  return next
}

function shiftPartPage(dir: -1 | 1): void {
  partPage.value = clampPartPage(partPage.value + dir * PART_COL_SIZE)
}

const visibleParts = computed(() => {
  const all = orderedParts.value
  if (all.length <= PART_PAGE_SIZE) return all
  const start = clampPartPage(partPage.value)
  return all.slice(start, start + PART_PAGE_SIZE)
})

/** Stacked pairs: [Tenor, Lead], [Bari, Bass], then custom pairs. */
const partColumns = computed(() => {
  const parts = visibleParts.value
  const cols: (typeof parts)[] = []
  for (let i = 0; i < parts.length; i += PART_COL_SIZE) {
    cols.push(parts.slice(i, i + PART_COL_SIZE))
  }
  return cols
})

const canPartPrev = computed(() => showPartCarousel.value && partPage.value > 0)
const canPartNext = computed(
  () => showPartCarousel.value && partPage.value < maxPartPage.value,
)

watch(
  () => orderedParts.value.map((p) => p.id).join(','),
  () => {
    partPage.value = clampPartPage(partPage.value)
  },
)

/** Keep the active part in the carousel window (e.g. after C / hotkey). */
watch(
  () => project.value?.view.activePartId,
  (id) => {
    if (!id || !showPartCarousel.value) return
    const idx = orderedParts.value.findIndex((p) => p.id === id)
    if (idx < 0) return
    const start = clampPartPage(partPage.value)
    if (idx >= start && idx < start + PART_PAGE_SIZE) return
    let page = idx - (idx % PART_COL_SIZE)
    if (page + PART_PAGE_SIZE > orderedParts.value.length) {
      page = clampPartPage(orderedParts.value.length - PART_PAGE_SIZE)
    }
    partPage.value = page
  },
)

const soundOpen = ref(false)
const soundWrap = ref<HTMLElement | null>(null)
const pitchSoundChoices = ref(listPitchPipeSoundChoices())

function partTitle(part: { id: string; name: string; hotkey?: string }): string {
  const hk = displayHotkeyForPart(part as never)
  if (isSheetSurface.value) {
    const on = partAudible(part.id)
    return tagRollTip(
      on ? `Hide ${part.name} on sheet (mute)` : `Show ${part.name} on sheet (unmute)`,
      hk,
    )
  }
  return tagRollTip(`Select ${part.name}`, hk)
}

function partAudible(partId: string): boolean {
  const mix = project.value?.mix
  if (!mix) return true
  return isPartAudible(partId, mix)
}

/** Sheet: toggle mute (and join solo bus if needed). Roll: select active part. */
function onPartChip(partId: string): void {
  if (!isSheetSurface.value) {
    store.setActivePart(partId)
    return
  }
  const mix = project.value?.mix ?? []
  store.patchPartMix(partId, sheetPartVisibilityMixPatch(partId, mix))
}

function refreshPitchChoices(): void {
  pitchSoundChoices.value = listPitchPipeSoundChoices()
  const p = project.value
  if (!p) return
  // Keep current selection visible even if lab voice was deleted.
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

/** Lower score = better match. Non-matches return Infinity. */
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
  // Prefer melodic bank 0, then lower bank/program for stable “best” picks.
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
  // Keep ranked order: one flat “Matches” group so the best hit is first / selected.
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
  <div
    v-if="project"
    class="media-bar"
    :class="{ 'media-expanded': mediaExpanded }"
    role="region"
    aria-label="Transport and sound"
  >
    <div class="side left">
      <div class="util-stack" role="group" aria-label="Mixer and sound">
        <button
          type="button"
          class="link-btn"
          :class="{ on: mixerOpen }"
          :aria-expanded="mixerOpen"
          :title="tagRollTip('Mixer')"
          @click="emit('mixer')"
        >
          Mixer
        </button>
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
      </div>

      <div class="zoom" role="group" aria-label="Zoom">
        <div class="zoom-axis" role="group" aria-label="Horizontal zoom">
          <button
            type="button"
            class="zoom-btn"
            aria-label="Zoom in time"
            :title="tagRollTip('Wider cells (time)')"
            @click="emit('nudgeTime', 4)"
          >
            +
          </button>
          <span class="zoom-lbl" title="Time zoom">W</span>
          <button
            type="button"
            class="zoom-btn"
            aria-label="Zoom out time"
            :title="tagRollTip('Narrower cells (time)')"
            @click="emit('nudgeTime', -2)"
          >
            −
          </button>
        </div>
        <div
          v-if="showPitchZoom"
          class="zoom-axis"
          role="group"
          aria-label="Vertical zoom"
        >
          <button
            type="button"
            class="zoom-btn"
            aria-label="Zoom in pitch"
            :title="tagRollTip('Taller cells (pitch)')"
            @click="emit('nudgePitch', 1)"
          >
            +
          </button>
          <span class="zoom-lbl" title="Pitch zoom">H</span>
          <button
            type="button"
            class="zoom-btn"
            aria-label="Zoom out pitch"
            :title="tagRollTip('Shorter cells (pitch)')"
            @click="emit('nudgePitch', -1)"
          >
            −
          </button>
        </div>
      </div>

      <div
        v-if="showLaneToggles"
        class="lane-toggles"
        role="group"
        aria-label="Bottom lanes"
      >
        <div class="lane-grid">
          <div class="lane-col">
            <button type="button" class="lane-tog" :class="{ on: !prefs.tagRollLyricsLaneCollapsed }"
              :aria-pressed="!prefs.tagRollLyricsLaneCollapsed"
              :title="tipByShortcutId('mode-lyrics', 'Show Lyrics lane')"
              @click="prefs.toggleTagRollLane('lyrics')">Lyrics</button>
            <button type="button" class="lane-tog" :class="{ on: !prefs.tagRollChordsLaneCollapsed }"
              :aria-pressed="!prefs.tagRollChordsLaneCollapsed"
              :title="tagRollTip('Show Sketch lane — optional harmony map')"
              @click="prefs.toggleTagRollLane('chords')">Sketch</button>
          </div>
          <div class="lane-col">
            <button type="button" class="lane-tog" :class="{ on: !prefs.tagRollDetectedLaneCollapsed }"
              :aria-pressed="!prefs.tagRollDetectedLaneCollapsed"
              :title="tagRollTip('Show Detected chords lane')"
              @click="prefs.toggleTagRollLane('detected')">Detected</button>
            <button type="button" class="lane-tog" :class="{ on: !prefs.tagRollExpressionLaneCollapsed }"
              :aria-pressed="!prefs.tagRollExpressionLaneCollapsed"
              :title="tagRollTip('Show Mods lane (tempo, fermata, ramps)')"
              @click="prefs.toggleTagRollLane('mods')">Mods</button>
          </div>
          <div class="lane-col">
            <button
              v-if="betaFeatures"
              type="button"
              class="lane-tog"
              :class="{ on: !prefs.tagRollCoachLaneCollapsed }"
              :aria-pressed="!prefs.tagRollCoachLaneCollapsed"
              :title="tagRollTip('Show Coach lane')"
              @click="prefs.toggleTagRollLane('coach')"
            >Coach</button>
            <InfoTips
              class="lane-howto"
              label="How to use bottom lanes"
              title="Sketch, Detected, Mods, Coach, and Lyrics"
            >
              <HarmonyHowToSections :sections="HARMONY_STRIP_HOWTO" />
            </InfoTips>
          </div>
        </div>
      </div>
    </div>

    <div class="transport" role="group" aria-label="Transport">
      <button
        type="button"
        class="tr-btn media-toggle"
        :aria-expanded="mediaExpanded"
        :title="mediaExpanded ? 'Hide mixer and lanes' : 'Show mixer and lanes'"
        :aria-label="mediaExpanded ? 'Hide mixer and lanes' : 'Show mixer and lanes'"
        @click="mediaExpanded = !mediaExpanded"
      >
        {{ mediaExpanded ? '▾' : '▴' }}
      </button>
      <button
        type="button"
        class="tr-btn"
        :title="tipByShortcutId('return-zero', 'Go to beginning')"
        aria-label="Go to beginning"
        @click="emit('beginning')"
      >
        <font-awesome-icon :icon="['fas', 'backward-step']" class="tr-ico" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="tr-btn"
        :title="tagRollTip('Previous measure')"
        aria-label="Previous measure"
        @click="emit('prevMeasure')"
      >
        <font-awesome-icon :icon="['fas', 'backward-fast']" class="tr-ico" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="tr-btn"
        :title="tagRollTip('Return to playback start')"
        aria-label="Return to playback start"
        @click="emit('returnOrigin')"
      >
        <font-awesome-icon :icon="['fas', 'rotate-left']" class="tr-ico" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="tr-btn primary"
        :title="
          props.playing
            ? tipByShortcutId('pause-enter', 'Play / pause in place')
            : tipByShortcutId('play-pause', 'Play')
        "
        :aria-label="props.playing ? 'Pause' : 'Play'"
        @click="emit('playPause')"
      >
        <font-awesome-icon
          :icon="props.playing ? ['fas', 'pause'] : ['fas', 'play']"
          class="tr-ico"
          aria-hidden="true"
        />
      </button>
      <button
        type="button"
        class="tr-btn"
        :title="tipByShortcutId('stop', 'Stop — return to playback start')"
        aria-label="Stop"
        @click="emit('stop')"
      >
        <font-awesome-icon :icon="['fas', 'stop']" class="tr-ico" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="tr-btn"
        :title="tagRollTip('Next measure')"
        aria-label="Next measure"
        @click="emit('nextMeasure')"
      >
        <font-awesome-icon :icon="['fas', 'forward-fast']" class="tr-ico" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="tr-btn stack"
        :title="tipByShortcutId('hear-stack', 'Play stack')"
        aria-label="Play stack"
        @click="emit('hearStack')"
      >
        <font-awesome-icon :icon="['fas', 'layer-group']" class="tr-ico" aria-hidden="true" />
      </button>
    </div>

    <div class="side right">
      <div
        class="parts"
        role="group"
        :aria-label="isSheetSurface ? 'Part visibility' : 'Active part'"
      >
        <button
          v-if="showPartCarousel"
          type="button"
          class="part-nav"
          :disabled="!canPartPrev"
          :title="tagRollTip('Previous parts')"
          aria-label="Previous parts"
          @click="shiftPartPage(-1)"
        >
          <font-awesome-icon :icon="['fas', 'chevron-left']" class="nav-ico" aria-hidden="true" />
        </button>
        <div class="part-grid">
          <div
            v-for="(col, ci) in partColumns"
            :key="ci"
            class="part-col"
          >
            <div v-for="part in col" :key="part.id" class="chip-wrap">
              <button
                type="button"
                class="chip"
                :class="
                  isSheetSurface
                    ? { on: partAudible(part.id), muted: !partAudible(part.id) }
                    : { on: project.view.activePartId === part.id }
                "
                :style="{ '--part': part.color }"
                :title="partTitle(part)"
                :aria-pressed="isSheetSurface ? partAudible(part.id) : project.view.activePartId === part.id"
                @click="onPartChip(part.id)"
              >
                <span class="chip-name">{{ part.name }}</span>
                <kbd v-if="displayHotkeyForPart(part)" class="chip-key">{{
                  displayHotkeyForPart(part)
                }}</kbd>
              </button>
            </div>
          </div>
        </div>
        <button
          v-if="showPartCarousel"
          type="button"
          class="part-nav"
          :disabled="!canPartNext"
          :title="tagRollTip('More parts')"
          aria-label="More parts"
          @click="shiftPartPage(1)"
        >
          <font-awesome-icon :icon="['fas', 'chevron-right']" class="nav-ico" aria-hidden="true" />
        </button>
        <button
          v-if="showFocusPart"
          type="button"
          class="focus-btn"
          :class="{ on: project.view.focusActivePart }"
          :title="tagRollTip('Only edit the current part — others show as ghosts but still play')"
          :aria-pressed="project.view.focusActivePart"
          aria-label="Current part only"
          @click="store.setFocusActivePart(!project.view.focusActivePart)"
        >
          <font-awesome-icon :icon="['fas', 'eye']" class="focus-ico" aria-hidden="true" />
        </button>
      </div>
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

<style scoped>
.media-bar {
  display: grid;
  grid-template-columns: minmax(0, auto) minmax(min-content, 1fr) minmax(0, auto);
  grid-template-areas: 'left transport right';
  align-items: center;
  column-gap: 0.75rem;
  row-gap: 0.4rem;
  flex: 0 0 auto;
  padding: 0.4rem 0.75rem calc(0.4rem + env(safe-area-inset-bottom, 0));
  border-top: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface) 92%, var(--bg, var(--surface)));
  overflow: visible;
  position: relative;
  z-index: 30;
}
.side {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
}
.side.left {
  grid-area: left;
  justify-content: flex-start;
  /* Lane toggles sit beside Mixer/Sound/W/H; wrap under only when the cluster is tight. */
  flex-wrap: wrap;
  row-gap: 0.35rem;
}
.side.right {
  grid-area: right;
  justify-content: flex-end;
}
.transport {
  grid-area: transport;
  display: inline-flex;
  flex-wrap: nowrap;
  align-items: center;
  justify-content: center;
  justify-self: center;
  gap: 0.35rem;
  /* Keep the control cluster intact — wrap the whole bar row, not individual buttons. */
  flex-shrink: 0;
}
.lane-toggles {
  display: inline-flex;
  align-items: stretch;
  min-width: 0;
  padding-left: 0.45rem;
  border-left: 1px solid var(--border);
}
.util-stack {
  display: inline-flex;
  flex-direction: column;
  gap: 0.2rem;
}
.zoom {
  display: inline-flex;
  align-items: stretch;
  gap: 0.25rem;
  padding-left: 0.45rem;
  border-left: 1px solid var(--border);
}
.zoom-axis {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 0.05rem;
  padding: 0.1rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--bg, var(--surface)) 55%, var(--surface));
}
.zoom-lbl {
  min-width: 0.9rem;
  text-align: center;
  font-size: 0.58rem;
  font-weight: 750;
  letter-spacing: 0.04em;
  color: var(--muted);
  user-select: none;
  line-height: 1;
}
.zoom-btn {
  min-width: 1.45rem;
  min-height: 1.35rem;
  padding: 0;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
}
.zoom-btn:hover {
  background: color-mix(in srgb, var(--accent) 12%, transparent);
}
.lane-grid { display: inline-flex; align-items: stretch; gap: 0.28rem; }
.lane-col { display: inline-flex; flex-direction: column; gap: 0.2rem; }
.lane-tog {
  display: inline-flex; align-items: center; justify-content: center;
  flex: 1 1 auto; min-height: 1.55rem; min-width: 3.6rem; padding: 0.1rem 0.4rem;
  border: 1px solid var(--border); border-radius: 8px; background: var(--surface);
  color: var(--muted); font: inherit; font-size: 0.7rem; font-weight: 700;
  letter-spacing: 0.02em; cursor: pointer; white-space: nowrap;
}
.lane-tog:hover {
  color: var(--text);
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
}
.lane-tog.on {
  color: var(--text);
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
}
/* Match the lane toggles: same min width, shape and height, even when the
   Coach button above is hidden (the column then holds only this button). */
.lane-howto { flex: 1 1 auto; display: flex; align-items: stretch; min-width: 3.6rem; }
.lane-howto :deep(.info-tips-btn) {
  width: 100%; min-height: 1.55rem; height: auto; font-size: 0.82rem;
  border-radius: 8px;
}

.parts {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
}
.part-grid {
  display: inline-flex;
  align-items: stretch;
  gap: 0.3rem;
}
.part-col {
  display: inline-flex;
  flex-direction: column;
  gap: 0.2rem;
}
.part-nav {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  align-self: stretch;
  min-width: 1.55rem;
  padding: 0.1rem;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  cursor: pointer;
}
.part-nav:disabled {
  opacity: 0.35;
  cursor: default;
}
.part-nav:not(:disabled):hover {
  background: color-mix(in srgb, var(--accent) 12%, var(--surface));
}
.nav-ico {
  width: 0.7rem;
  height: 0.7rem;
}
.focus-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  align-self: stretch;
  min-width: 2rem;
  min-height: 2rem;
  padding: 0.2rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--muted);
  cursor: pointer;
}
.focus-btn:hover {
  color: var(--text);
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
}
.focus-btn.on {
  color: var(--accent);
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
}
.focus-ico {
  width: 0.95rem;
  height: 0.95rem;
}
.chip-wrap {
  display: inline-flex;
  align-items: stretch;
  border-radius: 8px;
  border: 1px solid var(--border);
  overflow: hidden;
  background: var(--surface);
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  min-height: 26px;
  min-width: 4.2rem;
  padding: 0.05rem 0.4rem;
  border: none;
  background: color-mix(in srgb, var(--part, var(--accent)) 14%, var(--surface));
  color: var(--text);
  font: inherit;
  font-size: 0.74rem;
  font-weight: 650;
  cursor: pointer;
}
.chip.on {
  background: color-mix(in srgb, var(--part, var(--accent)) 28%, var(--surface));
  box-shadow: inset 0 -2px 0 var(--part, var(--accent));
}
.chip.muted {
  opacity: 0.42;
  filter: grayscale(0.35);
  box-shadow: none;
  background: color-mix(in srgb, var(--part, var(--accent)) 6%, var(--surface));
  color: var(--muted);
}
.chip-name {
  max-width: 3.6rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chip-key {
  font-size: 0.6rem;
  font-weight: 700;
  padding: 0.02rem 0.18rem;
  border-radius: 3px;
  border: 1px solid var(--border);
  background: var(--bg, var(--surface));
  color: var(--muted);
}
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
.view-hint {
  margin: 0;
  font-size: 0.78rem;
  color: var(--muted);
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
.tr-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 2.55rem;
  min-height: 2.55rem;
  padding: 0.2rem 0.4rem;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  line-height: 1;
  cursor: pointer;
}
.tr-ico {
  width: 0.95rem;
  height: 0.95rem;
}
.tr-btn.primary {
  min-width: 3rem;
  min-height: 2.85rem;
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
  color: var(--accent);
}
.tr-btn.primary .tr-ico {
  width: 1.1rem;
  height: 1.1rem;
}
.tr-btn.stack {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
  color: var(--accent);
}
.tr-btn:active {
  transform: translateY(1px);
}
</style>
