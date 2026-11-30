/**
 * Phrase-graph path helpers — temporal EMA on cents + midpoint quadratic curves.
 */

export type PhrasePathPoint = { x: number; y: number; zone: 'in' | 'near' | 'far' }

/**
 * Blend a new cents sample toward the previous one using pitchSmoothMs.
 * Longer windows crawl more (pitch-center bias); 0 ≈ raw.
 */
export function smoothPhraseCents(
  prevCents: number | null,
  nextCents: number,
  dtMs: number,
  smoothMs: number,
): number {
  if (prevCents == null || !Number.isFinite(prevCents) || !(smoothMs > 0)) return nextCents
  const dt = Math.max(0, dtMs)
  // Time-constant ≈ half the UI smooth window so the ribbon tracks the meter.
  const tau = Math.max(1, smoothMs * 0.5)
  const alpha = 1 - Math.exp(-dt / tau)
  // Leap on huge note changes so phrase resets don't smear across octaves.
  if (Math.abs(nextCents - prevCents) > 80) return nextCents
  return prevCents + alpha * (nextCents - prevCents)
}

/**
 * Build a continuous midpoint-quadratic path, split into same-zone runs so
 * joints stay smooth while stroke color can change.
 */
export function phrasePathRuns(
  pts: readonly PhrasePathPoint[],
): Array<{ zone: PhrasePathPoint['zone']; points: Array<{ x: number; y: number }> }> {
  if (!pts.length) return []
  const runs: Array<{ zone: PhrasePathPoint['zone']; points: Array<{ x: number; y: number }> }> = []
  let zone = pts[0]!.zone
  let buf: Array<{ x: number; y: number }> = [{ x: pts[0]!.x, y: pts[0]!.y }]
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]!
    if (p.zone !== zone) {
      // Share the boundary point with the next run for continuous joins.
      buf.push({ x: p.x, y: p.y })
      runs.push({ zone, points: buf })
      zone = p.zone
      buf = [{ x: p.x, y: p.y }]
    } else {
      buf.push({ x: p.x, y: p.y })
    }
  }
  if (buf.length) runs.push({ zone, points: buf })
  return runs
}

/** Stroke one run with midpoint quadratic curves (smooth, no stair-steps). */
export function strokeSmoothRun(
  ctx: CanvasRenderingContext2D,
  points: ReadonlyArray<{ x: number; y: number }>,
): void {
  if (points.length < 2) return
  ctx.beginPath()
  ctx.moveTo(points[0]!.x, points[0]!.y)
  if (points.length === 2) {
    ctx.lineTo(points[1]!.x, points[1]!.y)
    ctx.stroke()
    return
  }
  // Midpoint chain — classic smooth polyline without overshoot.
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!
    const n = points[i + 1]!
    const mx = (p.x + n.x) / 2
    const my = (p.y + n.y) / 2
    ctx.quadraticCurveTo(p.x, p.y, mx, my)
  }
  const last = points[points.length - 1]!
  const prev = points[points.length - 2]!
  ctx.quadraticCurveTo(prev.x, prev.y, last.x, last.y)
  ctx.stroke()
}
