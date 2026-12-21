<script setup lang="ts">
/**
 * Tag Studio editor top chrome — back link, title / details edit, shortcuts.
 */
import { nextTick, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { tagRollTip, tipByShortcutId } from '../../lib/tagRoll/shortcuts'
import { useTagRollStore } from '../../stores/tagRoll'

const props = defineProps<{
  title: string
  subtitle: string
  composer: string
  arranger: string
  sheetNote: string
  readOnly: boolean
  editing: boolean
}>()

const emit = defineEmits<{
  'update:editing': [value: boolean]
  openShortcuts: []
}>()

const store = useTagRollStore()

const titleDraft = ref('')
const subtitleDraft = ref('')
const composerDraft = ref('')
const arrangerDraft = ref('')
const sheetNoteDraft = ref('')
const titleDetailsOpen = ref(false)
const titleInputRef = ref<HTMLInputElement | null>(null)

function syncDraftsFromProps(): void {
  titleDraft.value = props.title ?? ''
  subtitleDraft.value = props.subtitle ?? ''
  composerDraft.value = props.composer ?? ''
  arrangerDraft.value = props.arranger ?? ''
  sheetNoteDraft.value = props.sheetNote ?? ''
}

function hasAdditionalDetails(): boolean {
  return !!(
    props.subtitle?.trim() ||
    props.composer?.trim() ||
    props.arranger?.trim() ||
    props.sheetNote?.trim()
  )
}

watch(
  () =>
    [props.title, props.subtitle, props.composer, props.arranger, props.sheetNote, props.editing] as const,
  () => {
    if (!props.editing) syncDraftsFromProps()
  },
  { immediate: true },
)

watch(
  () => props.editing,
  async (editing) => {
    if (!editing) {
      titleDetailsOpen.value = false
      return
    }
    syncDraftsFromProps()
    titleDetailsOpen.value = hasAdditionalDetails()
    await nextTick()
    const el = titleInputRef.value
    el?.focus()
    el?.select()
  },
)

async function startTitleEdit(): Promise<void> {
  if (props.readOnly) return
  emit('update:editing', true)
}

function cancelTitleEdit(): void {
  syncDraftsFromProps()
  emit('update:editing', false)
  titleDetailsOpen.value = false
}

function commitTitleEdit(): void {
  const title = (titleDraft.value.trim() || 'Untitled tag').slice(0, 120)
  titleDraft.value = title
  store.patchProject({
    title,
    subtitle: subtitleDraft.value.trim().slice(0, 120),
    composer: composerDraft.value.trim().slice(0, 120),
    arranger: arrangerDraft.value.trim().slice(0, 120),
    sheetNote: sheetNoteDraft.value.trim().slice(0, 400),
  })
  emit('update:editing', false)
  titleDetailsOpen.value = false
}

defineExpose({ cancelTitleEdit })
</script>

<template>
  <header class="top">
    <RouterLink class="back" to="/tag-studio" :title="tagRollTip('Back to projects')">
      ← Projects
    </RouterLink>
    <div class="title-row" :class="{ editing }">
      <template v-if="editing">
        <div class="title-edit-block">
          <div class="title-edit-main">
            <input
              ref="titleInputRef"
              v-model="titleDraft"
              class="title-input"
              maxlength="120"
              aria-label="Arrangement name"
              :title="tagRollTip('Arrangement name')"
              @keydown.enter.prevent="commitTitleEdit"
              @keydown.escape.prevent="cancelTitleEdit"
            />
            <label class="title-confirm" :title="tagRollTip('Apply title and details')">
              <input
                type="checkbox"
                class="title-confirm-box"
                aria-label="Apply title and details"
                @change="commitTitleEdit"
              />
              <span class="title-confirm-mark" aria-hidden="true">✓</span>
            </label>
          </div>
          <button
            type="button"
            class="title-details-toggle"
            :aria-expanded="titleDetailsOpen"
            :title="tagRollTip('Subtitle, composer, arranger, footer')"
            @click="titleDetailsOpen = !titleDetailsOpen"
          >
            Additional details
            <span class="title-details-chevron" aria-hidden="true">{{
              titleDetailsOpen ? '▾' : '▸'
            }}</span>
          </button>
          <div v-if="titleDetailsOpen" class="title-details">
            <label class="title-detail-field">
              <span>Subtitle</span>
              <input
                v-model="subtitleDraft"
                type="text"
                maxlength="120"
                aria-label="Subtitle"
                @keydown.enter.prevent="commitTitleEdit"
                @keydown.escape.prevent="cancelTitleEdit"
              />
            </label>
            <label class="title-detail-field">
              <span>Composer</span>
              <input
                v-model="composerDraft"
                type="text"
                maxlength="120"
                aria-label="Composer"
                @keydown.enter.prevent="commitTitleEdit"
                @keydown.escape.prevent="cancelTitleEdit"
              />
            </label>
            <label class="title-detail-field">
              <span>Arranger</span>
              <input
                v-model="arrangerDraft"
                type="text"
                maxlength="120"
                aria-label="Arranger"
                @keydown.enter.prevent="commitTitleEdit"
                @keydown.escape.prevent="cancelTitleEdit"
              />
            </label>
            <label class="title-detail-field">
              <span>Footer note</span>
              <input
                v-model="sheetNoteDraft"
                type="text"
                maxlength="400"
                aria-label="Footer note"
                @keydown.enter.prevent="commitTitleEdit"
                @keydown.escape.prevent="cancelTitleEdit"
              />
            </label>
          </div>
        </div>
      </template>
      <template v-else>
        <h1 class="title-text" :title="title">{{ title || 'Untitled tag' }}</h1>
        <button
          v-if="!readOnly"
          type="button"
          class="title-edit"
          :title="tagRollTip('Edit title and details')"
          aria-label="Edit title and details"
          @click="startTitleEdit"
        >
          ✎
        </button>
      </template>
    </div>
    <button
      type="button"
      class="shortcuts-btn"
      :title="tipByShortcutId('shortcuts', 'Keyboard shortcuts overview')"
      @click="emit('openShortcuts')"
    >
      Keyboard Shortcuts
    </button>
  </header>
</template>

<style scoped>
.top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
  flex: 0 0 auto;
}
.back {
  color: var(--accent);
  text-decoration: none;
  font-weight: 600;
  font-size: 0.9rem;
}
.title-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex: 1 1 12rem;
  min-width: 0;
  max-width: min(36rem, 70vw);
}
.title-row.editing {
  align-items: flex-start;
  max-width: min(28rem, 100%);
  flex: 1 1 18rem;
  z-index: 5;
}
.title-edit-block {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  flex: 1 1 auto;
  min-width: 0;
  width: 100%;
  padding: 0.35rem 0.4rem 0.45rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  box-shadow: 0 8px 22px color-mix(in srgb, #000 12%, transparent);
}
.title-edit-main {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
}
.title-text {
  margin: 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: inherit;
  font-weight: 700;
  font-size: 1.05rem;
  color: var(--text);
  line-height: 1.25;
}
.title-edit {
  flex: 0 0 auto;
  width: 2rem;
  height: 2rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 1rem;
  cursor: pointer;
  padding: 0;
}
.title-edit:hover {
  border-color: var(--border);
  background: var(--surface);
  color: var(--text);
}
.title-input {
  flex: 1 1 auto;
  min-width: 0;
  width: 100%;
  min-height: 40px;
  padding: 0.35rem 0.55rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg, var(--surface));
  color: var(--text);
  font: inherit;
  font-weight: 650;
  font-size: 1.05rem;
}
.title-details-toggle {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  padding: 0.15rem 0.2rem;
  border: none;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
}
.title-details-toggle:hover {
  color: var(--text);
}
.title-details-chevron {
  font-size: 0.72rem;
  line-height: 1;
}
.title-details {
  display: grid;
  gap: 0.4rem;
  padding-top: 0.15rem;
  border-top: 1px solid var(--border);
}
.title-detail-field {
  display: grid;
  gap: 0.15rem;
  font-size: 0.72rem;
  color: var(--muted);
}
.title-detail-field input {
  font: inherit;
  font-size: 0.88rem;
  color: var(--text);
  min-height: 2rem;
  padding: 0.3rem 0.45rem;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--bg, var(--surface));
}
.title-confirm {
  position: relative;
  flex: 0 0 auto;
  width: 2.25rem;
  height: 2.25rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid color-mix(in srgb, #2a8c5a 45%, var(--border));
  border-radius: 8px;
  background: color-mix(in srgb, #2a8c5a 14%, var(--surface));
  cursor: pointer;
}
.title-confirm-box {
  position: absolute;
  inset: 0;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}
.title-confirm-mark {
  font-weight: 800;
  font-size: 1rem;
  color: #1f6b45;
  pointer-events: none;
}
.title-confirm:hover {
  background: color-mix(in srgb, #2a8c5a 22%, var(--surface));
}
.shortcuts-btn {
  margin-left: auto;
  min-height: 36px;
  padding: 0.3rem 0.7rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 650;
  cursor: pointer;
  white-space: nowrap;
}
.shortcuts-btn:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
}
</style>
