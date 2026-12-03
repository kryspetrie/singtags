<script setup lang="ts">
/**
 * View / restore Tag Studio checkpoints for the open project.
 * “Add named checkpoint” opens with the name+description form focused.
 */
import { computed, nextTick, ref, watch } from 'vue'
import {
  defaultCheckpointName,
  formatCheckpointSavedAt,
  type TagRollCheckpointSummary,
} from '../../lib/tagRoll/checkpoints'

const props = defineProps<{
  open: boolean
  checkpoints: readonly TagRollCheckpointSummary[]
  busy: boolean
  error: string
  projectTitle: string
  /** Open straight into the named create form (from “Add named checkpoint”). */
  startNamedCreate?: boolean
}>()

const emit = defineEmits<{
  close: []
  save: [payload: { name: string; description: string }]
  update: [payload: { id: string; name: string; description: string }]
  restore: [id: string]
  remove: [id: string]
  createProject: [id: string]
}>()

const panelRef = ref<HTMLElement | null>(null)
const name = ref('')
const description = ref('')
const namingOpen = ref(false)
const selectedId = ref<string | null>(null)
const editName = ref('')
const editDescription = ref('')
const confirmRestoreId = ref<string | null>(null)
const confirmDeleteId = ref<string | null>(null)
const discardPrompt = ref<
  null | { kind: 'select'; id: string } | { kind: 'close' } | { kind: 'create-project' }
>(null)

const hasCheckpoints = computed(() => props.checkpoints.length > 0)

const selected = computed(
  () => props.checkpoints.find((c) => c.id === selectedId.value) ?? null,
)

const editDirty = computed(() => {
  const cp = selected.value
  if (!cp) return false
  return (
    editName.value.trim() !== cp.name ||
    editDescription.value.trim() !== (cp.description || '').trim()
  )
})

const createDirty = computed(
  () => namingOpen.value && (!!name.value.trim() || !!description.value.trim()),
)

const anyDirty = computed(() => editDirty.value || createDirty.value)

function syncEditFields(id: string | null): void {
  const cp = props.checkpoints.find((c) => c.id === id)
  editName.value = cp?.name ?? ''
  editDescription.value = cp?.description ?? ''
}

function resetCreateForm(): void {
  name.value = ''
  description.value = ''
  namingOpen.value = false
}

function clearTransient(): void {
  confirmRestoreId.value = null
  confirmDeleteId.value = null
  discardPrompt.value = null
}

function requestClose(): void {
  if (anyDirty.value) {
    discardPrompt.value = { kind: 'close' }
    return
  }
  emit('close')
}

function selectCheckpoint(id: string): void {
  if (id === selectedId.value) return
  if (editDirty.value) {
    discardPrompt.value = { kind: 'select', id }
    return
  }
  selectedId.value = id
  clearTransient()
  syncEditFields(id)
}

function discardAndContinue(): void {
  const pending = discardPrompt.value
  discardPrompt.value = null
  if (!pending) return
  if (pending.kind === 'close') {
    resetCreateForm()
    emit('close')
    return
  }
  if (pending.kind === 'create-project') {
    syncEditFields(selectedId.value)
    if (selected.value) emit('createProject', selected.value.id)
    return
  }
  selectedId.value = pending.id
  clearTransient()
  syncEditFields(pending.id)
}

function keepEditing(): void {
  discardPrompt.value = null
}

watch(
  () => props.open,
  async (on) => {
    if (!on) return
    resetCreateForm()
    clearTransient()
    selectedId.value = props.checkpoints[0]?.id ?? null
    syncEditFields(selectedId.value)
    namingOpen.value = !!props.startNamedCreate || !props.checkpoints.length
    if (namingOpen.value && !name.value.trim()) {
      name.value = defaultCheckpointName()
    }
    await nextTick()
    focusPanel()
    if (namingOpen.value) {
      await nextTick()
      const input = panelRef.value?.querySelector<HTMLInputElement>('.save-block .name-input')
      input?.focus()
      input?.select()
    }
  },
)

watch(
  () => props.checkpoints,
  (list) => {
    if (!list.some((c) => c.id === selectedId.value)) {
      selectedId.value = list[0]?.id ?? null
      syncEditFields(selectedId.value)
    }
  },
)

