<script setup lang="ts">
/**
 * Mixer / Chord preview / Sound cluster for the Tag Studio media bar.
 */
import { computed } from 'vue'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import TagRollMediaSoundControl from './TagRollMediaSoundControl.vue'

const props = defineProps<{
  mixerOpen?: boolean
  previewOpen?: boolean
}>()

const emit = defineEmits<{
  mixer: []
  preview: []
}>()

const mixerOpen = computed(() => !!props.mixerOpen)
const previewOpen = computed(() => !!props.previewOpen)
</script>

<template>
  <div class="util-stack" role="group" aria-label="Mixer, preview, and sound">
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
    <button
      type="button"
      class="link-btn"
      :class="{ on: previewOpen }"
      :aria-expanded="previewOpen"
      :title="tagRollTip('Chord preview')"
      @click="emit('preview')"
    >
      Preview
    </button>
    <TagRollMediaSoundControl />
  </div>
</template>

<style scoped>
.util-stack {
  display: inline-flex;
  flex-direction: column;
  gap: 0.2rem;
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
</style>
