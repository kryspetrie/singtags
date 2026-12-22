<script setup lang="ts">
/** Opens the unified Sound Settings dock (levels, blow pitch, metronome, engine). */
import { computed } from 'vue'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'

const props = defineProps<{
  mixerOpen?: boolean
}>()

const emit = defineEmits<{
  mixer: []
}>()

const on = computed(() => !!props.mixerOpen)
</script>

<template>
  <button
    type="button"
    class="sound-settings"
    :class="{ on }"
    :aria-expanded="on"
    :title="tagRollTip('Sound — levels, blow pitch, metronome, and playback')"
    aria-label="Sound"
    @click="emit('mixer')"
  >
    Sound
  </button>
</template>

<style scoped>
.sound-settings {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 3.3rem;
  min-width: 3.6rem;
  padding: 0.15rem 0.35rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
  color: var(--muted);
  font: inherit;
  font-size: 0.62rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.15;
  cursor: pointer;
  white-space: nowrap;
}
.sound-settings:hover {
  color: var(--text);
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
}
.sound-settings.on {
  color: var(--text);
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
}
</style>
