<script setup lang="ts">
/**
 * Settings Appearance tab: display size, navigation layout, theme, sheet prefs.
 */
import { PRIMARY_NAV_PIN_COUNT, PRIMARY_NAV_PIN_COUNT_MAX } from '../../lib/primaryNav'
import SheetErodePreview from '../SheetErodePreview.vue'
import { APP_THEME_OPTIONS, type AppTheme } from '../../lib/theme'
import { SHEET_ERODE_OPTIONS, type SheetErodeLevel } from '../../lib/sheetErode'
import { useSettingsNavLayout } from './useSettingsNavLayout'

const {
  prefs,
  navChromeMode,
  editingNavLayout,
  navOrderRows,
  showingPinCount,
  isSidebarNavChrome,
  onHandlePointerDown,
  onDragEnter,
  rowDragClass,
  listDraggingClass,
  onNavHideChange,
  onNavInMoreChange,
  navSlotLabel,
  isNavLayoutDefault,
} = useSettingsNavLayout()

function bumpScale(delta: number): void {
  prefs.nudgeUiScale(delta)
}

function onThemeChange(theme: AppTheme): void {
  prefs.setAppTheme(theme)
}

function onSheetErodeChange(level: SheetErodeLevel): void {
  prefs.setSheetErode(level)
}
</script>