function onQuickSave(): void {
  if (props.busy) return
  emit('save', { name: defaultCheckpointName(), description: '' })
}

function onNamedSave(): void {
  const trimmed = name.value.trim()
  if (!trimmed || props.busy) return
  emit('save', { name: trimmed, description: description.value.trim() })
  resetCreateForm()
  if (hasCheckpoints.value) namingOpen.value = false
}

function onUpdateDetails(): void {
  const cp = selected.value
  if (!cp || props.busy || !editDirty.value) return
  const trimmed = editName.value.trim()
  if (!trimmed) return
  emit('update', {
    id: cp.id,
    name: trimmed,
    description: editDescription.value.trim(),
  })
}

function requestRestore(): void {
  if (!selected.value || props.busy) return
  confirmRestoreId.value = selected.value.id
  confirmDeleteId.value = null
  discardPrompt.value = null
}

function requestDelete(): void {
  if (!selected.value || props.busy) return
  confirmDeleteId.value = selected.value.id
  confirmRestoreId.value = null
  discardPrompt.value = null
}

function confirmRestore(): void {
  const id = confirmRestoreId.value
  confirmRestoreId.value = null
  if (id) emit('restore', id)
}

function confirmDelete(): void {
  const id = confirmDeleteId.value
  confirmDeleteId.value = null
  if (id) emit('remove', id)
}

function onCreateProject(): void {
  if (!selected.value || props.busy) return
  if (editDirty.value) {
    discardPrompt.value = { kind: 'create-project' }
    return
  }
  emit('createProject', selected.value.id)
}

function focusableInPanel(): HTMLElement[] {
  const root = panelRef.value
  if (!root) return []
  return [
    ...root.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ].filter((el) => !el.hasAttribute('disabled') && el.offsetParent !== null)
}

function focusPanel(): void {
  const first = focusableInPanel()[0]
  ;(first ?? panelRef.value)?.focus?.()
}

function onPanelKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault()
    if (discardPrompt.value) {
      keepEditing()
      return
    }
    if (confirmRestoreId.value || confirmDeleteId.value) {
      confirmRestoreId.value = null
      confirmDeleteId.value = null
      return
    }
    requestClose()
    return
  }
  if (e.key !== 'Tab') return
  const nodes = focusableInPanel()
  if (nodes.length < 2) return
  const first = nodes[0]!
  const last = nodes[nodes.length - 1]!
  const active = document.activeElement as HTMLElement | null
  if (e.shiftKey && active === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && active === last) {
    e.preventDefault()
    first.focus()
  }
}

