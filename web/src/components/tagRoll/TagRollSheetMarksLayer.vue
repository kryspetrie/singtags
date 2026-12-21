<script setup lang="ts">
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import type { SheetMarkSel } from '../../lib/tagRoll/sheetMarkLayoutApi'
import type { SheetExprMark } from '../../composables/useSheetViewportMarks'

defineProps<{
  layoutEdit: boolean
  previewMode: boolean
  markSelection: SheetMarkSel | null
  overlapMarkIds: readonly string[]
  exprMarks: readonly SheetExprMark[]
  chordMarkBoxes: readonly {
    id: string
    spanId?: string
    label: string
    left: number
    top: number
    width: number
    markStyle: string
    variant: string
  }[]
  lyricMarkBoxes: readonly {
    id: string
    noteId: string
    fallbackKey: string
    label: string
    left: number
    top: number
    width: number
    height: number
  }[]
  restMarkBoxes: readonly {
    id: string
    restKey: string
    degree: number
    left: number
    top: number
    width: number
    height: number
  }[]
  selectedMeasureHighlights: readonly {
    id: string
    x: number
    y: number
    w: number
    h: number
  }[]
  playbackHighlights: readonly {
    id: string
    x: number
    y: number
    w: number
    h: number
  }[]
  playhead: { x: number; y: number; height: number } | null
}>()

const emit = defineEmits<{
  exprPointerDown: [m: { id: string; source: string }, e: PointerEvent]
  exprDblClick: [m: { id: string; source: string }, e: MouseEvent]
  chordPointerDown: [
    box: { id: string; spanId?: string; fallbackKey?: string },
    e: PointerEvent,
  ]
  chordDblClick: [
    box: { id: string; spanId?: string; fallbackKey?: string },
    e: MouseEvent,
  ]
  lyricPointerDown: [
    box: { id: string; noteId: string; fallbackKey: string },
    e: PointerEvent,
  ]
  lyricDblClick: [
    box: { id: string; noteId: string; fallbackKey: string },
    e: MouseEvent,
  ]
  restPointerDown: [
    box: { id: string; restKey: string; degree: number },
    e: PointerEvent,
  ]
  restDblClick: [
    box: { id: string; restKey: string; degree: number },
    e: MouseEvent,
  ]
}>()
</script>

<template>
  <div class="marks-root" :class="{ 'layout-edit': layoutEdit }">
        <div class="expr-layer" aria-hidden="true">
          <div
            v-for="m in exprMarks"
            :key="`ex-${m.id}`"
            class="expr-mark sheet-mark layout-editable"
            :class="[
              m.kind,
              {
                selected:
                  markSelection?.kind === (m.source === 'tempo' ? 'tempo' : 'expr') &&
                  markSelection.id === m.id,
                overlap: overlapMarkIds.includes(`${m.source}:${m.id}`),
              },
            ]"
            :style="{
              left: `${m.left}px`,
              top: `${m.top}px`,
              width: m.kind === 'rit' || m.kind === 'accel' ? `${m.width}px` : undefined,
            }"
            :title="
              layoutEdit
                ? tagRollTip('Drag to move · double-click to reset · arrows nudge')
                : undefined
            "
            @pointerdown.stop="emit('exprPointerDown', m, $event)"
            @dblclick.stop="emit('exprDblClick', m, $event)"
          >
            <span v-if="m.kind === 'fermata'" class="ferm">𝄐</span>
            <span v-else-if="m.kind === 'tempo'" class="tempo-mark">♩={{ m.bpm }}</span>
            <template v-else>
              <span class="ramp-label">{{ m.label }}</span>
              <span class="ramp-bpm start">♩={{ m.startBpm }}</span>
              <span class="ramp-bpm end">♩={{ m.endBpm }}</span>
            </template>
          </div>
          <!-- Span backgrounds first; boxed draws its own tight border on the label. -->
          <div
            v-for="box in chordMarkBoxes"
            v-show="box.markStyle === 'span'"
            :key="`bg-${box.id}`"
            class="chord-mark-bg span"
            :class="box.variant"
            :style="{
              left: `${box.left}px`,
              top: `${box.top}px`,
              width: `${box.width}px`,
            }"
            aria-hidden="true"
          />
          <div
            v-for="box in chordMarkBoxes"
            :key="`tx-${box.id}`"
            class="chord-mark-label sheet-mark layout-editable"
            :class="[
              box.variant,
              box.markStyle,
              {
                selected:
                  markSelection?.kind === 'chord' && markSelection.spanId === box.spanId,
                overlap: overlapMarkIds.includes(`chord:${box.spanId}`),
              },
            ]"
            :style="{
              left: `${box.left}px`,
              top: `${box.top}px`,
              width: `${box.width}px`,
            }"
            :title="
              layoutEdit
                ? tagRollTip(
                    `${box.label} · drag freely (or Shift+drag for one axis) · arrows nudge · double-click to reset`,
                  )
                : box.label
            "
            @pointerdown.stop="emit('chordPointerDown', box, $event)"
            @dblclick.stop="emit('chordDblClick', box, $event)"
          >
            {{ box.label }}
          </div>
          <!-- Transparent hit targets over SVG straight lyrics (Edit layout). -->
          <div
            v-for="box in lyricMarkBoxes"
            :key="box.id"
            class="lyric-mark sheet-mark layout-editable"
            :class="{
              selected:
                markSelection?.kind === 'lyric' && markSelection.noteId === box.noteId,
            }"
            :style="{
              left: `${box.left}px`,
              top: `${box.top}px`,
              width: `${box.width}px`,
              height: `${box.height}px`,
            }"
            :title="
              layoutEdit
                ? tagRollTip(`${box.label} · drag to move · double-click to reset`)
                : undefined
            "
            @pointerdown.stop="emit('lyricPointerDown', box, $event)"
            @dblclick.stop="emit('lyricDblClick', box, $event)"
          />
          <div
            v-for="box in restMarkBoxes"
            :key="box.id"
            class="rest-mark sheet-mark layout-editable"
            :class="{
              selected:
                markSelection?.kind === 'rest' && markSelection.restKey === box.restKey,
            }"
            :style="{
              left: `${box.left}px`,
              top: `${box.top}px`,
              width: `${box.width}px`,
              height: `${box.height}px`,
            }"
            :title="
              layoutEdit
                ? tagRollTip('Rest · drag up/down · double-click to reset')
                : undefined
            "
            @pointerdown.stop="emit('restPointerDown', box, $event)"
            @dblclick.stop="emit('restDblClick', box, $event)"
          />
        </div>
        <div
          v-for="h in selectedMeasureHighlights"
          v-show="!previewMode"
          :key="h.id"
          class="measure-select"
          :style="{
            width: `${h.w}px`,
            height: `${h.h}px`,
            transform: `translate(${h.x}px, ${h.y}px)`,
          }"
        />
        <div
          v-for="h in playbackHighlights"
          v-show="!previewMode"
          :key="h.id"
          class="playback-measure"
          :style="{
            width: `${h.w}px`,
            height: `${h.h}px`,
            transform: `translate(${h.x}px, ${h.y}px)`,
          }"
        />
        <div
          v-if="playhead"
          class="playhead"
          :style="{
            height: `${playhead.height}px`,
            left: `${playhead.x}px`,
            top: `${playhead.y}px`,
          }"
        />
  </div>
