<script setup lang="ts">
/**
 * Browse filter chips and anchored filter sheets (arranger, type, collection, year, title, cached).
 */
import {
  mergeBrowseCollectionOptions,
} from '../lib/collections'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { CatalogFilters } from '../search/filters'
import { cachedFilterChipLabel, isOfflineBrowseFilterActive } from '../lib/offlineReadiness'
import { getCatalogNewClearedDate } from '../lib/catalogNew'
import SearchChipsSheets from './SearchChipsSheets.vue'
import { visualPxToLayoutPx } from '../lib/uiScale'

const props = defineProps<{
  /** Filter sheet open state. */
  open: boolean
  filters: CatalogFilters
  years: number[]
  arrangers: string[]
  types: string[]
  collections: string[]
  /** User-defined collections shown after catalog series. */
  userCollections?: Array<{ id: string; name: string }>
}>()

const emit = defineEmits<{
  patch: [Partial<CatalogFilters>]
  clear: []
}>()

const collectionOptions = computed(() =>
  mergeBrowseCollectionOptions(props.collections, props.userCollections ?? []),
)

/** Catalog series stay pinned; custom collections page in ~2-line chunks. */
const COLLECTION_SHEET_PAGE_SIZE = 6
const collectionSheetPage = ref(0)

const catalogCollectionOptions = computed(() => collectionOptions.value.filter((c) => !c.custom))
const customCollectionOptions = computed(() => collectionOptions.value.filter((c) => c.custom))

const customCollectionPageCount = computed(() =>
  Math.max(1, Math.ceil(customCollectionOptions.value.length / COLLECTION_SHEET_PAGE_SIZE)),
)

const showCustomCollectionPager = computed(
  () => customCollectionOptions.value.length > COLLECTION_SHEET_PAGE_SIZE,
)

const pagedCustomCollectionOptions = computed(() => {
  const start = collectionSheetPage.value * COLLECTION_SHEET_PAGE_SIZE
  return customCollectionOptions.value.slice(start, start + COLLECTION_SHEET_PAGE_SIZE)
})

watch(customCollectionPageCount, (n) => {
  if (collectionSheetPage.value > n - 1) {
    collectionSheetPage.value = Math.max(0, n - 1)
  }
})

const sheet = ref<'arranger' | 'type' | 'collection' | 'year' | 'title' | 'cached' | null>(null)
const chipsWrap = ref<HTMLElement | null>(null)
/** Bottom of the filter chips in viewport coords — sheets stretch up to here on mobile. */
const sheetAnchorTop = ref<number | null>(null)

function measureSheetAnchor(): void {
  if (typeof window === 'undefined') return
  if (window.matchMedia('(min-width: 768px)').matches) {
    sheetAnchorTop.value = null
    return
  }
  const el = chipsWrap.value
  if (!el) {
    sheetAnchorTop.value = null
    return
  }
  // CSS --sheet-anchor-top is layout px; GBR is visual under html zoom.
  const bottom = visualPxToLayoutPx(el.getBoundingClientRect().bottom)
  // If chips scrolled off-screen, fall back to default sheet height.
  sheetAnchorTop.value = bottom > 48 ? Math.round(bottom) : null
}

function openSheet(kind: 'arranger' | 'type' | 'collection' | 'year' | 'title' | 'cached'): void {
  // Measure before opening so the panel mounts already anchored (enter animation uses final layout).
  measureSheetAnchor()
  sheet.value = kind
}

watch(sheet, (openSheet) => {
  if (!openSheet) {
    sheetAnchorTop.value = null
    return
  }
  if (openSheet === 'collection') collectionSheetPage.value = 0
  // Re-measure after paint in case layout shifted.
  void nextTick(() => measureSheetAnchor())
})

function onViewportChange(): void {
  if (sheet.value) measureSheetAnchor()
}

onMounted(() => {
  window.addEventListener('resize', onViewportChange)
  window.visualViewport?.addEventListener('resize', onViewportChange)
  window.visualViewport?.addEventListener('scroll', onViewportChange)
})

onUnmounted(() => {
  window.removeEventListener('resize', onViewportChange)
  window.visualViewport?.removeEventListener('resize', onViewportChange)
  window.visualViewport?.removeEventListener('scroll', onViewportChange)
})


