<script setup lang="ts">
/** Ranges + Melody chips — stage tools, not bottom lanes. */
import { computed } from 'vue'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { usePreferencesStore } from '../../stores/preferences'
import { useTagRollStore } from '../../stores/tagRoll'

const props = defineProps<{
  rolesOpen?: boolean
}>()

const emit = defineEmits<{
  openRoles: []
}>()

const store = useTagRollStore()
const prefs = usePreferencesStore()
const isView = computed(() => store.current?.view.mode === 'view')
const rolesOpen = computed(() => !!props.rolesOpen)
const rangesOpen = computed(() => !!prefs.tagRollVoicingRangesOpen)
</script>

<template>
  <div class="stage-extras" role="group" aria-label="Ranges and melody">
    <button
      type="button"
      class="lane-tog"
      :class="{ on: rangesOpen }"
      :aria-pressed="rangesOpen"
      :title="tagRollTip('Show ensemble Ranges strip beside the piano — presets via ⚙ on the strip')"
      @click="prefs.toggleTagRollVoicingRangesOpen()"
    >
      Ranges
    </button>
    <button
      v-if="!isView"
      type="button"
      class="lane-tog"
      :class="{ on: rolesOpen }"
      :aria-pressed="rolesOpen"
      :title="tagRollTip('Melody — Lead until a handoff to another part', 'Melody')"
      @click="emit('openRoles')"
    >
      Melody
    </button>
  </div>
</template>

<style scoped>
.stage-extras {
  display: inline-flex;
  flex-direction: column;
  gap: 0.2rem;
  padding-left: 0.45rem;
  border-left: 1px solid var(--border);
}
.lane-tog {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 1 1 auto;
  min-height: 1.55rem;
  min-width: 3.6rem;
  padding: 0.1rem 0.4rem;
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
</style>