<template>
    <section class="card" aria-labelledby="display-h">
      <h2 id="display-h">Display size</h2>
      <p class="hint">Scale the whole app from 70% to 130%.</p>
      <div class="scale-row" role="group" aria-label="Display size">
        <button
          type="button"
          class="btn btn-ghost scale-nudge"
          :disabled="prefs.uiScalePercent <= 70"
          aria-label="Decrease display size"
          @click="bumpScale(-5)"
        >
          −
        </button>
        <span class="scale-pct" aria-live="polite">{{ prefs.uiScalePercent }}%</span>
        <button
          type="button"
          class="btn btn-ghost scale-nudge"
          :disabled="prefs.uiScalePercent >= 130"
          aria-label="Increase display size"
          @click="bumpScale(5)"
        >
          +
        </button>
        <button
          type="button"
          class="btn btn-ghost"
          :disabled="prefs.uiScalePercent === 100"
          @click="prefs.resetUiScale()"
        >
          Reset
        </button>
      </div>
    </section>

    <section class="card" aria-labelledby="nav-h">
      <h2 id="nav-h">Navigation</h2>
      <p class="hint">
        On wide screens, pick a desktop chrome. Phones keep bottom tabs. Settings below apply to
        the layout you select; each mode keeps its own order.
        <template v-if="isSidebarNavChrome">
          Reorder items, then choose In Sidebar or In More. Hidden removes an item entirely
          (Labs features are turned off). If the window is too short, extra Sidebar items spill
          into More (about {{ showingPinCount }} fit on this screen).
        </template>
        <template v-else>
          Checked items appear in the menu bar or More; unchecked items are hidden (Labs features
          are turned off). The first {{ showingPinCount }} visible items sit in the menu bar.
        </template>
      </p>
      <div
        class="layout-choice-grid"
        role="radiogroup"
        aria-label="Desktop navigation layout"
      >
        <label
          class="layout-choice"
          :class="{ on: !prefs.primaryNavDesktopSidebar }"
        >
          <input
            type="radio"
            name="desktop-nav-layout"
            class="theme-radio"
            :checked="!prefs.primaryNavDesktopSidebar"
            @change="prefs.setPrimaryNavDesktopSidebar(false)"
          />
          <span class="layout-preview" aria-hidden="true">
            <span class="layout-preview-frame layout-preview-topbar">
              <span class="layout-preview-top">
                <span class="layout-preview-brand" />
                <span class="layout-preview-pins">
                  <span /><span /><span />
                </span>
              </span>
              <span class="layout-preview-body" />
            </span>
          </span>
          <span class="theme-copy">
            <span class="theme-label">Top bar</span>
            <span class="theme-hint">Pins across the top, like a classic menu bar.</span>
          </span>
        </label>
        <label
          class="layout-choice"
          :class="{ on: prefs.primaryNavDesktopSidebar }"
        >
          <input
            type="radio"
            name="desktop-nav-layout"
            class="theme-radio"
            :checked="prefs.primaryNavDesktopSidebar"
            @change="prefs.setPrimaryNavDesktopSidebar(true)"
          />
          <span class="layout-preview" aria-hidden="true">
            <span class="layout-preview-frame layout-preview-sidebar">
              <span class="layout-preview-row">
                <span class="layout-preview-rail">
                  <span /><span /><span /><span />
                </span>
                <span class="layout-preview-body" />
              </span>
            </span>
          </span>
          <span class="theme-copy">
            <span class="theme-label">Sidebar</span>
            <span class="theme-hint">
              Left rail on wide screens (no top title bar). Collapse « / » is remembered on this
              device.
            </span>
          </span>
        </label>
      </div>
      <template v-if="!isSidebarNavChrome">
        <label
          class="theme-option sheet-pref-toggle nav-override"
          :class="{ on: editingNavLayout.pinOverride }"
        >
          <input
            type="checkbox"
            class="theme-radio"
            role="switch"
            :checked="editingNavLayout.pinOverride"
            :aria-checked="editingNavLayout.pinOverride"
            aria-label="Override max menu size"
            @change="
              prefs.setPrimaryNavPinOverride(navChromeMode, !editingNavLayout.pinOverride)
            "
          />
          <span class="theme-copy">
            <span class="theme-label">Override max menu size</span>
            <span class="theme-hint">
              Default is {{ PRIMARY_NAV_PIN_COUNT }} items (+ More). Raise the count to pin more
              when there is room.
            </span>
          </span>
        </label>
        <div
          v-if="editingNavLayout.pinOverride"
          class="scale-row nav-pin-count"
          role="group"
          aria-label="Preferred menu size"
        >
          <button
            type="button"
            class="btn btn-ghost scale-nudge"
            :disabled="editingNavLayout.pinCount <= 1"
            aria-label="Decrease menu size"
            @click="prefs.nudgePrimaryNavPinCount(navChromeMode, -1)"
          >
            −
          </button>
          <span class="scale-pct" aria-live="polite">{{ editingNavLayout.pinCount }}</span>
          <button
            type="button"
            class="btn btn-ghost scale-nudge"
            :disabled="editingNavLayout.pinCount >= PRIMARY_NAV_PIN_COUNT_MAX"
            aria-label="Increase menu size"
            @click="prefs.nudgePrimaryNavPinCount(navChromeMode, 1)"
          >
            +
          </button>
          <span v-if="showingPinCount < editingNavLayout.pinCount" class="nav-fit-note">
            Showing {{ showingPinCount }} on this screen
          </span>
        </div>
      </template>
      <ol
        class="nav-order-list"
        :class="listDraggingClass"
        aria-label="Navigation order"
      >
        <li
          v-for="row in navOrderRows"
          :key="row.id"
          class="nav-order-row sortable-row"
          :class="[
            rowDragClass(row.id, row.index),
            {
              pinned: row.pinned,
              hidden: !row.available,
              'prefers-more': isSidebarNavChrome && row.prefersMore,
            },
          ]"
          :data-id="row.id"
          :data-index="row.index"
          @pointerenter="onDragEnter($event, row.index)"
        >
          <button
            type="button"
            class="drag-handle"
            :aria-label="`Drag ${row.item.label} to reorder`"
            aria-roledescription="sortable"
            @pointerdown="onHandlePointerDown($event, row.id, row.index)"
          >
            ⠿
          </button>
          <template v-if="isSidebarNavChrome">
            <button
              v-if="row.canPlace"
              type="button"
              class="nav-place-btn"
              :class="{ more: row.prefersMore }"
              :disabled="row.hideChecked"
              :aria-pressed="!row.prefersMore"
              :aria-label="
                row.prefersMore
                  ? `Move ${row.item.label} to sidebar`
                  : `Move ${row.item.label} to More`
              "
              :title="row.prefersMore ? 'In More' : 'In Sidebar'"
              @click="onNavInMoreChange(row.id, !row.prefersMore)"
            >
              {{ row.prefersMore ? 'More' : 'Sidebar' }}
            </button>
            <button
              v-if="row.canHide"
              type="button"
              class="nav-hide-btn"
              :class="{ on: row.hideChecked }"
              :aria-pressed="row.hideChecked"
              :aria-label="
                row.lab
                  ? row.hideChecked
                    ? `Enable ${row.item.label} lab`
                    : `Disable ${row.item.label} lab`
                  : row.hideChecked
                    ? `Show ${row.item.label}`
                    : `Hide ${row.item.label}`
              "
              :title="row.hideChecked ? 'Hidden' : 'Visible'"
              @click="onNavHideChange(row.id, !row.hideChecked)"
            >
              {{ row.hideChecked ? 'Hidden' : 'Hide' }}
            </button>
          </template>
          <button
            v-else-if="row.canHide"
            type="button"
            class="sel-btn"
            :class="{ on: !row.hideChecked }"
            :aria-pressed="!row.hideChecked"
            :aria-label="
              row.lab
                ? row.hideChecked
                  ? `Enable ${row.item.label} lab`
                  : `Disable ${row.item.label} lab`
                : row.hideChecked
                  ? `Show ${row.item.label} in navigation`
                  : `Hide ${row.item.label} from navigation`
            "
            :title="
              row.lab
                ? row.hideChecked
                  ? 'Enable this Labs feature'
                  : 'Disable this Labs feature'
                : row.hideChecked
                  ? 'Show in menu bar / More'
                  : 'Hide from menu bar and More'
            "
            @click="onNavHideChange(row.id, !row.hideChecked)"
          >
            {{ row.hideChecked ? '' : '✓' }}
          </button>
          <div class="nav-order-main">
            <span class="nav-order-title">{{ row.item.label }}</span>
            <span class="nav-order-desc">{{ row.item.desc }}</span>
            <span class="nav-order-slot">{{ navSlotLabel(row) }}</span>
          </div>
        </li>
      </ol>
      <div class="nav-order-actions">
        <button
          type="button"
          class="btn btn-ghost"
          :disabled="isNavLayoutDefault"
          @click="prefs.resetPrimaryNavOrder(navChromeMode)"
        >
          Reset order
        </button>
      </div>
    </section>

    <section class="card" aria-labelledby="theme-h">
      <h2 id="theme-h">Theme</h2>
      <p class="hint">Choose a color theme for the app chrome. Sheet options below adjust chart readability.</p>
      <div class="theme-list" role="radiogroup" aria-labelledby="theme-h">
        <label
          v-for="opt in APP_THEME_OPTIONS"
          :key="opt.value"
          class="theme-option"
          :class="{ on: prefs.appTheme === opt.value }"
        >
          <input
            type="radio"
            name="app-theme"
            class="theme-radio"
            :value="opt.value"
            :checked="prefs.appTheme === opt.value"
            @change="onThemeChange(opt.value)"
          />
          <span class="theme-copy">
            <span class="theme-label">{{ opt.label }}</span>
            <span class="theme-hint">{{ opt.hint }}</span>
          </span>
        </label>
      </div>
    </section>

    <section class="card" aria-labelledby="embolden-h">
      <h2 id="embolden-h">Text</h2>
      <label class="theme-option sheet-pref-toggle" :class="{ on: prefs.emboldenText }">
        <input
          type="checkbox"
          class="theme-radio"
          role="switch"
          :checked="prefs.emboldenText"
          :aria-checked="prefs.emboldenText"
          aria-labelledby="embolden-h"
          @change="prefs.setEmboldenText(!prefs.emboldenText)"
        />
        <span class="theme-copy">
          <span class="theme-label">Embolden text</span>
          <span class="theme-hint">
            Make app text slightly heavier for easier reading. Does not change sheet music ink
            (use Erode below for charts).
          </span>
        </span>
      </label>
    </section>

    <section class="card" aria-labelledby="sheet-music-h">
      <h2 id="sheet-music-h">Sheet music</h2>
      <p class="hint">
        Erode and invert are baked into the sheet image before it is drawn. Erode uses a
        dark-favoring high-contrast curve (preview below).
      </p>
      <div
        class="theme-list"
        role="radiogroup"
        aria-label="Sheet erode intensity"
      >
        <label
          v-for="opt in SHEET_ERODE_OPTIONS"
          :key="opt.value"
          class="theme-option sheet-pref-toggle"
          :class="{ on: prefs.sheetErode === opt.value }"
        >
          <input
            type="radio"
            name="sheet-erode"
            class="theme-radio"
            :value="opt.value"
            :checked="prefs.sheetErode === opt.value"
            @change="onSheetErodeChange(opt.value)"
          />
          <span class="theme-copy">
            <span class="theme-label">Erode: {{ opt.label }}</span>
            <span class="theme-hint">{{ opt.hint }}</span>
          </span>
        </label>
      </div>
      <label
        class="theme-option sheet-pref-toggle sheet-invert-row"
        :class="{ on: prefs.sheetInvert }"
      >
        <input
          type="checkbox"
          class="theme-radio"
          role="switch"
          :checked="prefs.sheetInvert"
          :aria-checked="prefs.sheetInvert"
          aria-label="Invert sheet music"
          @change="prefs.setSheetInvert(!prefs.sheetInvert)"
        />
        <span class="theme-copy">
          <span class="theme-label">Invert sheet music</span>
          <span class="theme-hint">
            Flip chart colors for low-light reading (black paper, light ink). Independent of app
            theme.
          </span>
        </span>
      </label>
      <SheetErodePreview :level="prefs.sheetErode" :invert="prefs.sheetInvert" />
    </section>
