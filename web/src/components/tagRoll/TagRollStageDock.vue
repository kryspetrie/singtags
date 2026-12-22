<script setup lang="ts">
/**
 * In-stage right dock used by Chords, Sound Settings, and similar Tag Studio panels.
 * Sits in `.stage-main` beside the roll (not a floating overlay).
 */
import { tagRollTip } from '../../lib/tagRoll/shortcuts'

withDefaults(
  defineProps<{
    label: string
    title?: string
    open?: boolean
  }>(),
  { title: '', open: true },
)

const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <aside
    v-if="open"
    class="tr-stage-dock"
    role="complementary"
    :aria-label="label"
  >
    <header v-if="title || $slots.actions || $slots['title-extra']" class="head dock-top">
      <div class="dock-title-row">
        <h2 v-if="title" class="title">{{ title }}</h2>
        <slot name="title-extra" />
        <div class="dock-top-right">
          <slot name="actions" />
          <button
            type="button"
            class="btn ghost"
            :aria-label="tagRollTip('Close', 'Esc')"
            :title="tagRollTip('Close', 'Esc')"
            @click="emit('close')"
          >
            ✕
          </button>
        </div>
      </div>
    </header>
    <div class="dock-body">
      <slot />
    </div>
  </aside>
</template>

<style scoped>
.tr-stage-dock {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  width: min(28rem, 40vw);
  min-width: min(18rem, 100%);
  max-width: min(36rem, 92vw);
  height: 100%;
  padding: 0.55rem 0.7rem 0.75rem;
  border-left: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface) 94%, var(--bg));
  overflow: hidden;
  flex: 0 0 auto;
  color: var(--text);
}
.dock-top {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  flex: 0 0 auto;
  padding-bottom: 0.45rem;
  border-bottom: 1px solid color-mix(in srgb, var(--border) 75%, transparent);
}
.dock-title-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
}
.title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 700;
  flex: 0 0 auto;
}
.dock-top-right {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  margin-left: auto;
  flex: none;
}
.dock-body {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}
.btn {
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text);
  border-radius: 6px;
  padding: 0.15rem 0.4rem;
  font: inherit;
  font-size: 0.72rem;
  cursor: pointer;
}
.btn.ghost {
  background: transparent;
}
</style>
