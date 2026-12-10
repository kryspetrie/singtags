/**
 * Per-rest vertical layout overrides (staff degree) + Edit-layout hit boxes.
 *
 * Rests are gap-fillers without stable note ids — keys are
 * `rest:${partId}:${startTick}:${durationTicks}`.
 */
import { clampSheetFormat } from './sheetFormat'

/** Absolute diatonic staff degree (same space as restPlacement). */
export type SheetRestLayout = {
  degree: number
}

export const SHEET_REST_DEGREE_MIN = -8
export const SHEET_REST_DEGREE_MAX = 72

/** Unit-space half staff-space (linePx 10 → one degree = 5). */
export const SHEET_REST_DEGREE_UNIT_PX = 5

export function clampSheetRestDegree(n: unknown, fallback = 0): number {
  return Math.round(
    clampSheetFormat(n, SHEET_REST_DEGREE_MIN, SHEET_REST_DEGREE_MAX, fallback),
  )
}

export function restMarkKey(
  partId: string,
  startTick: number,
  durationTicks: number,
): string {
  return `rest:${partId}:${Math.round(startTick)}:${Math.round(durationTicks)}`
}

export function normalizeSheetRestLayout(
  raw: unknown,
): Record<string, SheetRestLayout> {
  if (!raw || typeof raw !== 'object') return {}
  const out: Record<string, SheetRestLayout> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!k) continue
    if (!v || typeof v !== 'object') continue
    const o = v as Record<string, unknown>
    if (o.degree === undefined) continue
    out[k] = { degree: clampSheetRestDegree(o.degree) }
  }
  return out
}

export function resolveRestLayoutDegree(
  map: Readonly<Record<string, SheetRestLayout>> | undefined,
  key: string,
): number | undefined {
  if (!map) return undefined
  const hit = map[key]
  return hit ? clampSheetRestDegree(hit.degree) : undefined
}

/** Set absolute degree (or delete when cleared). */
export function patchRestLayoutDegree(
  prev: Readonly<Record<string, SheetRestLayout>> | undefined,
  key: string,
  degree: number | null,
): Record<string, SheetRestLayout> {
  const next = { ...(prev ?? {}) }
  if (degree == null || !Number.isFinite(degree)) {
    delete next[key]
    return next
  }
  next[key] = { degree: clampSheetRestDegree(degree) }
  return next
}

/** Nudge absolute degree by delta steps (creates entry from baseDegree if missing). */
export function nudgeRestLayoutDegree(
  prev: Readonly<Record<string, SheetRestLayout>> | undefined,
  key: string,
  baseDegree: number,
  degreeDelta: number,
): Record<string, SheetRestLayout> {
  const cur = prev?.[key]?.degree
  const from = cur !== undefined ? cur : baseDegree
  return patchRestLayoutDegree(prev, key, from + degreeDelta)
}

export type SheetRestMarkBox = {
  id: string
  restKey: string
  partId: string
  startTick: number
  durationTicks: number
  degree: number
  left: number
  top: number
  width: number
  height: number
}

export type RestLaidOut = {
  restKey: string
  partId: string
  startTick: number
  durationTicks: number
  degree: number
  /** Unit-space center X (pre–SVG size scale). */
  x: number
  /** Unit-space glyph center Y. */
  y: number
  /** Unit-space rough half-width. */
  halfW: number
  /** Unit-space rough half-height. */
  halfH: number
}

/** Paint-space hit boxes from unit-space laid-out rests. */
export function buildSheetRestMarkBoxes(
  laidOut: readonly RestLaidOut[],
  opts: { sizeScale: number },
): SheetRestMarkBox[] {
  const s = Math.max(1e-6, opts.sizeScale)
  const out: SheetRestMarkBox[] = []
  for (const hit of laidOut) {
    const cx = hit.x * s
    const cy = hit.y * s
    const hw = Math.max(6, hit.halfW * s)
    const hh = Math.max(8, hit.halfH * s)
    out.push({
      id: hit.restKey,
      restKey: hit.restKey,
      partId: hit.partId,
      startTick: hit.startTick,
      durationTicks: hit.durationTicks,
      degree: hit.degree,
      left: cx - hw,
      top: cy - hh,
      width: hw * 2,
      height: hh * 2,
    })
  }
  return out
}

/**
 * Convert paint-space vertical delta into whole staff-degree steps.
 * Screen Y down → lower pitch → lower degree.
 */
export function paintDyToRestDegreeDelta(
  paintDy: number,
  sizeScale: number,
  acc: { rem: number },
): number {
  const step = Math.max(1e-6, SHEET_REST_DEGREE_UNIT_PX * Math.max(1e-6, sizeScale))
  acc.rem += paintDy
  const steps = Math.trunc(acc.rem / step)
  if (!steps) return 0
  acc.rem -= steps * step
  // dy positive (down) → decrease degree
  return -steps
}

type RestGeomNote = {
  getYs?: () => number[]
  getAbsoluteX?: () => number
  /** Optional; VexFlow rest bboxes are often measure-/system-wide — do not trust blindly. */
  getBoundingBox?: () => {
    getX: () => number
    getY: () => number
    getW: () => number
    getH: () => number
  } | null
  isRest?: () => boolean
}

/** Fixed unit-space hit padding around a rest glyph (not VexFlow’s loose bbox). */
export const REST_HIT_HALF_W = 7
export const REST_HIT_HALF_H = 10
/** Reject / ignore VexFlow bboxes wider than this (unit px). */
export const REST_BBOX_MAX_W = 36
export const REST_BBOX_MAX_H = 40

/**
 * Collect unit-space rest glyphs after VexFlow draw (pre–SVG size scale).
 * Hit size is glyph-sized — VexFlow `getBoundingBox()` for rests often spans
 * the whole measure (or score), which painted huge Edit-layout outlines.
 */
export function collectRestLaidOut(
  placed: readonly {
    tick: number
    note: RestGeomNote
    partId?: string
    restKey?: string
    durationTicks?: number
    restDegree?: number
  }[],
): RestLaidOut[] {
  const out: RestLaidOut[] = []
  for (const p of placed) {
    if (!p.restKey || !p.partId) continue
    const degree = p.restDegree
    if (degree == null || !Number.isFinite(degree)) continue
    if (p.note.isRest && !p.note.isRest()) continue
    let x: number | null = null
    let y: number | null = null
    try {
      const absX = p.note.getAbsoluteX?.()
      const ys = p.note.getYs?.().filter((n) => Number.isFinite(n)) ?? []
      if (typeof absX === 'number' && Number.isFinite(absX) && ys.length) {
        x = absX
        y = ys.reduce((a, b) => a + b, 0) / ys.length
      } else {
        // Fallback: only accept a tight bbox (never measure-wide ghosts).
        const bb = p.note.getBoundingBox?.()
        if (bb) {
          const w = bb.getW()
          const h = bb.getH()
          if (
            Number.isFinite(w) &&
            Number.isFinite(h) &&
            w > 0 &&
            h > 0 &&
            w <= REST_BBOX_MAX_W &&
            h <= REST_BBOX_MAX_H
          ) {
            x = bb.getX() + w / 2
            y = bb.getY() + h / 2
          }
        }
      }
    } catch {
      continue
    }
    if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) {
      continue
    }
    out.push({
      restKey: p.restKey,
      partId: p.partId,
      startTick: p.tick,
      durationTicks: Math.max(1, p.durationTicks ?? 1),
      degree,
      x,
      y,
      halfW: REST_HIT_HALF_W,
      halfH: REST_HIT_HALF_H,
    })
  }
  return out
}
