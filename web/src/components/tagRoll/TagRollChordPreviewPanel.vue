<script setup lang="ts">
/**
 * Floating Stack window at the piano-roll playhead.
 * Drag the header; close with ✕ or Esc (editor).
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { ChordAnalysisSegment } from '../../domain/arranging/chordAnalysisBar'
import { buildChordStackPreview } from '../../lib/tagRoll/chordStackPreview'
import { renderChordStackPreview } from '../../lib/tagRoll/sheetScore/renderChordStackPreview'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import { useTagRollStore } from '../../stores/tagRoll'

const props = defineProps<{
  open: boolean
  detectSegments?: readonly ChordAnalysisSegment[] | null
}>()

const emit = defineEmits<{
  close: []
}>()

const store = useTagRollStore()
const project = computed(() => store.current)
const preview = computed(() => {
  const p = project.value
  if (!p) return null
  return buildChordStackPreview({
    project: p,
    tick: p.view.playheadTick ?? 0,
    detectSegments: props.detectSegments,
  })
})

const panelRef = ref<HTMLElement | null>(null)
const scoreRef = ref<HTMLElement | null>(null)
const pos = ref({ x: 0, y: 0 })
const positioned = ref(false)
let drag:
  | {
      pointerId: number
      startX: number
      startY: number
      origX: number
      origY: number
    }
  | null = null
let renderSeq = 0

const PANEL_W = 280
const PANEL_MARGIN = 12

function clampPos(x: number, y: number): { x: number; y: number } {
  const el = panelRef.value
  const w = el?.offsetWidth || PANEL_W
  const h = el?.offsetHeight || 280
  const maxX = Math.max(PANEL_MARGIN, window.innerWidth - w - PANEL_MARGIN)
  const maxY = Math.max(
    PANEL_MARGIN,
    window.innerHeight - Math.min(h, window.innerHeight - PANEL_MARGIN * 2) - PANEL_MARGIN,
  )
  return {
    x: Math.min(maxX, Math.max(PANEL_MARGIN, x)),
    y: Math.min(maxY, Math.max(PANEL_MARGIN, y)),
  }
}

/** Lower-right of the piano-roll column (`.roll-col`), else lower-right of the viewport. */
function placeDefaultLowerRight(): void {
  const el = panelRef.value
  const w = el?.offsetWidth || PANEL_W
  const h = el?.offsetHeight || 280
  const roll = document.querySelector('.tr-ed .roll-col') as HTMLElement | null
  if (roll) {
    const r = roll.getBoundingClientRect()
    pos.value = clampPos(r.right - w - PANEL_MARGIN, r.bottom - h - PANEL_MARGIN)
  } else {
    pos.value = clampPos(
      window.innerWidth - w - PANEL_MARGIN,
      window.innerHeight - h - PANEL_MARGIN,
    )
  }
  positioned.value = true
}

function onDragPointerDown(e: PointerEvent): void {
  if (e.button !== 0) return
  const t = e.target as HTMLElement | null
  if (t?.closest('button, a, input, select, textarea, label')) return
  drag = {
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    origX: pos.value.x,
    origY: pos.value.y,
  }
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  e.preventDefault()
}

function onDragPointerMove(e: PointerEvent): void {
  if (!drag || e.pointerId !== drag.pointerId) return
  pos.value = clampPos(
    drag.origX + (e.clientX - drag.startX),
    drag.origY + (e.clientY - drag.startY),
  )
}

function onDragPointerUp(e: PointerEvent): void {
  if (!drag || e.pointerId !== drag.pointerId) return
  drag = null
  try {
    ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
  } catch {
    /* already released */
  }
}

function onWinResize(): void {
  // Window size change forgets a dragged spot and re-anchors lower-right.
  positioned.value = false
  if (!props.open) return
  void nextTick(() => placeDefaultLowerRight())
}

async function paintScore(): Promise<void> {
  const p = project.value
  const snap = preview.value
  const host = scoreRef.value
  if (!props.open || !p || !snap || !host) return
  const seq = ++renderSeq
  try {
    await renderChordStackPreview({ host, project: p, preview: snap })
  } catch {
    if (seq === renderSeq) host.replaceChildren()
  }
  if (seq !== renderSeq) return
  if (positioned.value) pos.value = clampPos(pos.value.x, pos.value.y)
}

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    await nextTick()
    if (!positioned.value) placeDefaultLowerRight()
    else pos.value = clampPos(pos.value.x, pos.value.y)
    await paintScore()
  },
  { immediate: true },
)