function filtersActive(f: CatalogFilters): boolean {
  return (
    f.arrangers.length > 0 ||
    f.yearMin != null ||
    f.yearMax != null ||
    f.postedSince != null ||
    f.requirePostedAt ||
    f.hasSheet === true ||
    f.hasAudio === true ||
    f.cached != null ||
    f.rated === true ||
    f.types.length > 0 ||
    f.collections.length > 0 ||
    f.titleLetters.length > 0
  )
}

function removeTitleLetter(letter: string): void {
  emit('patch', { titleLetters: props.filters.titleLetters.filter((x) => x !== letter) })
}

const hasActive = computed(() => filtersActive(props.filters))

const offlineBrowseActive = computed(() => isOfflineBrowseFilterActive(props.filters))

const sheetChipTitle = computed(() =>
  offlineBrowseActive.value
    ? 'Only show tags with sheet music cached on this device'
    : 'Only show tags that have sheet music',
)

const audioChipTitle = computed(() =>
  offlineBrowseActive.value
    ? 'Only show tags with learning tracks cached on this device'
    : 'Only show tags that have learning tracks',
)

const offlineChipLabel = computed(() => {
  const suffix = cachedFilterChipLabel(props.filters.cached)
  return suffix ? `Cached: ${suffix}` : 'Cached on device'
})

const offlineChipTitle =
  'Filter by files cached on this device (any sheet/audio blob; not always Mix-ready)'

const yearChipLabel = computed(() => {
  const { yearMin, yearMax } = props.filters
  if (yearMin != null && yearMax != null) {
    return yearMin === yearMax ? String(yearMin) : `${yearMin}–${yearMax}`
  }
  if (yearMin != null) return `${yearMin}+`
  if (yearMax != null) return `–${yearMax}`
  return 'Year'
})

function toggleSheet(): void {
  emit('patch', { hasSheet: props.filters.hasSheet === true ? null : true })
}
function toggleAudio(): void {
  emit('patch', { hasAudio: props.filters.hasAudio === true ? null : true })
}
function toggleRated(): void {
  emit('patch', { rated: props.filters.rated === true ? null : true })
}
function toggleRequirePostedAt(): void {
  emit('patch', { requirePostedAt: !props.filters.requirePostedAt })
}
function toggleOriginNew(): void {
  if (props.filters.postedSince != null) {
    emit('patch', { postedSince: null })
    return
  }
  emit('patch', { postedSince: getCatalogNewClearedDate() })
}
function removeArranger(a: string): void {
  emit('patch', { arrangers: props.filters.arrangers.filter((x) => x !== a) })
}
</script>

