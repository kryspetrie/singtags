<script setup lang="ts">
/**
 * Bottom-lane chips only: Lyrics / Sketch / Detected / Mods (/ Coach) + How-to.
 * Ranges and Melody live outside this cluster on the media bar.
 */
import { computed } from 'vue'
import { tipByShortcutId, tagRollTip } from '../../lib/tagRoll/shortcuts'
import { harmonyStripHowTo } from '../../lib/tagRoll/harmonyHowTo'
import { usePreferencesStore } from '../../stores/preferences'
import InfoTips from '../InfoTips.vue'
import HarmonyHowToSections from './HarmonyHowToSections.vue'

const prefs = usePreferencesStore()
const betaFeatures = computed(() => !!prefs.tagRollBetaFeaturesEnabled)
const stripHowTo = computed(() => harmonyStripHowTo(betaFeatures.value))
</script>

<template>
  <div class="lane-toggles" role="group" aria-label="Bottom lanes">
    <div class="lane-grid">
      <div class="lane-col">
        <button
          type="button"
          class="lane-tog"
          :class="{ on: !prefs.tagRollLyricsLaneCollapsed }"
          :aria-pressed="!prefs.tagRollLyricsLaneCollapsed"
          :title="tipByShortcutId('mode-lyrics', 'Show Lyrics lane')"
          @click="prefs.toggleTagRollLane('lyrics')"
        >
          Lyrics
        </button>
        <button
          type="button"
          class="lane-tog"
          :class="{ on: !prefs.tagRollChordsLaneCollapsed }"
          :aria-pressed="!prefs.tagRollChordsLaneCollapsed"
          :title="tagRollTip('Show Sketch lane — optional harmony map')"
          @click="prefs.toggleTagRollLane('chords')"
        >
          Sketch
        </button>
      </div>
      <div class="lane-col">
        <button
          type="button"
          class="lane-tog"
          :class="{ on: !prefs.tagRollDetectedLaneCollapsed }"
          :aria-pressed="!prefs.tagRollDetectedLaneCollapsed"
          :title="tagRollTip('Show Detected chords lane')"
          @click="prefs.toggleTagRollLane('detected')"
        >
          Detected
        </button>
        <button
          type="button"
          class="lane-tog"
          :class="{ on: !prefs.tagRollExpressionLaneCollapsed }"
          :aria-pressed="!prefs.tagRollExpressionLaneCollapsed"
          :title="tagRollTip('Show Mods lane (tempo, fermata, ramps)')"
          @click="prefs.toggleTagRollLane('mods')"
        >
          Mods
        </button>
      </div>
      <div v-if="betaFeatures" class="lane-col">
        <button
          type="button"
          class="lane-tog"
          :class="{ on: !prefs.tagRollCoachLaneCollapsed }"
          :aria-pressed="!prefs.tagRollCoachLaneCollapsed"
          :title="tagRollTip('Show Coach lane')"
          @click="prefs.toggleTagRollLane('coach')"
        >
          Coach
        </button>
      </div>
      <div class="lane-col howto-col">
        <InfoTips
          class="lane-howto"
          label="How to use bottom lanes"
          :title="betaFeatures ? 'Sketch, Detected, Mods, Coach, and Lyrics' : 'Sketch, Detected, Mods, and Lyrics'"
        >
          <HarmonyHowToSections :sections="stripHowTo" />
        </InfoTips>
      </div>
    </div>
  </div>
</template>

<style scoped>
.lane-toggles {
  display: inline-flex;
  align-items: stretch;
  min-width: 0;
  padding-left: 0.45rem;
  border-left: 1px solid var(--border);
}
.lane-grid {
  display: inline-flex;
  align-items: stretch;
  gap: 0.28rem;
}
.lane-col {
  display: inline-flex;
  flex-direction: column;
  gap: 0.2rem;
}
.howto-col {
  justify-content: stretch;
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
.lane-howto {
  flex: 1 1 auto;
  display: flex;
  align-items: stretch;
  min-width: 1.9rem;
}
.lane-howto :deep(.info-tips-btn) {
  width: 100%;
  min-height: 1.55rem;
  height: auto;
  font-size: 0.82rem;
  border-radius: 8px;
}
</style>
