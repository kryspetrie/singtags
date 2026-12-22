<script setup lang="ts">
/**
 * Sound Settings + bottom lanes (+ Ranges/Melody). Only Lyrics/Sketch/Detected/
 * Mods(/Coach) collapse into a Lanes popover when space is tight.
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { usePreferencesStore } from '../../stores/preferences'
import TagRollMediaLaneToggles from './TagRollMediaLaneToggles.vue'
import TagRollMediaStageExtras from './TagRollMediaStageExtras.vue'
import TagRollMediaUtilStack from './TagRollMediaUtilStack.vue'

const props = defineProps<{
  mixerOpen?: boolean
  rolesOpen?: boolean
}>()

const emit = defineEmits<{
  mixer: []
  openRoles: []
}>()

const prefs = usePreferencesStore()
const hostRef = ref<HTMLElement | null>(null)
const measureRef = ref<HTMLElement | null>(null)
const popOpen = ref(false)
const compact = ref(false)
let ro: ResizeObserver | null = null

const anyLaneOn = computed(() => {
  return (
    !prefs.tagRollLyricsLaneCollapsed ||
    !prefs.tagRollChordsLaneCollapsed ||
    !prefs.tagRollDetectedLaneCollapsed ||
    !prefs.tagRollExpressionLaneCollapsed ||
    !prefs.tagRollCoachLaneCollapsed
  )
})

function measure(): void {
  const host = hostRef.value
  const probe = measureRef.value
  if (!host || !probe) return
  compact.value = probe.scrollWidth > host.clientWidth + 1
  if (!compact.value) popOpen.value = false
}

function onDocPointer(e: PointerEvent): void {
  if (!popOpen.value) return
  const t = e.target as Node | null
  if (hostRef.value?.contains(t)) return
  popOpen.value = false
}

function onDocKey(e: KeyboardEvent): void {
  if (e.key !== 'Escape' || !popOpen.value) return
  e.preventDefault()
  popOpen.value = false
}

onMounted(async () => {
  await nextTick()
  measure()
  ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => measure()) : null
  if (hostRef.value) ro?.observe(hostRef.value)
  document.addEventListener('pointerdown', onDocPointer, true)
  document.addEventListener('keydown', onDocKey, true)
})

onUnmounted(() => {
  ro?.disconnect()
  ro = null
  document.removeEventListener('pointerdown', onDocPointer, true)
  document.removeEventListener('keydown', onDocKey, true)
})

watch(
  () => props.rolesOpen,
  async () => {
    await nextTick()
    measure()
  },
)
</script>

<template>
  <div class="stage-cluster">
    <TagRollMediaUtilStack :mixer-open="mixerOpen" @mixer="emit('mixer')" />

    <div ref="hostRef" class="lanes-slot">
      <div ref="measureRef" class="lanes-probe" aria-hidden="true">
        <TagRollMediaLaneToggles />
      </div>

      <TagRollMediaLaneToggles v-if="!compact" />

      <div v-else class="lanes-compact">
        <button
          type="button"
          class="lanes-btn"
          :class="{ on: popOpen || anyLaneOn }"
          :aria-expanded="popOpen"
          :title="tagRollTip('Lyrics, Sketch, Detected, and Mods lanes')"
          @click="popOpen = !popOpen"
        >
          Lanes
        </button>
        <div v-if="popOpen" class="lanes-pop" role="dialog" aria-label="Lanes">
          <TagRollMediaLaneToggles />
        </div>
      </div>
    </div>

    <TagRollMediaStageExtras
      :roles-open="rolesOpen"
      @open-roles="emit('openRoles')"
    />
  </div>
</template>

<style scoped>
.stage-cluster {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
  flex: 1 1 auto;
}
.lanes-slot {
  position: relative;
  display: flex;
  align-items: center;
  min-width: 0;
  flex: 1 1 auto;
}
.lanes-probe {
  position: absolute;
  left: 0;
  top: 0;
  visibility: hidden;
  pointer-events: none;
  white-space: nowrap;
}
.lanes-compact {
  position: relative;
  display: inline-flex;
  align-items: center;
}
.lanes-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 1.55rem;
  min-width: 3.6rem;
  padding: 0.1rem 0.55rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
  color: var(--muted);
  font: inherit;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  cursor: pointer;
  white-space: nowrap;
}
.lanes-btn:hover {
  color: var(--text);
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
}
.lanes-btn.on {
  color: var(--text);
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
}
.lanes-pop {
  position: absolute;
  left: 0;
  bottom: calc(100% + 8px);
  z-index: 50;
  display: flex;
  align-items: flex-end;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  box-shadow: 0 10px 28px color-mix(in srgb, #000 16%, transparent);
}
.lanes-pop :deep(.lane-toggles) {
  padding-left: 0;
  border-left: none;
}
</style>
