<script setup lang="ts">
/**
 * Browse jump rail: ↑, section/collection keys, optional A–Z collapse.
 */
import CustomCollectionMark from '../CustomCollectionMark.vue'
import { ref } from 'vue'
import JumpRailLabel from '../JumpRailLabel.vue'

defineProps<{
  showMidRestoreSkeleton: boolean
  sortMode: string
  titleJumpCollapsible: boolean
  jumpRailCollapsed: boolean
  jumpTopDisabled: boolean
  jumpTopTitle: string
  singleJumpGroup: boolean
  jumpRailStatus: string
  showCollectionJumpPager: boolean
  collectionJumpPageCount: number
  collectionJumpKeys: readonly string[]
  pagedCollectionJumpKeys: readonly string[]
  browseJumpKeys: readonly string[]
  jumpKeysStyle: Record<string, string> | undefined
  bindCollectionStripHost: (el: unknown) => void
  bindCollectionMeasureEl: (el: unknown) => void
  isCustomJumpKey: (key: string) => boolean
  jumpKeyLabels: (key: string) => { full: string; compact: string }
  jumpSectionTip: (key: string) => string
}>()

const titleJumpExpanded = defineModel<boolean>('titleJumpExpanded', { required: true })
const collectionJumpPage = defineModel<number>('collectionJumpPage', { required: true })

const emit = defineEmits<{
  jumpTopPointerDown: [e: PointerEvent]
  jumpTopPointerEnd: []
  jumpTopClick: []
  jumpTopHold: []
  jumpToSection: [key: string]
}>()

const jumpRailEl = ref<HTMLElement | null>(null)
defineExpose({ jumpRailEl })
</script>

<template>
  <nav
    ref="jumpRailEl"
    class="jump-rail"
    :class="{
      'jump-rail-fit': sortMode === 'collection',
      'jump-rail-collapsible': titleJumpCollapsible,
      'jump-rail-collapsed': jumpRailCollapsed,
    }"
    :aria-hidden="showMidRestoreSkeleton || undefined"
    :aria-label="showMidRestoreSkeleton ? undefined : 'Jump to section'"
  >
    <button
      type="button"
      class="jump jump-top"
      :disabled="jumpTopDisabled"
      :title="jumpTopTitle"
      :aria-label="jumpTopTitle"
      @pointerdown="emit('jumpTopPointerDown', $event)"
      @pointerup="emit('jumpTopPointerEnd')"
      @pointercancel="emit('jumpTopPointerEnd')"
      @click="emit('jumpTopClick')"
      @dblclick.prevent="emit('jumpTopHold')"
      @contextmenu.prevent
    >
      ↑
    </button>
    <p v-if="singleJumpGroup" class="jump-rail-status" role="status">
      {{ jumpRailStatus }}
    </p>
    <template v-else-if="!jumpRailCollapsed">
      <div
        v-if="sortMode === 'collection'"
        class="collection-strip"
        :class="{ paged: showCollectionJumpPager }"
        role="group"
        :aria-label="
          showCollectionJumpPager
            ? `Collection page ${collectionJumpPage + 1} of ${collectionJumpPageCount}`
            : 'Collections'
        "
      >
        <button
          v-if="showCollectionJumpPager"
          type="button"
          class="collection-strip-nav"
          :disabled="collectionJumpPage <= 0"
          aria-label="Previous collections"
          @click="collectionJumpPage--"
        >
          <span aria-hidden="true">‹</span>
        </button>
        <div :ref="bindCollectionStripHost" class="collection-strip-body">
          <div
            :ref="bindCollectionMeasureEl"
            class="collection-measure"
            aria-hidden="true"
          >
            <span
              v-for="key in collectionJumpKeys"
              :key="key"
              class="jump"
              :class="{ custom: isCustomJumpKey(key) }"
            >
              <CustomCollectionMark v-if="isCustomJumpKey(key)" />
              <JumpRailLabel v-bind="jumpKeyLabels(key)" />
            </span>
          </div>
          <div class="collection-page jump-keys-collection">
            <button
              v-for="key in pagedCollectionJumpKeys"
              :key="key"
              type="button"
              class="jump"
              :class="{ custom: isCustomJumpKey(key) }"
              :title="jumpSectionTip(key)"
              @click="emit('jumpToSection', key)"
            >
              <CustomCollectionMark v-if="isCustomJumpKey(key)" />
              <JumpRailLabel v-bind="jumpKeyLabels(key)" />
            </button>
          </div>
        </div>
        <button
          v-if="showCollectionJumpPager"
          type="button"
          class="collection-strip-nav"
          :disabled="collectionJumpPage >= collectionJumpPageCount - 1"
          aria-label="Next collections"
          @click="collectionJumpPage++"
        >
          <span aria-hidden="true">›</span>
        </button>
      </div>
      <div v-else class="jump-keys" :style="jumpKeysStyle">
        <button
          v-for="key in browseJumpKeys"
          :key="key"
          type="button"
          class="jump"
          :class="{ custom: isCustomJumpKey(key) }"
          :title="jumpSectionTip(key)"
          @click="emit('jumpToSection', key)"
        >
          <CustomCollectionMark v-if="isCustomJumpKey(key)" />
          <JumpRailLabel v-bind="jumpKeyLabels(key)" />
        </button>
      </div>
    </template>
    <button
      v-if="titleJumpCollapsible"
      type="button"
      class="jump jump-rail-toggle"
      :aria-expanded="titleJumpExpanded"
      :title="titleJumpExpanded ? 'Hide A–Z letter grid' : 'Show A–Z letter grid'"
      :aria-label="titleJumpExpanded ? 'Hide A–Z letter grid' : 'Show A–Z letter grid'"
      @click="titleJumpExpanded = !titleJumpExpanded"
    >
      {{ titleJumpExpanded ? 'Hide A–Z' : 'A–Z' }}
    </button>
  </nav>
