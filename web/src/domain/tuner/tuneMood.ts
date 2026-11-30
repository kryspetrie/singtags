/**
 * Smile / meh / frown rating from live cents vs selectable ¢ thresholds.
 * Smile uses the in-tune (green) window; meh is the yellow band; beyond = frown.
 */

export type TuneMood = 'wait' | 'smile' | 'meh' | 'frown'

/** Rate intonation for the Tune mood face. */
export function tuneMoodFromCents(
  cents: number | null,
  goodCents: number,
  mehCents: number,
): TuneMood {
  if (cents == null || !Number.isFinite(cents)) return 'wait'
  const abs = Math.abs(cents)
  const good = Math.max(0, goodCents)
  const meh = Math.max(good, mehCents)
  if (abs <= good) return 'smile'
  if (abs <= meh) return 'meh'
  return 'frown'
}

/**
 * Clamp meh ceiling so it stays ≥ the smile/in-tune window and within 1…50¢.
 * Default fallback is 2× the good window (same yellow band as the needle).
 */
export function normalizeMoodMehCents(
  raw: unknown,
  goodCents: number,
  fallback?: number,
): number {
  const good = Math.max(1, Math.min(50, Math.round(Number.isFinite(goodCents) ? goodCents : 15)))
  const fb =
    fallback != null && Number.isFinite(fallback)
      ? fallback
      : Math.min(50, Math.max(good, good * 2))
  const v = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(v)) return Math.max(good, Math.min(50, Math.round(fb)))
  return Math.max(good, Math.min(50, Math.round(v)))
}
