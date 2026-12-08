<script setup lang="ts">
/**
 * Compact 2D pad for paired sheet offsets (e.g. Chord Y × Expr Y).
 * Drag the thumb; click the pad to jump; optional reset.
 */
import { computed, onBeforeUnmount, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    x: number
    y: number
    xMin: number
    xMax: number
    yMin: number
    yMax: number
    xLabel?: string
    yLabel?: string
    /**
     * When true, pad-top maps to yMax. For sheet offsets (negative = up on score),
     * leave false so pad-top = yMin.
     */
    invertY?: boolean
    disabled?: boolean
  }>(),
  {
    xLabel: 'X',
    yLabel: 'Y',
    invertY: false,
    disabled: false,
  },
)

const emit = defineEmits<{
  'update:x': [value: number]
  'update:y': [value: number]
  begin: []
  end: []
}>()

const padEl = ref<HTMLElement | null>(null)
const dragging = ref(false)
let activePointer: number | null = null

const xSpan = computed(() => Math.max(1e-6, props.xMax - props.xMin))
const ySpan = computed(() => Math.max(1e-6, props.yMax - props.yMin))

const thumbStyle = computed(() => {
  const nx = (props.x - props.xMin) / xSpan.value
  const nyRaw = (props.y - props.yMin) / ySpan.value
  const ny = props.invertY ? 1 - nyRaw : nyRaw
  return {
    left: `${Math.max(0, Math.min(1, nx)) * 100}%`,
    top: `${Math.max(0, Math.min(1, ny)) * 100}%`,
  }
})

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n))
}

function readAtClient(clientX: number, clientY: number): { x: number; y: number } | null {
  const el = padEl.value
  if (!el) return null
  const r = el.getBoundingClientRect()
  if (!(r.width > 0) || !(r.height > 0)) return null
  const nx = clamp((clientX - r.left) / r.width, 0, 1)
  const nyUi = clamp((clientY - r.top) / r.height, 0, 1)
  const ny = props.invertY ? 1 - nyUi : nyUi
  return {
    x: props.xMin + nx * xSpan.value,
    y: props.yMin + ny * ySpan.value,
  }
}

function commit(clientX: number, clientY: number): void {
  const next = readAtClient(clientX, clientY)
  if (!next) return
  emit('update:x', Math.round(next.x))
  emit('update:y', Math.round(next.y))
}

function onPointerDown(e: PointerEvent): void {
  if (props.disabled || e.button !== 0) return
  e.preventDefault()
  padEl.value?.setPointerCapture?.(e.pointerId)
  activePointer = e.pointerId
  dragging.value = true
  emit('begin')
  commit(e.clientX, e.clientY)
}

function onPointerMove(e: PointerEvent): void {
  if (!dragging.value || e.pointerId !== activePointer) return
  commit(e.clientX, e.clientY)
}

function endDrag(e: PointerEvent): void {
  if (e.pointerId !== activePointer) return
  activePointer = null
  if (dragging.value) {
    dragging.value = false
    emit('end')
  }
}

function reset(): void {
  emit('begin')
  emit('update:x', 0)
  emit('update:y', 0)
  emit('end')
}

onBeforeUnmount(() => {
  if (dragging.value) emit('end')
})
</script>

<template>
  <div class="xy-wrap" :class="{ disabled }">
    <div class="xy-meta">
      <span class="xy-readout">{{ xLabel }} {{ Math.round(x) }}</span>
      <span class="xy-readout">{{ yLabel }} {{ Math.round(y) }}</span>
      <button type="button" class="xy-reset" :disabled="disabled || (x === 0 && y === 0)" @click="reset">
        Reset
      </button>
    </div>
    <div
      ref="padEl"
      class="xy-pad"
      role="slider"
      :aria-label="`${xLabel} / ${yLabel} pad`"
      :aria-valuetext="`${xLabel} ${Math.round(x)}, ${yLabel} ${Math.round(y)}`"
      :aria-disabled="disabled"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="endDrag"
      @pointercancel="endDrag"
    >
      <span class="xy-cross h" aria-hidden="true" />
      <span class="xy-cross v" aria-hidden="true" />
      <span class="xy-thumb" :style="thumbStyle" aria-hidden="true" />
      <span class="xy-axis y-pos" aria-hidden="true">↑ {{ yLabel }}</span>
      <span class="xy-axis x-pos" aria-hidden="true">{{ xLabel }} →</span>
    </div>
  </div>
</template>

<style scoped>
.xy-wrap {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
}
.xy-wrap.disabled {
  opacity: 0.45;
  pointer-events: none;
}
.xy-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem 0.55rem;
  font-size: 0.72rem;
  font-variant-numeric: tabular-nums;
  color: var(--muted);
}
.xy-readout {
  font-weight: 650;
  color: var(--fg, var(--text));
}
.xy-reset {
  margin-left: auto;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--fg, var(--text));
  border-radius: 6px;
  font: inherit;
  font-size: 0.68rem;
  font-weight: 650;
  padding: 0.15rem 0.4rem;
  cursor: pointer;
}
.xy-reset:disabled {
  opacity: 0.4;
  cursor: default;
}
.xy-pad {
  position: relative;
  width: 100%;
  aspect-ratio: 1.15 / 1;
  max-height: 11rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background:
    radial-gradient(
      circle at center,
      color-mix(in srgb, var(--accent) 10%, transparent),
      transparent 55%
    ),
    color-mix(in srgb, var(--bg, var(--surface)) 88%, var(--fg, #000) 6%);
  touch-action: none;
  cursor: crosshair;
  overflow: hidden;
  user-select: none;
}
.xy-cross {
  position: absolute;
  background: color-mix(in srgb, var(--muted) 35%, transparent);
  pointer-events: none;
}
.xy-cross.h {
  left: 8%;
  right: 8%;
  top: 50%;
  height: 1px;
  transform: translateY(-50%);
}
.xy-cross.v {
  top: 8%;
  bottom: 8%;
  left: 50%;
  width: 1px;
  transform: translateX(-50%);
}
.xy-thumb {
  position: absolute;
  width: 14px;
  height: 14px;
  margin: -7px 0 0 -7px;
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--accent) 70%, #fff);
  background: color-mix(in srgb, var(--accent) 55%, var(--surface, #fff));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--bg, #000) 25%, transparent);
  pointer-events: none;
}
.xy-axis {
  position: absolute;
  font-size: 0.62rem;
  font-weight: 650;
  color: var(--muted);
  pointer-events: none;
}
.xy-axis.y-pos {
  top: 0.35rem;
  left: 50%;
  transform: translateX(-50%);
}
.xy-axis.x-pos {
  right: 0.4rem;
  bottom: 0.35rem;
}
</style>
