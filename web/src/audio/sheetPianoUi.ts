/** Sheet piano dock scale and height helpers (Pitch Pipe + fullscreen sheet). */

/** Fullscreen sheet piano dock: white-key width percent (higher = fewer keys visible). */
export const SHEET_PIANO_SCALE_MIN = 50
export const SHEET_PIANO_SCALE_MAX = 300
export const SHEET_PIANO_SCALE_STEP = 25
export const SHEET_PIANO_SCALE_DEFAULT = 100

/**
 * White-key width in CSS px at 100% scale. Constant across viewports so wider
 * screens (and landscape) simply show more keys at the same finger-friendly size.
 */
export const SHEET_PIANO_WHITE_KEY_PX_AT_100 = 51

/** Effective white-key width for a scale percent. */
export function sheetPianoWhiteKeyPx(scalePercent: number): number {
  const scale = normalizeSheetPianoKeyScale(scalePercent) / 100
  return Math.round(SHEET_PIANO_WHITE_KEY_PX_AT_100 * scale * 10) / 10
}

/**
 * Lowest scale (%) where `whiteKeyCount` keys still span at least `viewportWidthPx`.
 * Snapped up to {@link SHEET_PIANO_SCALE_STEP} so zoom-out never leaves empty side gutters.
 */
export function minSheetPianoKeyScaleForViewport(
  viewportWidthPx: number,
  whiteKeyCount: number,
): number {
  if (!(viewportWidthPx > 0) || !(whiteKeyCount > 0)) return SHEET_PIANO_SCALE_MIN
  const exact =
    (viewportWidthPx / whiteKeyCount / SHEET_PIANO_WHITE_KEY_PX_AT_100) * 100
  const stepped = Math.ceil(exact / SHEET_PIANO_SCALE_STEP) * SHEET_PIANO_SCALE_STEP
  return Math.min(
    SHEET_PIANO_SCALE_MAX,
    Math.max(SHEET_PIANO_SCALE_MIN, stepped),
  )
}

export function normalizeSheetPianoKeyScale(
  raw: unknown,
  minScale = SHEET_PIANO_SCALE_MIN,
): number {
  // localStorage miss → null; Number(null) === 0, which must not become MIN.
  if (raw == null || raw === '') return SHEET_PIANO_SCALE_DEFAULT
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(n) || n === 0) return SHEET_PIANO_SCALE_DEFAULT
  const stepped = Math.round(n / SHEET_PIANO_SCALE_STEP) * SHEET_PIANO_SCALE_STEP
  const floor = Math.min(
    SHEET_PIANO_SCALE_MAX,
    Math.max(SHEET_PIANO_SCALE_MIN, minScale),
  )
  return Math.min(SHEET_PIANO_SCALE_MAX, Math.max(floor, stepped))
}

/**
 * Sheet / Pitch Pipe piano key-strip height (px).
 * Named presets are the primary UX; drag still allows in-between values then snaps.
 */
export const SHEET_PIANO_HEIGHT_MIN_PX = 280
/** Smallest preset — former “Tall” size; default for Pitch Pipe / sheet dock. */
export const SHEET_PIANO_HEIGHT_DEFAULT_PX = 280
/** @deprecated Prefer {@link SHEET_PIANO_HEIGHT_PRESETS}. */
export const SHEET_PIANO_HEIGHT_TALL_PX = 400
export const SHEET_PIANO_HEIGHT_MAX_PX = 560

export type SheetPianoHeightPresetId = 'compact' | 'medium' | 'tall' | 'xl'

export type SheetPianoHeightPreset = {
  id: SheetPianoHeightPresetId
  label: string
  px: number
}

/** Selectable heights for Pitch Pipe + dock expand cycling (smallest = former Tall). */
export const SHEET_PIANO_HEIGHT_PRESETS: readonly SheetPianoHeightPreset[] = [
  { id: 'compact', label: 'Compact', px: 280 },
  { id: 'medium', label: 'Medium', px: 340 },
  { id: 'tall', label: 'Tall', px: 400 },
  { id: 'xl', label: 'Extra tall', px: 480 },
] as const

/** Clamp piano dock height; `0` / missing → default (same poison guard as key scale). */
export function normalizeSheetPianoHeightPx(raw: unknown): number {
  if (raw == null || raw === '') return SHEET_PIANO_HEIGHT_DEFAULT_PX
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(n) || n === 0) return SHEET_PIANO_HEIGHT_DEFAULT_PX
  return Math.min(
    SHEET_PIANO_HEIGHT_MAX_PX,
    Math.max(SHEET_PIANO_HEIGHT_MIN_PX, Math.round(n)),
  )
}

/** Runtime max: never cover more than ~70% of the viewport. */
export function sheetPianoHeightMaxPx(viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800): number {
  const vhCap = Math.round(Math.max(viewportHeight, 320) * 0.7)
  return Math.min(SHEET_PIANO_HEIGHT_MAX_PX, Math.max(SHEET_PIANO_HEIGHT_MIN_PX, vhCap))
}

/** Clamp with the current viewport’s soft max. */
export function clampSheetPianoHeightPx(
  px: number,
  viewportHeight?: number,
): number {
  const max = sheetPianoHeightMaxPx(viewportHeight)
  const n = normalizeSheetPianoHeightPx(px)
  return Math.min(max, Math.max(SHEET_PIANO_HEIGHT_MIN_PX, n))
}

/** Nearest named preset for a raw height. */
export function nearestSheetPianoHeightPreset(px: number): SheetPianoHeightPreset {
  const clamped = normalizeSheetPianoHeightPx(px)
  let best = SHEET_PIANO_HEIGHT_PRESETS[0]!
  let bestDist = Math.abs(best.px - clamped)
  for (const p of SHEET_PIANO_HEIGHT_PRESETS) {
    const d = Math.abs(p.px - clamped)
    if (d < bestDist) {
      best = p
      bestDist = d
    }
  }
  return best
}

export function sheetPianoHeightPresetId(px: number): SheetPianoHeightPresetId {
  return nearestSheetPianoHeightPreset(px).id
}

/** Cycle Compact → Medium → Tall → XL (wrap). */
export function cycleSheetPianoHeightPx(currentPx: number, dir: 1 | -1 = 1): number {
  const presets = SHEET_PIANO_HEIGHT_PRESETS
  const cur = nearestSheetPianoHeightPreset(currentPx)
  const idx = presets.findIndex((p) => p.id === cur.id)
  const next = (idx + dir + presets.length) % presets.length
  return presets[next]!.px
}

export function sheetPianoHeightPxForPreset(id: SheetPianoHeightPresetId): number {
  return SHEET_PIANO_HEIGHT_PRESETS.find((p) => p.id === id)?.px ?? SHEET_PIANO_HEIGHT_DEFAULT_PX
}

