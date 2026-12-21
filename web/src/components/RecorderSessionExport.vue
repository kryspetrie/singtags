<script setup lang="ts">
/**
 * Session export controls (share / download take / zip).
 */
import {
  RECORDER_DOWNLOAD_FORMAT_OPTIONS,
  type RecorderDownloadFormat,
} from '../download/recorderExport'

defineProps<{
  exportFormat: RecorderDownloadFormat
  shareTakeAvailable: boolean
  hasActiveTake: boolean
  hasTakes: boolean
  busyExport: boolean
}>()

const emit = defineEmits<{
  'update:exportFormat': [RecorderDownloadFormat]
  shareActiveTake: []
  exportActiveTake: []
  exportSession: []
}>()
</script>

<template>
  <details class="section card">
    <summary class="section-summary">Export</summary>
    <div class="section-body">
      <p class="hint muted">
        Original keeps the capture container when there are no edits; otherwise pitch, speed,
        normalize, and compression from Edit take are baked in. MP3 and M4A always re-encode.
        Share take opens the phone share sheet when the browser supports it (no download first).
      </p>
      <label>
        Format
        <select
          :value="exportFormat"
          @change="
            emit(
              'update:exportFormat',
              ($event.target as HTMLSelectElement).value as RecorderDownloadFormat,
            )
          "
        >
          <option v-for="f in RECORDER_DOWNLOAD_FORMAT_OPTIONS" :key="f.value" :value="f.value">
            {{ f.label }}
          </option>
        </select>
      </label>
      <div class="rec-actions">
        <button
          v-if="shareTakeAvailable"
          type="button"
          class="go"
          :disabled="!hasActiveTake || busyExport"
          @click="emit('shareActiveTake')"
        >
          Share take
        </button>
        <button
          type="button"
          class="go"
          :class="{ secondary: shareTakeAvailable }"
          :disabled="!hasActiveTake || busyExport"
          @click="emit('exportActiveTake')"
        >
          Download take
        </button>
        <button
          type="button"
          class="go secondary"
          :disabled="!hasTakes || busyExport"
          @click="emit('exportSession')"
        >
          Download session zip
        </button>
      </div>
    </div>
  </details>
</template>

<style scoped>
.card {
  display: grid;
  gap: 0.65rem;
  padding: 0.85rem;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
}
.section-summary {
  list-style: none;
  cursor: pointer;
  user-select: none;
  font-family: var(--font-display);
  font-size: 1.1rem;
  font-weight: 600;
  padding: 0.1rem 0;
}
.section-summary::-webkit-details-marker {
  display: none;
}
.section-summary::before {
  content: '▸';
  display: inline-block;
  margin-right: 0.45rem;
  transition: transform 0.15s ease;
  color: var(--muted);
  font-size: 0.85em;
}
.section[open] > .section-summary::before {
  transform: rotate(90deg);
}
.section-body {
  display: grid;
  gap: 0.65rem;
  padding-top: 0.35rem;
}
.hint {
  margin: 0;
  font-size: 0.9rem;
  line-height: 1.4;
}
.muted {
  color: var(--muted);
}
label {
  display: grid;
  gap: 0.35rem;
  font-size: 0.9rem;
  font-weight: 600;
}
select {
  min-height: 44px;
  font: inherit;
  padding: 0.45rem 0.65rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: inherit;
}
.rec-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}
.go {
  min-height: 44px;
  border: 0;
  border-radius: 10px;
  background: var(--accent);
  color: var(--on-accent);
  font: inherit;
  font-weight: 600;
  padding: 0.5rem 1rem;
  cursor: pointer;
}
.go.secondary {
  background: color-mix(in srgb, var(--accent) 18%, var(--surface));
  color: var(--accent-hover, var(--accent));
  border: 1px solid var(--accent);
}
.go:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
