<script setup lang="ts">
/**
 * Filter sheets anchored under SearchChips (cached, year, title, arranger, type, collection).
 */
import { computed, ref, watch } from 'vue'
import {
  arrangersByLastInitial,
  formatArrangerLastFirst,
  TITLE_LETTER_FILTER_OPTIONS,
} from '../search/browse'
import type { CatalogFilters } from '../search/filters'
import type { CachedFilter } from '../lib/offlineReadiness'
import CustomCollectionMark from './CustomCollectionMark.vue'
import FilterSheet from './FilterSheet.vue'

export type SearchChipSheet =
  | 'arranger'
  | 'type'
  | 'collection'
  | 'year'
  | 'title'
  | 'cached'
  | null

const props = defineProps<{
  sheet: SearchChipSheet
  filters: CatalogFilters
  years: number[]
  arrangers: string[]
  types: string[]
  catalogCollectionOptions: Array<{ id: string; label: string; custom?: boolean }>
  pagedCustomCollectionOptions: Array<{ id: string; label: string; custom?: boolean }>
  showCustomCollectionPager: boolean
  collectionSheetPage: number
  customCollectionPageCount: number
  sheetAnchorTop: number | null
}>()

const emit = defineEmits<{
  patch: [Partial<CatalogFilters>]
  close: []
  'update:collectionSheetPage': [number]
}>()

const arrangerQ = ref('')
const arrangerLetter = ref<string | null>(null)

watch(
  () => props.sheet,
  (openSheet) => {
    if (openSheet !== 'arranger') {
      arrangerLetter.value = null
      arrangerQ.value = ''
    }
  },
)

const arrangerGroups = computed(() => arrangersByLastInitial(props.arrangers))

const filteredArrangerGroups = computed(() => {
  const q = arrangerQ.value.trim().toLowerCase()
  let groups = arrangerGroups.value
  if (arrangerLetter.value) {
    groups = groups.filter((g) => g.letter === arrangerLetter.value)
  }
  if (!q) return groups
  return groups
    .map((g) => ({
      letter: g.letter,
      names: g.names.filter(
        (a) =>
          a.toLowerCase().includes(q) ||
          formatArrangerLastFirst(a).toLowerCase().includes(q),
      ),
    }))
    .filter((g) => g.names.length)
})

function closeSheet(): void {
  emit('close')
}

function setCached(raw: string): void {
  emit('patch', { cached: (raw || null) as CachedFilter })
  closeSheet()
}
function setYearMin(raw: string): void {
  const yearMin = raw === '' ? null : Number(raw)
  let yearMax = props.filters.yearMax
  if (yearMin != null && yearMax != null && yearMin > yearMax) yearMax = yearMin
  emit('patch', { yearMin, yearMax })
}
function setYearMax(raw: string): void {
  const yearMax = raw === '' ? null : Number(raw)
  let yearMin = props.filters.yearMin
  if (yearMin != null && yearMax != null && yearMin > yearMax) yearMin = yearMax
  emit('patch', { yearMin, yearMax })
}
function clearYearRange(): void {
  emit('patch', { yearMin: null, yearMax: null })
}
function toggleArranger(a: string): void {
  const arrangers = props.filters.arrangers.includes(a)
    ? props.filters.arrangers.filter((x) => x !== a)
    : [...props.filters.arrangers, a]
  emit('patch', { arrangers })
}
function toggleType(t: string): void {
  const types = props.filters.types.includes(t)
    ? props.filters.types.filter((x) => x !== t)
    : [...props.filters.types, t]
  emit('patch', { types })
}
function toggleCollection(c: string): void {
  const collections = props.filters.collections.includes(c)
    ? props.filters.collections.filter((x) => x !== c)
    : [...props.filters.collections, c]
  emit('patch', { collections })
}
function toggleTitleLetter(letter: string): void {
  const titleLetters = props.filters.titleLetters.includes(letter)
    ? props.filters.titleLetters.filter((x) => x !== letter)
    : [...props.filters.titleLetters, letter]
  emit('patch', { titleLetters })
}

function closeArranger(): void {
  arrangerLetter.value = null
  arrangerQ.value = ''
  closeSheet()
}
</script>