</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="cp-root"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkpoints-title"
      @keydown="onPanelKeydown"
    >
      <button type="button" class="backdrop" aria-label="Close" @click="requestClose" />
      <div ref="panelRef" class="panel" tabindex="-1">
        <header class="head">
          <h2 id="checkpoints-title" class="title">Checkpoints</h2>
          <p class="lead">
            Restore points for
            <strong>{{ projectTitle || 'this arrangement' }}</strong>. Restore can be undone.
          </p>
        </header>

        <p v-if="error" class="err" role="alert">{{ error }}</p>

        <div v-if="!namingOpen" class="quick-row">
          <button
            type="button"
            class="btn btn-primary"
            :disabled="busy"
            :title="'Save a checkpoint named from the current date and time'"
            @click="onQuickSave"
          >
            {{ busy ? 'Saving…' : 'Checkpoint now' }}
          </button>
        </div>

        <form v-if="namingOpen" class="save-block" @submit.prevent="onNamedSave">
          <h3 class="details-title">Add named checkpoint</h3>
          <label class="field">
            <span class="field-label">Name</span>
            <input
              v-model="name"
              type="text"
              class="name-input"
              maxlength="80"
              placeholder="e.g. Verse 1 locked"
              :disabled="busy"
              autocomplete="off"
            />
          </label>
          <label class="field">
            <span class="field-label">Description <span class="optional">(optional)</span></span>
            <textarea
              v-model="description"
              class="desc-input"
              rows="2"
              maxlength="500"
              placeholder="What makes this restore point useful?"
              :disabled="busy"
            />
          </label>
          <div class="save-actions">
            <button type="submit" class="btn btn-primary" :disabled="busy || !name.trim()">
              Save checkpoint
            </button>
            <button
              v-if="hasCheckpoints"
              type="button"
              class="btn"
              :disabled="busy"
              @click="resetCreateForm"
            >
              Cancel
            </button>
          </div>
        </form>

        <p v-if="!hasCheckpoints && !namingOpen" class="muted empty">
          No checkpoints yet — tap <strong>Checkpoint now</strong> for a dated restore point, or use
          <strong>Add named checkpoint</strong> from the Checkpoints menu.
        </p>

        <div v-if="hasCheckpoints" class="manage">
          <div class="scroll" role="listbox" aria-label="Saved checkpoints">
            <ul class="list">
              <li v-for="cp in checkpoints" :key="cp.id">
                <button
                  type="button"
                  class="row"
                  role="option"
                  :aria-selected="selectedId === cp.id"
                  :class="{ on: selectedId === cp.id }"
                  :disabled="busy"
                  @click="selectCheckpoint(cp.id)"
                >
                  <span class="name">{{ cp.name }}</span>
                  <span class="when">{{ formatCheckpointSavedAt(cp.createdAt) }}</span>
                  <span v-if="cp.description" class="desc">{{ cp.description }}</span>
                  <span class="meta">{{ cp.noteCount }} notes · {{ cp.bpm }} BPM</span>
                </button>
              </li>
            </ul>
          </div>

          <div v-if="selected" class="details">
            <h3 class="details-title">Details</h3>
            <p class="when-line">{{ formatCheckpointSavedAt(selected.createdAt) }}</p>
            <label class="field">
              <span class="field-label">Name</span>
              <input
                v-model="editName"
                type="text"
                class="name-input"
                maxlength="80"
                :disabled="busy"
                autocomplete="off"
              />
            </label>
            <label class="field">
              <span class="field-label">Description</span>
              <textarea
                v-model="editDescription"
                class="desc-input"
                rows="3"
                maxlength="500"
                :disabled="busy"
              />
            </label>
            <button
              type="button"
              class="btn"
              :disabled="busy || !editDirty || !editName.trim()"
              @click="onUpdateDetails"
            >
              Save name &amp; description
            </button>
          </div>
        </div>

        <div v-if="discardPrompt" class="banner warn" role="status">
          <p>You have unsaved name or description changes. Discard them?</p>
          <div class="banner-actions">
            <button type="button" class="btn" :disabled="busy" @click="keepEditing">
              Keep editing
            </button>
            <button type="button" class="btn btn-primary" :disabled="busy" @click="discardAndContinue">
              Discard
            </button>
          </div>
        </div>
        <div v-else-if="confirmRestoreId" class="banner" role="status">
          <p>
            Restore “{{ selected?.name }}”? The open arrangement will match this checkpoint (undo
            can reverse it).
          </p>
          <div class="banner-actions">
            <button type="button" class="btn" :disabled="busy" @click="confirmRestoreId = null">
              Cancel
            </button>
            <button type="button" class="btn btn-primary" :disabled="busy" @click="confirmRestore">
              Restore
            </button>
          </div>
        </div>
        <div v-else-if="confirmDeleteId" class="banner danger-banner" role="status">
          <p>Delete checkpoint “{{ selected?.name }}”? This cannot be undone.</p>
          <div class="banner-actions">
            <button type="button" class="btn" :disabled="busy" @click="confirmDeleteId = null">
              Cancel
            </button>
            <button type="button" class="btn danger" :disabled="busy" @click="confirmDelete">
              Delete
            </button>
          </div>
        </div>

        <div class="actions">
          <button type="button" class="btn" :disabled="busy" @click="requestClose">Close</button>
          <button
            type="button"
            class="btn"
            :disabled="busy || !selected || !hasCheckpoints"
            @click="requestDelete"
          >
            Delete
          </button>
          <button
            type="button"
            class="btn"
            :disabled="busy || !selected || !hasCheckpoints"
            title="Create a new Tag Studio project from this checkpoint"
            @click="onCreateProject"
          >
            New project
          </button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="busy || !selected || !hasCheckpoints"
            @click="requestRestore"
          >
            Restore
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.cp-root {
  position: fixed;
  inset: 0;
  z-index: 110;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  padding-bottom: calc(1rem + var(--bottom-nav-h, 3.75rem) + env(safe-area-inset-bottom));
}
.backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  background: rgba(0, 0, 0, 0.45);
  cursor: pointer;
}
.panel {
  position: relative;
  z-index: 1;
  width: min(44rem, 100%);
  max-height: min(
    42rem,
    calc(100dvh - 2rem - var(--bottom-nav-h, 3.75rem) - env(safe-area-inset-bottom))
  );
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  padding: 1.1rem 1.15rem 1.15rem;
  border-radius: var(--radius, 12px);
  border: 1px solid var(--border);
  background: var(--surface);
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.2);
  outline: none;
}
.head {
  display: grid;
  gap: 0.35rem;
  flex: none;
}
.title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.15rem;
  line-height: 1.25;
}
.lead,
.muted,
.empty {
  margin: 0;
  color: var(--muted);
  font-size: 0.95rem;
  line-height: 1.45;
}
.err {
  margin: 0;
  color: var(--danger, #b42318);
  font-size: 0.9rem;
}
.quick-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  flex: none;
}
.save-block,
.details {
  display: grid;
  gap: 0.5rem;
  flex: none;
}
.field {
  display: grid;
  gap: 0.25rem;
}
.field-label {
  font-size: 0.85rem;
  font-weight: 600;
}
.optional {
  font-weight: 400;
  color: var(--muted);
}
.name-input,
.desc-input {
  width: 100%;
  box-sizing: border-box;
  padding: 0.45rem 0.6rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg, #fff);
  color: inherit;
  font: inherit;
}
.desc-input {
  resize: vertical;
  min-height: 2.6rem;
}
.save-actions {
  display: flex;
  justify-content: flex-end;
}
.manage {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  gap: 0.65rem;
  grid-template-columns: 1fr;
}
@media (min-width: 720px) {
  .manage {
    grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
    align-items: stretch;
  }
}
.scroll {
  min-height: 0;
  overflow: auto;
  max-height: 14rem;
}
@media (min-width: 720px) {
  .scroll {
    max-height: none;
  }
}
.list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.35rem;
}
.row {
  width: 100%;
  text-align: left;
  display: grid;
  gap: 0.12rem;
  padding: 0.55rem 0.65rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.row.on {
  border-color: var(--accent, #0b6e4f);
  background: color-mix(in srgb, var(--accent, #0b6e4f) 12%, transparent);
}
.row .name {
  font-weight: 600;
}
.row .when,
.when-line {
  font-size: 0.85rem;
  color: var(--muted);
}
.when-line {
  margin: 0;
}
.row .desc {
  font-size: 0.9rem;
  line-height: 1.35;
  white-space: pre-wrap;
  overflow: hidden;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.row .meta {
  font-size: 0.8rem;
  color: var(--muted);
}
.details {
  padding: 0.65rem 0.75rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface) 94%, var(--accent, #0b6e4f));
  align-content: start;
}
.details-title {
  margin: 0;
  font-size: 0.95rem;
}
.banner {
  display: grid;
  gap: 0.5rem;
  padding: 0.65rem 0.75rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface) 92%, var(--accent, #0b6e4f));
  flex: none;
}
.banner.warn {
  background: color-mix(in srgb, var(--surface) 88%, #c9a227);
}
.banner.danger-banner {
  background: color-mix(in srgb, var(--surface) 90%, var(--danger, #b42318));
}
.banner p {
  margin: 0;
  font-size: 0.95rem;
  line-height: 1.4;
}
.banner-actions,
.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.5rem;
}
.actions {
  flex: none;
  padding-top: 0.15rem;
  border-top: 1px solid color-mix(in srgb, var(--border) 80%, transparent);
}
.btn.danger {
  color: var(--danger, #b42318);
  border-color: color-mix(in srgb, var(--danger, #b42318) 40%, var(--border));
}
</style>