</template>

<style scoped>
.jump-rail {
  position: sticky;
  top: var(--jump-rail-offset);
  z-index: 4;
  display: grid;
  /* Same chrome as year scrub: ↑ fixed left, keys/track fill the rest. */
  grid-template-columns: auto 1fr;
  gap: 0.45rem;
  align-items: center;
  padding: 0.4rem 0;
  margin: 0 0 0.5rem;
  background: color-mix(in srgb, var(--bg) 94%, transparent);
  backdrop-filter: blur(8px);
}
.jump-rail-collapsible:not(.jump-rail-collapsed) {
  grid-template-columns: auto 1fr auto;
}
.jump-rail-collapsed {
  grid-template-columns: auto auto;
  justify-content: start;
}
.jump-rail-toggle {
  flex: 0 0 auto;
  min-width: 4.5rem;
  padding: 0.35rem 0.55rem;
  font-size: 0.8rem;
  font-weight: 700;
  white-space: nowrap;
  align-self: center;
}
.jump-rail-status {
  margin: 0;
  min-width: 0;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--muted);
  line-height: 1.2;
}
.jump-keys {
  display: grid;
  gap: 0.3rem;
  min-width: 0;
}
/* Collection jumps: chevrons flank up to two pill rows (no scroll). */
.jump-rail-fit {
  align-items: center;
}
.collection-strip {
  min-width: 0;
}
.collection-strip-body {
  position: relative;
  min-width: 0;
}
.collection-measure {
  position: fixed;
  left: -10000px;
  top: 0;
  visibility: hidden;
  pointer-events: none;
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
  align-items: center;
  gap: 0.35rem;
  overflow: visible;
}
.collection-strip.paged {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 0.35rem;
}
.collection-strip-nav {
  box-sizing: border-box;
  flex: 0 0 auto;
  width: 2.75rem;
  min-width: 2.75rem;
  max-width: 2.75rem;
  height: 44px;
  min-height: 44px;
  max-height: 44px;
  padding: 0;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font-size: 1.35rem;
  font-weight: 700;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.collection-strip-nav:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
  color: var(--accent-hover);
}
.collection-strip-nav:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.collection-strip-nav:disabled {
  opacity: 0.35;
  cursor: default;
}
.jump-keys-collection,
.collection-page {
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
  max-height: calc(36px * 2 + 0.35rem);
  overflow: hidden;
}
.collection-strip.paged .collection-page {
  /* Keep a fixed two-row slot while paging, even on single-row pages. */
  min-height: calc(36px * 2 + 0.35rem);
}
.jump-rail-fit .jump.custom {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}
.jump-rail-fit .jump-keys-collection .jump {
  flex: 0 0 auto;
  min-width: auto;
  padding: 0.2rem 0.55rem;
  font-size: 0.85rem;
  white-space: nowrap;
}
.jump.custom {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}
.jump {
  min-width: 0;
  min-height: 36px;
  padding: 0.2rem 0.2rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  font: inherit;
  font-size: clamp(0.72rem, 2.4vw, 0.85rem);
  line-height: 1.1;
  text-align: center;
}
.jump-top {
  touch-action: manipulation;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
  /* Match year-scrub ↑: fixed footprint so title/collection rails don’t resize it. */
  box-sizing: border-box;
  width: 2.75rem;
  min-width: 2.75rem;
  max-width: 2.75rem;
  flex: 0 0 2.75rem;
  min-height: 44px;
  padding: 0.35rem 0.55rem;
  font-size: 1.35rem;
  font-weight: 800;
  line-height: 1;
  color: var(--on-accent);
  background: var(--accent);
  border-color: var(--accent);
  box-shadow: 0 1px 0 color-mix(in srgb, var(--accent) 55%, #000);
  align-self: center;
}
.jump-top:hover:not(:disabled),
.jump-top:focus-visible:not(:disabled) {
  filter: brightness(1.08);
  outline: none;
}
.jump-top:disabled {
  opacity: 0.45;
  cursor: default;
  filter: none;
  box-shadow: none;
}
</style>