</template>

<style scoped>
.marks-root {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 1;
}
.expr-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 1;
}
.expr-mark {
  position: absolute;
  pointer-events: auto;
  cursor: pointer;
  z-index: 3;
}
.chord-mark-bg {
  position: absolute;
  box-sizing: border-box;
  z-index: 1;
  min-height: calc(16px * var(--sheet-size, 1));
  height: calc(18px * var(--sheet-size, 1));
  border-radius: 4px;
  border: 1px solid color-mix(in srgb, #1a1a1a 35%, transparent);
  background: color-mix(in srgb, #fff 92%, #e8e4dc);
  pointer-events: none;
}
.chord-mark-bg.sketch {
  border-color: color-mix(in srgb, #1d6a9f 55%, transparent);
  background: color-mix(in srgb, #dceaf5 70%, #fff);
}
.chord-mark-bg.detected {
  border-color: color-mix(in srgb, #6a5a3a 45%, transparent);
  background: color-mix(in srgb, #f5efe3 85%, #fff);
  border-style: dashed;
}
.chord-mark-label {
  position: absolute;
  box-sizing: border-box;
  z-index: 2;
  display: flex;
  align-items: center;
  min-height: calc(16px * var(--sheet-size, 1));
  height: calc(18px * var(--sheet-size, 1));
  padding: 0.1em 0.35em;
  color: #1a1a1a;
  font-family: var(--sheet-text-font, serif);
  font-size: calc(0.72rem * var(--sheet-size, 1));
  font-weight: 700;
  letter-spacing: 0.01em;
  line-height: 1.15;
  white-space: nowrap;
  pointer-events: auto;
  cursor: pointer;
}
.sheet-mark {
  touch-action: none;
  cursor: default;
}
.marks-root:not(.layout-edit) .sheet-mark {
  pointer-events: none;
}
/* Phase 1: light always-on outlines in Edit layout; stronger on hover / selection. */
.marks-root.layout-edit .sheet-mark.layout-editable {
  pointer-events: auto;
  cursor: grab;
  outline: 1px solid color-mix(in srgb, var(--accent, #2a6f97) 28%, transparent);
  outline-offset: 2px;
  transition: outline-color 0.12s ease, outline-width 0.12s ease, box-shadow 0.12s ease;
}
.marks-root.layout-edit .sheet-mark.layout-editable:hover {
  outline: 1.5px solid color-mix(in srgb, var(--accent, #2a6f97) 72%, transparent);
  outline-offset: 2px;
  z-index: 4;
}
.marks-root.layout-edit .sheet-mark.layout-editable:active {
  cursor: grabbing;
}
.marks-root.layout-edit .sheet-mark.layout-editable.selected,
.marks-root.layout-edit .chord-mark-label.layout-editable.selected,
.marks-root.layout-edit .expr-mark.layout-editable.selected,
.marks-root.layout-edit .lyric-mark.layout-editable.selected,
.marks-root.layout-edit .rest-mark.layout-editable.selected {
  outline: 2px solid var(--accent, #2a6f97);
  outline-offset: 1px;
  z-index: 5;
}
.marks-root.layout-edit .sheet-mark.layout-editable.overlap,
.marks-root.layout-edit .chord-mark-label.layout-editable.overlap,
.marks-root.layout-edit .expr-mark.layout-editable.overlap {
  outline-style: dashed;
  box-shadow: 0 0 0 2px color-mix(in srgb, #c45c26 70%, transparent);
}
.lyric-mark,
.rest-mark {
  position: absolute;
  box-sizing: border-box;
  z-index: 2;
  pointer-events: auto;
  cursor: pointer;
  background: transparent;
}
.chord-mark-label.span {
  justify-content: center;
}
.chord-mark-label.boxed,
.chord-mark-label.off {
  justify-content: flex-start;
  height: auto;
  min-height: calc(1.2em + 4px);
  padding: 0.18em 0.42em;
  line-height: 1.2;
}
.chord-mark-label.boxed {
  border: 1.25px solid #000;
  border-radius: 2px;
  background: transparent;
}
.chord-mark-label.sketch {
  color: #143d5c;
}
.chord-mark-label.detected {
  color: #4a4030;
  font-weight: 650;
}
.chord-mark-label.boxed.sketch,
.chord-mark-label.boxed.detected {
  color: #000;
}
.expr-mark.fermata {
  transform: translateX(-50%);
  line-height: 1;
}
.ferm {
  display: block;
  /* Keep at 48 — never shrink to chase vertical placement. */
  font-size: calc(48px * var(--sheet-size, 1));
  line-height: 1;
  /* Music fonts put 𝄐 ink in the top of the em; crop empty bottom so the
     layout box matches the ink and doesn’t inflate collision height. */
  height: 0.5em;
  overflow: visible;
  color: #1a1a1a;
}
.expr-mark.tempo {
  transform: translateX(-2px);
  margin-top: calc(4px * var(--sheet-size, 1));
}
.tempo-mark {
  display: inline-block;
  font-family: var(--sheet-text-font, serif);
  font-size: calc(14px * var(--sheet-size, 1));
  font-weight: 700;
  letter-spacing: 0.01em;
  color: #1a1a1a;
  background: color-mix(in srgb, #fff 88%, transparent);
  padding: 0 3px;
  border-radius: 3px;
  white-space: nowrap;
}
.expr-mark.rit,
.expr-mark.accel {
  margin-top: calc(2px * var(--sheet-size, 1));
  height: calc(22px * var(--sheet-size, 1));
  min-width: 4.5em;
}
.expr-mark.rit::after,
.expr-mark.accel::after {
  content: '';
  position: absolute;
  left: 2.5em;
  right: 0;
  top: calc(8px * var(--sheet-size, 1));
  border-top: calc(2px * var(--sheet-size, 1)) dashed #3d3a34;
}
.ramp-label {
  position: absolute;
  top: calc(-2px * var(--sheet-size, 1));
  left: 0;
  font-family: var(--sheet-text-font, serif);
  font-size: calc(14px * var(--sheet-size, 1));
  font-weight: 700;
  font-style: italic;
  letter-spacing: 0.02em;
  color: #3d3a34;
  background: color-mix(in srgb, #fff 85%, transparent);
  padding: 0 3px;
  border-radius: 3px;
  white-space: nowrap;
}
.ramp-bpm {
  position: absolute;
  top: calc(10px * var(--sheet-size, 1));
  font-size: calc(11px * var(--sheet-size, 1));
  font-weight: 650;
  color: #3d3a34;
  background: color-mix(in srgb, #fff 88%, transparent);
  padding: 0 2px;
  border-radius: 2px;
  white-space: nowrap;
}
.ramp-bpm.start {
  left: 2.5em;
}
.ramp-bpm.end {
  right: 0;
  transform: translateX(40%);
}
.measure-select {
  position: absolute;
  top: 0;
  left: 0;
  border-radius: 4px;
  pointer-events: none;
  z-index: 1;
  background: color-mix(in srgb, var(--accent, #2a6f97) 12%, transparent);
  box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--accent, #2a6f97) 55%, transparent);
}
.playback-measure {
  position: absolute;
  top: 0;
  left: 0;
  border-radius: 4px;
  pointer-events: none;
  z-index: 1;
  background: color-mix(in srgb, #c45c26 16%, transparent);
  box-shadow: inset 0 0 0 2px color-mix(in srgb, #c45c26 45%, transparent);
}
.playhead {
  position: absolute;
  width: 2px;
  margin-left: -1px;
  background: #c45c26;
  pointer-events: none;
  z-index: 2;
  /* No transform transition — system wraps must teleport (not CR then LF). */
  transition: none;
}
</style>
