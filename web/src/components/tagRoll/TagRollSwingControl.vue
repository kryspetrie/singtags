<script setup lang="ts">
/** Toolbar swing readout: current feel on the button, amount + unit in a popover. */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { placePopoverNearAnchor } from '../../lib/tagRoll/placePopover'
import { tagRollTip } from '../../lib/tagRoll/shortcuts'
import {
  swingToolbarLabel,
  TAG_ROLL_SWING_SHUFFLE_AMOUNT,
} from '../../lib/tagRoll/swingMap'
import { useTagRollStore } from '../../stores/tagRoll'

const store = useTagRollStore()
const project = computed(() => store.current)
const open = ref(false)
const btnRef = ref<HTMLButtonElement | null>(null)
const popRef = ref<HTMLElement | null>(null)
const popStyle = ref<Record<string, string>>({})

const label = computed(() => swingToolbarLabel(project.value?.swing))
const amount = computed(() => project.value?.swing?.amount ?? 0)
const unit = computed(() => project.value?.swing?.unit ?? 'eighth')
const on = computed(() => !!project.value?.swing?.enabled && amount.value > 0)

function place(): void {
  const btn = btnRef.value
  if (!btn) return
  const placed = placePopoverNearAnchor(btn.getBoundingClientRect(), {
    minWidth: 220,
    preferredWidth: 240,
    panelHeightPx: popRef.value?.offsetHeight || 148,
  })
  popStyle.value = {
    top: placed.top,
    left: placed.left,
    minWidth: placed.minWidth,
    maxHeight: `${placed.maxHeightPx}px`,
  }
}

async function toggle(): Promise<void> {
  open.value = !open.value
  if (!open.value) return
  await nextTick()
  place()
}

function close(): void {
  open.value = false
}

function onAmount(e: Event): void {
  const v = Number((e.target as HTMLInputElement).value)
  if (!Number.isFinite(v)) return
  store.setSwing({ amount: v, enabled: v > 0, style: 'triplet' })
}

function setUnit(next: 'eighth' | 'sixteenth'): void {
  store.setSwing({ unit: next, style: 'triplet' })
}

function onDocPointer(e: PointerEvent): void {
  if (!open.value) return
  const t = e.target
  if (!(t instanceof Node)) return
  if (btnRef.value?.contains(t) || popRef.value?.contains(t)) return
  close()
}

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape' && open.value) {
    e.preventDefault()
    close()
  }
}

watch(open, (isOpen) => {
  if (isOpen) {
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
  } else {
    window.removeEventListener('resize', place)
    window.removeEventListener('scroll', place, true)
  }
})

onMounted(() => {
  document.addEventListener('pointerdown', onDocPointer, true)
  document.addEventListener('keydown', onKey, true)
})
onUnmounted(() => {
  document.removeEventListener('pointerdown', onDocPointer, true)
  document.removeEventListener('keydown', onKey, true)
  window.removeEventListener('resize', place)
  window.removeEventListener('scroll', place, true)
})
</script>

<template>
  <div v-if="project" class="swing-ctl">
    <button
      ref="btnRef"
      type="button"
      class="swing-btn"
      :class="{ on, open }"
      :aria-expanded="open"
      aria-haspopup="dialog"
      :aria-label="`Swing ${label}`"
      :title="tagRollTip('Swing feel for playback and MP3. The edit grid stays straight.')"
      @click="toggle"
    >
      <span class="k">Swing</span>
      <span class="v">{{ label }}</span>
    </button>
    <Teleport to="body">
      <div
        v-if="open"
        ref="popRef"
        class="swing-pop"
        role="dialog"
        aria-label="Swing settings"
        :style="popStyle"
        @pointerdown.stop
      >
        <label class="row">
          <span class="lbl">Amount {{ Math.round(amount * 100) }}%</span>
          <input
            type="range"
            class="range"
            min="0"
            max="1"
            step="0.01"
            list="tag-roll-swing-notches"
            :value="amount"
            aria-label="Swing amount"
            @input="onAmount"
          />
          <datalist id="tag-roll-swing-notches">
            <option :value="0" label="Straight"></option>
            <option :value="TAG_ROLL_SWING_SHUFFLE_AMOUNT" label="Shuffle"></option>
            <option :value="1" label="Full"></option>
          </datalist>
        </label>
        <div class="row unit" role="group" aria-label="Swing unit">
          <span class="lbl">Unit</span>
          <button
            type="button"
            class="unit-btn"
            :class="{ on: unit === 'eighth' }"
            :aria-pressed="unit === 'eighth'"
            @click="setUnit('eighth')"
          >8th</button>
          <button
            type="button"
            class="unit-btn"
            :class="{ on: unit === 'sixteenth' }"
            :aria-pressed="unit === 'sixteenth'"
            @click="setUnit('sixteenth')"
          >16th</button>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.swing-ctl {
  display: inline-flex;
  flex: 0 0 auto;
}
.swing-btn {
  display: inline-flex;
  align-items: baseline;
  gap: 0.35rem;
  min-height: 1.6rem;
  padding: 0.1rem 0.45rem;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  cursor: pointer;
  white-space: nowrap;
}
.swing-btn .k {
  font-size: 0.68rem;
  font-weight: 650;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
.swing-btn .v {
  font-size: 0.82rem;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}
.swing-btn.on,
.swing-btn.open {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
}
.swing-btn.on .v,
.swing-btn.open .v {
  color: var(--accent);
}
.swing-pop {
  position: fixed;
  z-index: 120;
  display: grid;
  gap: 0.55rem;
  padding: 0.65rem 0.7rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 8px 24px color-mix(in srgb, #000 18%, transparent);
  box-sizing: border-box;
}
.row {
  display: grid;
  gap: 0.3rem;
}
.row.unit {
  grid-template-columns: auto auto auto;
  align-items: center;
  gap: 0.35rem;
}
.lbl {
  font-size: 0.68rem;
  font-weight: 700;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
.range {
  width: 100%;
  accent-color: var(--accent);
}
.unit-btn {
  min-height: 1.7rem;
  padding: 0.1rem 0.5rem;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg, var(--surface));
  color: var(--text);
  font: inherit;
  font-size: 0.8rem;
  cursor: pointer;
}
.unit-btn.on {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
  color: var(--accent);
}
</style>
