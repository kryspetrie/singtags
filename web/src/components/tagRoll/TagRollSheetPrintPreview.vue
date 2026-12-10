<script setup lang="ts">
/**
 * Print preview — same sheet viewport paint path as page view.
 * Print… rasterizes pages (PDF export path) into an iframe so SMuFL glyphs
 * survive; live DOM clones drop Bravura in the print document.
 */
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { ChordAnalysisSegment } from '../../domain/arranging/chordAnalysisBar'
import { printDomViaIframe } from '../../lib/tagRoll/sheetPrintViaIframe'
import type { TagRollProject } from '../../lib/tagRoll/types'
import TagRollSheetViewport from './TagRollSheetViewport.vue'

const props = defineProps<{
  project: TagRollProject
  detectSegments?: readonly ChordAnalysisSegment[]
}>()

const emit = defineEmits<{
  close: []
}>()

const canvasWrapRef = ref<HTMLElement | null>(null)
const viewportRef = ref<{
  getPageCount?: () => number
  getLayout?: () => { pages?: { length: number } } | null
} | null>(null)

/** Bumped after viewport layout settles so page count updates. */
const layoutTick = ref(0)
let layoutPoll: ReturnType<typeof setInterval> | null = null

const pageCount = computed(() => {
  layoutTick.value
  return (
    viewportRef.value?.getPageCount?.() ??
    viewportRef.value?.getLayout?.()?.pages?.length ??
    1
  )
})

const printing = ref(false)

async function onPrint(): Promise<void> {
  if (printing.value) return
  printing.value = true
  try {
    await printDomViaIframe(canvasWrapRef.value, {
      project: props.project,
      detectSegments: props.detectSegments,
      pageWidthIn: props.project.view.sheetPageWidthIn ?? 8.5,
      pageHeightIn: props.project.view.sheetPageHeightIn ?? 11,
    })
  } finally {
    printing.value = false
  }
}

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault()
    emit('close')
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  layoutPoll = setInterval(() => {
    layoutTick.value++
    if ((viewportRef.value?.getPageCount?.() ?? 0) > 0) {
      if (layoutPoll) clearInterval(layoutPoll)
      layoutPoll = null
    }
  }, 200)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKey)
  document.getElementById('tag-roll-sheet-print-frame')?.remove()
  if (layoutPoll) clearInterval(layoutPoll)
})
</script>

<template>
  <Teleport to="body">
    <div
      class="sheet-print-root print-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Print preview"
    >
      <header class="bar">
        <div>
          <h2 class="title">Print preview</h2>
          <p class="sub">
            {{ pageCount }} page{{ pageCount === 1 ? '' : 's' }} ·
            {{ (project.view.sheetPageWidthIn ?? 8.5).toFixed(2) }}″ ×
            {{ (project.view.sheetPageHeightIn ?? 11).toFixed(2) }}″
            · same page view as the editor
          </p>
        </div>
        <div class="actions">
          <button type="button" class="btn" :disabled="printing" @click="onPrint">
            {{ printing ? 'Preparing…' : 'Print…' }}
          </button>
          <button type="button" class="btn ghost" @click="emit('close')">Close</button>
        </div>
      </header>
      <div ref="canvasWrapRef" class="canvas-wrap">
        <TagRollSheetViewport
          ref="viewportRef"
          class="print-viewport"
          :project="project"
          :detect-segments="detectSegments"
          preview
        />
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.print-overlay {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: flex;
  flex-direction: column;
  background: color-mix(in srgb, #1a1a1a 55%, transparent);
  backdrop-filter: blur(2px);
}
.bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.75rem 1rem;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  color: var(--text);
}
.title {
  margin: 0;
  font-size: 1rem;
}
.sub {
  margin: 0.15rem 0 0;
  font-size: 0.78rem;
  color: var(--muted);
}
.actions {
  display: flex;
  gap: 0.45rem;
}
.btn {
  font: inherit;
  min-height: 34px;
  padding: 0.35rem 0.85rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--accent);
  color: var(--on-accent, #fff);
  cursor: pointer;
}
.btn.ghost {
  background: var(--surface);
  color: var(--text);
}
.canvas-wrap {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 1.25rem;
  display: flex;
  justify-content: center;
  align-items: flex-start;
}
.print-viewport {
  margin: 0 auto;
}
</style>
