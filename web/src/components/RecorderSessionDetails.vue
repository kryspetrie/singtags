<script setup lang="ts">
/**
 * Session notes, labels, and tag/library link pickers for a recording session.
 */
import LabelPillsInput from './LabelPillsInput.vue'

defineProps<{
  sessionNotes: string
  sessionLabels: string[]
  libraryEnabled: boolean
  linkedTag: { tagId: number; title: string } | null
  linkedLibrary: { title: string } | null
  tagPickerOpen: boolean
  libraryPickerOpen: boolean
  tagQuery: string
  libraryQuery: string
  tagHits: Array<{ id: number; title?: string | null }>
  libraryHits: Array<{ id: string; title: string; arranger?: string | null }>
  libraryEmpty: boolean
}>()

const emit = defineEmits<{
  'update:sessionNotes': [string]
  'update:sessionLabels': [string[]]
  'update:tagQuery': [string]
  'update:libraryQuery': [string]
  saveMeta: []
  openLinkedTag: []
  openLinkedLibrary: []
  clearLinked: []
  openTagPicker: []
  openLibraryPicker: []
  linkTag: [{ id: number; title?: string | null }]
  linkLibrary: [{ id: string; title: string; arranger?: string | null }]
}>()
</script>

<template>
  <details class="section card">
    <summary class="section-summary">Session details</summary>
    <div class="section-body">
      <label>
        Notes
        <textarea
          :value="sessionNotes"
          rows="3"
          maxlength="2000"
          placeholder="Optional notes for this session"
          @input="emit('update:sessionNotes', ($event.target as HTMLTextAreaElement).value)"
          @change="emit('saveMeta')"
        />
      </label>
      <label>
        Labels
        <LabelPillsInput
          :model-value="sessionLabels"
          placeholder="e.g. warmup, then Enter"
          aria-label="Session labels"
          @update:model-value="emit('update:sessionLabels', $event)"
          @change="emit('saveMeta')"
        />
      </label>

      <div class="link-row">
        <template v-if="linkedTag">
          <button type="button" class="go linkish" @click="emit('openLinkedTag')">
            Open tag: {{ linkedTag.title }} (#{{ linkedTag.tagId }})
          </button>
          <button type="button" class="btn" @click="emit('clearLinked')">Unlink</button>
        </template>
        <template v-else-if="linkedLibrary">
          <button type="button" class="go linkish" @click="emit('openLinkedLibrary')">
            Open library: {{ linkedLibrary.title }}
          </button>
          <button type="button" class="btn" @click="emit('clearLinked')">Unlink</button>
        </template>
        <template v-else>
          <button type="button" class="btn" @click="emit('openTagPicker')">Link to Tag</button>
          <button
            v-if="libraryEnabled"
            type="button"
            class="btn"
            @click="emit('openLibraryPicker')"
          >
            Link to My Library
          </button>
        </template>
      </div>
      <div v-if="tagPickerOpen" class="picker">
        <input
          :value="tagQuery"
          type="search"
          placeholder="Search title or id…"
          aria-label="Search tags"
          @input="emit('update:tagQuery', ($event.target as HTMLInputElement).value)"
        />
        <ul v-if="tagHits.length">
          <li v-for="hit in tagHits" :key="hit.id">
            <button type="button" @click="emit('linkTag', hit)">
              {{ hit.title || `Tag ${hit.id}` }}
              <span class="muted">#{{ hit.id }}</span>
            </button>
          </li>
        </ul>
        <p v-else-if="tagQuery.trim()" class="muted">No matches</p>
      </div>
      <div v-if="libraryPickerOpen" class="picker">
        <input
          :value="libraryQuery"
          type="search"
          placeholder="Search My Library…"
          aria-label="Search My Library"
          @input="emit('update:libraryQuery', ($event.target as HTMLInputElement).value)"
        />
        <ul v-if="libraryHits.length">
          <li v-for="hit in libraryHits" :key="hit.id">
            <button type="button" @click="emit('linkLibrary', hit)">
              {{ hit.title || 'Untitled' }}
              <span v-if="hit.arranger" class="muted">{{ hit.arranger }}</span>
            </button>
          </li>
        </ul>
        <p v-else-if="libraryQuery.trim()" class="muted">No matches</p>
        <p v-else-if="libraryEmpty" class="muted">My Library is empty</p>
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
label {
  display: grid;
  gap: 0.35rem;
  font-size: 0.9rem;
  font-weight: 600;
}
textarea,
input[type='search'] {
  width: 100%;
  box-sizing: border-box;
  font: inherit;
  padding: 0.5rem 0.65rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: inherit;
}
textarea {
  min-height: 5rem;
  resize: vertical;
  line-height: 1.4;
}
.link-row {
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
.go.linkish {
  background: color-mix(in srgb, var(--accent) 18%, var(--surface));
  color: var(--accent-hover, var(--accent));
  border: 1px solid var(--accent);
}
.btn {
  min-height: 40px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg);
  font: inherit;
  font-weight: 600;
  padding: 0.35rem 0.7rem;
  cursor: pointer;
  color: inherit;
}
.picker {
  display: grid;
  gap: 0.45rem;
}
.picker ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.25rem;
  max-height: 12rem;
  overflow: auto;
}
.picker li button {
  width: 100%;
  text-align: left;
  min-height: 40px;
  padding: 0.4rem 0.55rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  font: inherit;
  cursor: pointer;
  color: inherit;
}
.muted {
  color: var(--muted);
  font-weight: 500;
  margin-left: 0.35rem;
}
</style>
