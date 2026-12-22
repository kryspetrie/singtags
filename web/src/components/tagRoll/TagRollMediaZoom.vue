<script setup lang="ts">
/** W/H zoom chip pair for the Tag Studio media bar. */
import { tagRollTip } from '../../lib/tagRoll/shortcuts'

defineProps<{
  showPitchZoom?: boolean
}>()

const emit = defineEmits<{
  nudgeTime: [delta: number]
  nudgePitch: [delta: number]
}>()
</script>

<template>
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
</template>

<style scoped>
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
</style>