</template>

<style scoped>
.card {
  margin-bottom: 1.25rem;
  padding: 1rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
}
.card h2 {
  margin: 0 0 0.5rem;
  font-size: 1.1rem;
}
.hint {
  margin: 0 0 0.75rem;
  font-size: 0.9rem;
  color: var(--muted, #5a635f);
  line-height: 1.4;
}
.scale-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}
.scale-nudge {
  min-width: 2.5rem;
  font-size: 1.2rem;
  font-weight: 700;
}
.scale-pct {
  min-width: 3.25rem;
  text-align: center;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
}
.nav-order-list {
  list-style: none;
  margin: 0.65rem 0 0;
  padding: 0;
  display: grid;
  gap: 0.35rem;
}
.nav-order-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.35rem 0.45rem;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface);
  position: relative;
}
.nav-order-row.pinned {
  border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
  background: color-mix(in srgb, var(--accent) 6%, var(--surface));
}
.nav-order-row.prefers-more:not(.hidden) {
  border-style: dashed;
}
.nav-order-row.hidden {
  opacity: 0.72;
}
.nav-place-btn,
.nav-hide-btn {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  min-width: 4.5rem;
  padding: 0 0.45rem;
  margin: 0;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface);
  font: inherit;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  line-height: 1.1;
  color: var(--text);
  cursor: pointer;
}
.nav-place-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.nav-place-btn:not(.more) {
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
  border-color: var(--accent);
  color: var(--accent);
}
.nav-hide-btn.on {
  background: color-mix(in srgb, var(--danger, #b00020) 12%, var(--surface));
  border-color: color-mix(in srgb, var(--danger, #b00020) 45%, var(--border));
}
.nav-order-main {
  display: grid;
  gap: 0.05rem;
  min-width: 0;
  flex: 1;
}
.nav-order-title {
  font-weight: 650;
  font-size: 0.95rem;
}
.nav-order-desc {
  font-size: 0.78rem;
  color: var(--muted);
  line-height: 1.35;
}
.nav-order-slot {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
.sel-btn {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  width: 44px;
  padding: 0;
  margin: 0;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface);
  font: inherit;
  font-size: 1.15rem;
  font-weight: 700;
  line-height: 1;
  color: var(--accent);
  cursor: pointer;
}
.sel-btn.on {
  background: color-mix(in srgb, var(--accent) 18%, var(--surface));
  border-color: var(--accent);
}
.nav-override {
  margin-top: 0.75rem;
}
.nav-pin-count {
  margin-top: 0.55rem;
}
.nav-fit-note {
  font-size: 0.82rem;
  color: var(--muted);
  font-weight: 600;
}
.nav-order-actions {
  margin-top: 0.65rem;
}
.sortable-row.dragging {
  opacity: 0.72;
}
.sortable-row.dragging .drag-handle {
  color: var(--accent);
  cursor: grabbing;
}
.sortable-row.drop-before::before,
.sortable-row.drop-after::after {
  content: '';
  position: absolute;
  left: 0.45rem;
  right: 0.45rem;
  height: 2px;
  border-radius: 999px;
  background: var(--accent);
  pointer-events: none;
}
.sortable-row.drop-before::before {
  top: -2px;
}
.sortable-row.drop-after::after {
  bottom: -2px;
}
.drag-handle {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 36px;
  min-height: 36px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--muted);
  font-size: 1.1rem;
  line-height: 1;
  cursor: grab;
  touch-action: none;
}
.drag-handle:hover {
  color: var(--text);
  background: color-mix(in srgb, var(--text) 6%, transparent);
}
.drag-handle:active {
  cursor: grabbing;
}
.theme-list {
  display: grid;
  gap: 0.5rem;
}
.layout-choice-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.65rem;
  margin: 0.15rem 0 0.65rem;
}
.layout-choice {
  display: grid;
  gap: 0.55rem;
  margin: 0;
  padding: 0.7rem 0.75rem 0.8rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  cursor: pointer;
  min-width: 0;
}
.layout-choice.on {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
}
.layout-choice:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.layout-choice .theme-radio {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.layout-preview {
  display: block;
}
.layout-preview-frame {
  display: grid;
  gap: 0.28rem;
  height: 4.4rem;
  padding: 0.35rem;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--border) 80%, var(--text));
  background: color-mix(in srgb, var(--surface) 88%, var(--bg));
  box-sizing: border-box;
}
.layout-preview-top {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  height: 0.72rem;
  padding: 0 0.2rem;
  border-radius: 4px;
  background: color-mix(in srgb, var(--text) 8%, var(--surface));
}
.layout-preview-brand {
  width: 1.15rem;
  height: 0.32rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 70%, var(--text));
  flex: 0 0 auto;
}
.layout-preview-pins {
  display: flex;
  gap: 0.18rem;
  margin-left: auto;
}
.layout-preview-pins > span {
  width: 0.55rem;
  height: 0.28rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--text) 28%, transparent);
}
.layout-preview-body {
  display: block;
  min-height: 0;
  border-radius: 4px;
  background: color-mix(in srgb, var(--text) 5%, var(--bg));
}
.layout-preview-topbar {
  grid-template-rows: auto 1fr;
}
.layout-preview-sidebar {
  grid-template-rows: 1fr;
}
.layout-preview-row {
  display: grid;
  grid-template-columns: 0.9rem 1fr;
  gap: 0.28rem;
  min-height: 0;
}
.layout-preview-rail {
  display: grid;
  gap: 0.22rem;
  align-content: start;
  padding: 0.2rem 0.12rem;
  border-radius: 4px;
  background: color-mix(in srgb, var(--text) 8%, var(--surface));
}
.layout-preview-rail > span {
  display: block;
  height: 0.28rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--text) 28%, transparent);
}
.layout-preview-sidebar .layout-preview-body {
  min-height: 100%;
}
@media (max-width: 520px) {
  .layout-choice-grid {
    grid-template-columns: 1fr;
  }
}
.theme-option {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  margin: 0;
  padding: 0.7rem 0.75rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  cursor: pointer;
}
.theme-option.on {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
}
.theme-radio {
  margin-top: 0.2rem;
  accent-color: var(--accent);
}
.theme-copy {
  display: grid;
  gap: 0.15rem;
  min-width: 0;
}
.theme-label {
  font-weight: 700;
}
.theme-hint {
  font-size: 0.88rem;
  color: var(--muted);
  line-height: 1.35;
}
.sheet-pref-toggle {
  align-items: flex-start;
}
.sheet-pref-toggle .theme-radio {
  width: 1.1rem;
  height: 1.1rem;
}
.sheet-invert-row {
  margin-top: 0.5rem;
}
</style>