watch(
  preview,
  () => {
    if (props.open) void paintScore()
  },
)

onMounted(() => {
  window.addEventListener('resize', onWinResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', onWinResize)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && project && preview"
      ref="panelRef"
      class="tr-chord-preview"
      role="complementary"
      aria-label="Stack"
      aria-modal="false"
      :style="{ left: `${pos.x}px`, top: `${pos.y}px` }"
    >
      <header
        class="head"
        title="Drag to move"
        @pointerdown="onDragPointerDown"
        @pointermove="onDragPointerMove"
        @pointerup="onDragPointerUp"
        @pointercancel="onDragPointerUp"
      >
        <h2 class="title">Stack</h2>
        <button
          type="button"
          class="btn ghost x"
          :aria-label="tagRollTip('Close', 'Esc')"
          :title="tagRollTip('Close', 'Esc')"
          @click="emit('close')"
        >
          ✕
        </button>
      </header>

      <p class="chord-name">
        {{ preview.chordName }}
        <span v-if="preview.roman" class="roman">{{ preview.roman }}</span>
      </p>
      <p class="note-line">{{ preview.noteLine }}</p>
      <ul v-if="preview.notes.length" class="note-list">
        <li v-for="n in preview.notes" :key="n.partId">
          <span class="swatch" :style="{ background: n.color }" aria-hidden="true" />
          <span class="part">{{ n.partName }}</span>
          <span class="pitch">{{ n.name }}</span>
          <span v-if="n.held" class="held">held</span>
        </li>
      </ul>
      <div ref="scoreRef" class="score" aria-hidden="true" />
    </div>
  </Teleport>
</template>

<style scoped>
.tr-chord-preview {
  position: fixed;
  z-index: 221;
  display: grid;
  gap: 0.4rem;
  width: min(17.5rem, calc(100vw - 1.5rem));
  max-height: calc(100dvh - 1.5rem);
  overflow-x: hidden;
  overflow-y: auto;
  padding: 0.55rem 0.65rem 0.7rem;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: color-mix(in srgb, var(--surface) 96%, transparent);
  box-shadow:
    0 12px 40px color-mix(in srgb, #000 18%, transparent),
    0 0 0 1px color-mix(in srgb, var(--border) 80%, transparent);
  color: var(--text);
  pointer-events: auto;
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  cursor: grab;
  user-select: none;
  touch-action: none;
  margin: -0.1rem -0.1rem 0;
  padding: 0.1rem;
  border-radius: 8px;
}
.head:active {
  cursor: grabbing;
}
.title {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  pointer-events: none;
}
.btn.ghost {
  min-height: 1.7rem;
  padding: 0.1rem 0.45rem;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 0.75rem;
  font-weight: 650;
  cursor: pointer;
}
.btn.x {
  min-width: 1.7rem;
  padding: 0.1rem 0.35rem;
}
.chord-name {
  margin: 0;
  font-size: 1.35rem;
  font-weight: 750;
  line-height: 1.15;
}
.roman {
  margin-left: 0.4rem;
  font-size: 0.95rem;
  font-weight: 650;
  color: var(--muted);
}
.note-line {
  margin: 0;
  font-size: 0.78rem;
  color: var(--muted);
  line-height: 1.35;
}
.note-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.18rem;
}
.note-list li {
  display: grid;
  grid-template-columns: 0.7rem minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.82rem;
}
.swatch {
  width: 0.7rem;
  height: 0.7rem;
  border-radius: 999px;
}
.part {
  color: var(--muted);
}
.pitch {
  font-weight: 700;
}
.held {
  font-size: 0.68rem;
  font-weight: 650;
  color: var(--muted);
}
.score {
  min-height: 9rem;
  overflow: hidden;
  background: #fff;
  border-radius: 6px;
}
.score :deep(svg) {
  display: block;
  max-width: 100%;
  height: auto;
}
</style>
