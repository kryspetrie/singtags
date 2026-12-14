<script setup lang="ts">
import { computed } from 'vue'
import { tipByShortcutId } from '../../lib/tagRoll/shortcuts'
import { useTagRollStore } from '../../stores/tagRoll'

/** Toolbar toggle for keyboard Note Entry (also bound to N). */
const store = useTagRollStore()

/** Pending sharp/flat + octave bias shown while Note Entry is armed. */
const pendingLabel = computed(() => {
  const bits: string[] = []
  if (store.entryAccidental > 0) bits.push('♯')
  else if (store.entryAccidental < 0) bits.push('♭')
  const o = store.entryOctaveShift
  if (o) bits.push(`${o > 0 ? '+' : '−'}${Math.abs(o)} oct`)
  return bits.join(' ')
})
</script>

<template>
  <div class="segment" role="group" aria-label="Keyboard note entry">
    <button
      type="button"
      class="seg-btn"
      :class="{ on: store.noteEntryActive }"
      :aria-pressed="store.noteEntryActive"
      :title="tipByShortcutId('note-entry', 'Note entry — type A–G to place notes, Tab to advance')"
      aria-label="Note entry mode"
      @click="store.toggleNoteEntry()"
    >
      <font-awesome-icon :icon="['fas', 'keyboard']" class="ico" aria-hidden="true" />
      Type
    </button>
    <span
      v-if="store.noteEntryActive && pendingLabel"
      class="pending"
      title="Applies to the next letter you type"
      aria-live="polite"
    >{{ pendingLabel }}</span>
  </div>
</template>

<style scoped>
.segment {
  display: inline-flex;
  align-items: center;
  padding: 0.15rem;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--bg, var(--surface)) 65%, var(--surface));
  gap: 0.1rem;
  flex: 0 0 auto;
}
.seg-btn {
  min-height: 32px;
  padding: 0.18rem 0.65rem;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 650;
  cursor: pointer;
}
.seg-btn.on {
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 1px 3px color-mix(in srgb, #000 10%, transparent);
}
.ico {
  width: 0.95rem;
  height: 0.95rem;
  margin-right: 0.25rem;
}
.pending {
  padding: 0 0.45rem;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--accent);
  white-space: nowrap;
}
</style>