<template>
  <FilterSheet
    :open="sheet === 'cached'"
    title="Cached files on this device"
    :anchor-top="sheetAnchorTop"
    @close="closeSheet"
  >
    <p class="hint">
      Filters by files already on this phone. Cached sheets or audio do not guarantee a full
      offline Mix (tracks may still be missing).
    </p>
    <label class="cached-field">
      <span>Cached on device</span>
      <select
        :value="filters.cached ?? ''"
        aria-label="Cached on device"
        @change="setCached(($event.target as HTMLSelectElement).value)"
      >
        <option value="">No filter</option>
        <option value="any">Has any cached files</option>
        <option value="sheets">Has cached sheet files</option>
        <option value="audio">Has cached audio files</option>
        <option value="both">Has cached sheet + audio</option>
        <option value="none">No cached files</option>
      </select>
    </label>
  </FilterSheet>

  <FilterSheet
    :open="sheet === 'year'"
    title="Year range"
    :anchor-top="sheetAnchorTop"
    @close="closeSheet"
  >
    <p class="hint">Inclusive calendar years. Tags without a year are hidden when a range is set.</p>
    <div class="year-row">
      <label class="year-field">
        <span>From</span>
        <select
          :value="filters.yearMin ?? ''"
          aria-label="Year from"
          @change="setYearMin(($event.target as HTMLSelectElement).value)"
        >
          <option value="">Any</option>
          <option v-for="y in years" :key="'min-' + y" :value="y">{{ y }}</option>
        </select>
      </label>
      <label class="year-field">
        <span>To</span>
        <select
          :value="filters.yearMax ?? ''"
          aria-label="Year to"
          @change="setYearMax(($event.target as HTMLSelectElement).value)"
        >
          <option value="">Any</option>
          <option v-for="y in years" :key="'max-' + y" :value="y">{{ y }}</option>
        </select>
      </label>
    </div>
    <button
      v-if="filters.yearMin != null || filters.yearMax != null"
      type="button"
      class="btn"
      @click="clearYearRange"
    >
      Clear year range
    </button>
  </FilterSheet>

  <FilterSheet
    :open="sheet === 'title'"
    title="Title (initial)"
    :anchor-top="sheetAnchorTop"
    @close="closeSheet"
  >
    <div class="opts wrap">
      <button
        v-for="letter in TITLE_LETTER_FILTER_OPTIONS"
        :key="letter"
        type="button"
        class="chip"
        :class="{ on: filters.titleLetters.includes(letter) }"
        @click="toggleTitleLetter(letter)"
      >
        {{ letter }}
      </button>
    </div>
  </FilterSheet>

  <FilterSheet
    :open="sheet === 'arranger'"
    title="Arranger (by last name)"
    :anchor-top="sheetAnchorTop"
    @close="closeArranger"
  >
    <input
      v-model="arrangerQ"
      type="search"
      class="search"
      placeholder="Search arrangers"
      aria-label="Search arrangers"
    />
    <div class="letter-rail" role="toolbar" aria-label="Last name A–Z">
      <button
        type="button"
        class="chip sm"
        :class="{ on: arrangerLetter == null }"
        @click="arrangerLetter = null"
      >
        All
      </button>
      <button
        v-for="g in arrangerGroups"
        :key="g.letter"
        type="button"
        class="chip sm"
        :class="{ on: arrangerLetter === g.letter }"
        @click="arrangerLetter = g.letter"
      >
        {{ g.letter }}
      </button>
    </div>
    <div class="arranger-groups">
      <div v-for="g in filteredArrangerGroups" :key="g.letter" class="arranger-group">
        <h3 class="arranger-letter">{{ g.letter }}</h3>
        <div class="opts wrap">
          <button
            v-for="a in g.names"
            :key="a"
            type="button"
            class="chip"
            :class="{ on: filters.arrangers.includes(a) }"
            @click="toggleArranger(a)"
          >
            {{ formatArrangerLastFirst(a) }}
          </button>
        </div>
      </div>
      <p v-if="!filteredArrangerGroups.length" class="empty-arr">No arrangers match.</p>
    </div>
  </FilterSheet>

  <FilterSheet
    :open="sheet === 'type'"
    title="Type"
    :anchor-top="sheetAnchorTop"
    @close="closeSheet"
  >
    <div class="opts wrap">
      <button
        v-for="t in types"
        :key="t"
        type="button"
        class="chip"
        :class="{ on: filters.types.includes(t) }"
        @click="toggleType(t)"
      >
        {{ t }}
      </button>
    </div>
  </FilterSheet>

  <FilterSheet
    :open="sheet === 'collection'"
    title="Collection"
    :anchor-top="sheetAnchorTop"
    @close="closeSheet"
  >
    <div class="opts wrap collection-opts">
      <button
        v-for="c in catalogCollectionOptions"
        :key="c.id"
        type="button"
        class="chip"
        :class="{ on: filters.collections.includes(c.id) }"
        @click="toggleCollection(c.id)"
      >
        {{ c.label }}
      </button>
      <button
        v-for="c in pagedCustomCollectionOptions"
        :key="c.id"
        type="button"
        class="chip custom"
        :class="{ on: filters.collections.includes(c.id) }"
        @click="toggleCollection(c.id)"
      >
        <CustomCollectionMark />
        {{ c.label }}
      </button>
    </div>
    <div
      v-if="showCustomCollectionPager"
      class="collection-pager"
      role="group"
      aria-label="Your collection pages"
    >
      <button
        type="button"
        class="btn"
        :disabled="collectionSheetPage <= 0"
        aria-label="Previous collection page"
        @click="emit('update:collectionSheetPage', collectionSheetPage - 1)"
      >
        ← Prev
      </button>
      <span class="collection-page-ind" aria-live="polite">
        {{ collectionSheetPage + 1 }} / {{ customCollectionPageCount }}
      </span>
      <button
        type="button"
        class="btn"
        :disabled="collectionSheetPage >= customCollectionPageCount - 1"
        aria-label="Next collection page"
        @click="emit('update:collectionSheetPage', collectionSheetPage + 1)"
      >
        Next →
      </button>
    </div>
  </FilterSheet>