<template>
  <div ref="chipsWrap" class="chips-wrap">
    <div v-show="open" class="chip-row" role="toolbar" aria-label="Search filters">
      <button
        type="button"
        class="chip chip-icon"
        :class="{ on: filters.postedSince != null }"
        :aria-pressed="filters.postedSince != null"
        title="New on barbershoptags.com since you last checked"
        aria-label="New on barbershoptags.com since you last checked"
        @click="toggleOriginNew"
      >
        <svg class="chip-ico" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <path
            fill="currentColor"
            d="M12 2.2 13.6 8.4 19.8 10 13.6 11.6 12 17.8 10.4 11.6 4.2 10 10.4 8.4 12 2.2Zm6.5 11.3 1 3.5 3.5 1-3.5 1-1 3.5-1-3.5-3.5-1 3.5-1 1-3.5ZM5.8 3.5l.7 2.3 2.3.7-2.3.7-.7 2.3-.7-2.3-2.3-.7 2.3-.7.7-2.3Z"
          />
        </svg>
        <span>New</span>
      </button>
      <button
        type="button"
        class="chip"
        :class="{ on: filters.requirePostedAt }"
        :aria-pressed="filters.requirePostedAt"
        title="Hide tags with no origin post date (Unknown date). Turn off to include them."
        @click="toggleRequirePostedAt"
      >
        Dated
      </button>
      <button
        type="button"
        class="chip"
        :class="{ on: filters.hasSheet === true }"
        :aria-pressed="filters.hasSheet === true"
        :title="sheetChipTitle"
        @click="toggleSheet"
      >
        Has sheet
      </button>
      <button
        type="button"
        class="chip"
        :class="{ on: filters.hasAudio === true }"
        :aria-pressed="filters.hasAudio === true"
        :title="audioChipTitle"
        @click="toggleAudio"
      >
        Has audio
      </button>
      <button
        type="button"
        class="chip"
        :class="{ on: filters.rated === true }"
        :aria-pressed="filters.rated === true"
        title="Only show tags you have rated on this device"
        @click="toggleRated"
      >
        Rated
      </button>
      <button
        type="button"
        class="chip"
        :class="{ on: filters.cached != null }"
        :title="offlineChipTitle"
        @click="openSheet('cached')"
      >
        {{ offlineChipLabel }}
      </button>
      <button
        type="button"
        class="chip"
        :class="{ on: filters.yearMin != null || filters.yearMax != null }"
        title="Filter by calendar year range"
        @click="openSheet('year')"
      >
        {{ yearChipLabel }}
      </button>
      <button
        type="button"
        class="chip"
        :class="{ on: filters.titleLetters.length > 0 }"
        title="Filter by title initial"
        @click="openSheet('title')"
      >
        Title{{ filters.titleLetters.length ? ` (${filters.titleLetters.length})` : '' }}
      </button>
      <button
        type="button"
        class="chip"
        :class="{ on: filters.arrangers.length > 0 }"
        title="Filter by arranger"
        @click="openSheet('arranger')"
      >
        Arranger{{ filters.arrangers.length ? ` (${filters.arrangers.length})` : '' }}
      </button>
      <button
        v-if="types.length"
        type="button"
        class="chip"
        :class="{ on: filters.types.length > 0 }"
        title="Filter by tag type"
        @click="openSheet('type')"
      >
        Type{{ filters.types.length ? ` (${filters.types.length})` : '' }}
      </button>
      <button
        v-if="collectionOptions.length"
        type="button"
        class="chip"
        :class="{ on: filters.collections.length > 0 }"
        title="Filter by collection"
        @click="openSheet('collection')"
      >
        Collection{{ filters.collections.length ? ` (${filters.collections.length})` : '' }}
      </button>
      <button
        v-if="hasActive"
        type="button"
        class="chip clear"
        title="Remove all active filters"
        @click="$emit('clear')"
      >
        Clear filters
      </button>
    </div>

    <div v-if="open && filters.arrangers.length" class="active">
      <button
        v-for="a in filters.arrangers"
        :key="'a-' + a"
        type="button"
        class="chip on sm"
        :title="`Remove arranger filter: ${a}`"
        @click="removeArranger(a)"
      >
        {{ a }} ✕
      </button>
    </div>

    <div v-if="open && filters.postedSince" class="active">
      <button
        type="button"
        class="chip on sm"
        :title="`Remove new-on-origin filter (since ${filters.postedSince})`"
        @click="emit('patch', { postedSince: null })"
      >
        New since {{ filters.postedSince }} ✕
      </button>
    </div>

    <div v-if="open && filters.titleLetters.length" class="active">
      <button
        v-for="letter in filters.titleLetters"
        :key="'tl-' + letter"
        type="button"
        class="chip on sm"
        :title="`Remove title letter filter: ${letter}`"
        @click="removeTitleLetter(letter)"
      >
        Title {{ letter }} ✕
      </button>
    </div>

    <SearchChipsSheets
      :sheet="sheet"
      :filters="filters"
      :years="years"
      :arrangers="arrangers"
      :types="types"
      :catalog-collection-options="catalogCollectionOptions"
      :paged-custom-collection-options="pagedCustomCollectionOptions"
      :show-custom-collection-pager="showCustomCollectionPager"
      :collection-sheet-page="collectionSheetPage"
      :custom-collection-page-count="customCollectionPageCount"
      :sheet-anchor-top="sheetAnchorTop"
      @patch="emit('patch', $event)"
      @close="sheet = null"
      @update:collection-sheet-page="collectionSheetPage = $event"
    />
  </div>
</template>

<style scoped>
.chips-wrap {
  display: grid;
  gap: 0.45rem;
}
.chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  padding-bottom: 0.15rem;
}
.active {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}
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
.chip:disabled {
  opacity: 0.55;
}
.chip.custom,
.chip-icon {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}
.chip-ico {
  flex-shrink: 0;
}
.chip.on {
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
  border-color: var(--accent);
  color: var(--accent-hover);
  font-weight: 600;
}
.chip.dim {
  opacity: 0.75;
}
.chip.clear {
  color: var(--danger);
  border-color: color-mix(in srgb, var(--danger) 35%, var(--border));
}
.chip.sm {
  min-height: 34px;
  font-size: 0.8rem;
}
@media (min-width: 768px) {
  .chip {
    min-height: 44px;
  }
}
</style>