</template>

<style scoped>
.chip {
  flex: 0 0 auto;
  min-height: 40px;
  padding: 0.35rem 0.75rem;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface);
  font: inherit;
  font-size: 0.88rem;
  white-space: nowrap;
}
.chip.custom {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}
.chip.on {
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
  border-color: var(--accent);
  color: var(--accent-hover);
  font-weight: 600;
}
.chip.sm {
  min-height: 34px;
  font-size: 0.8rem;
}
.hint {
  margin: 0 0 0.5rem;
  color: var(--muted);
  font-size: 0.9rem;
}
.opts.wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  padding: 0.15rem 0.1rem;
}
.collection-opts {
  --collection-chip-row: calc(40px + 2px);
  max-height: calc(var(--collection-chip-row) * 2 + 0.4rem + 0.3rem);
  overflow: hidden;
  align-content: flex-start;
  padding: 0.15rem 0.1rem;
  margin-bottom: 0.55rem;
  box-sizing: border-box;
}
.collection-pager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}
.collection-pager .btn {
  min-height: 36px;
  padding: 0.3rem 0.65rem;
  font-size: 0.85rem;
}
.collection-page-ind {
  font-size: 0.85rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--muted);
  min-width: 3.5rem;
  text-align: center;
}
.year-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}
.year-field {
  display: grid;
  gap: 0.35rem;
  font-size: 0.85rem;
  color: var(--muted);
}
.year-field select {
  min-height: 44px;
  padding: 0.45rem 0.65rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  font: inherit;
  font-size: 16px;
  background: var(--surface);
  color: inherit;
}
.cached-field {
  display: grid;
  gap: 0.35rem;
  color: var(--muted);
  font-size: 0.85rem;
}
.cached-field select {
  min-height: 44px;
  padding: 0.45rem 0.65rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 16px;
}
.search {
  width: 100%;
  min-height: 44px;
  margin-bottom: 0.65rem;
  padding: 0.55rem 0.75rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  font: inherit;
  font-size: 16px;
  box-sizing: border-box;
}
.letter-rail {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin-bottom: 0.75rem;
  max-height: 7rem;
  overflow: auto;
}
.arranger-groups {
  display: grid;
  gap: 0.85rem;
  max-height: min(50vh, 28rem);
  overflow: auto;
}
.arranger-letter {
  margin: 0 0 0.35rem;
  font-size: 0.85rem;
  color: var(--muted);
  letter-spacing: 0.04em;
}
.empty-arr {
  margin: 0;
  color: var(--muted);
}
.btn {
  min-height: 40px;
  padding: 0.35rem 0.75rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  font: inherit;
  cursor: pointer;
  color: inherit;
}
@media (min-width: 768px) {
  .chip {
    min-height: 44px;
  }
  .collection-opts {
    --collection-chip-row: calc(44px + 2px);
  }
}
</style>
