/**
 * Keep primary chord stacks non-overlapping in time so TBB projection
 * does not paint stacked notes on the same part.
 */
import type { ChordStack } from './types'

/**
 * Clip each primary (non-embellishment) stack so it ends at or before the next
 * primary onset. Embellishment layers are left untouched and re-appended.
 */
export function clipOverlappingPrimaryStackDurations(
  stacks: readonly ChordStack[],
): ChordStack[] {
  const primary = stacks
    .filter((s) => s.layer !== 'embellishment')
    .sort((a, b) => a.startTick - b.startTick || a.id.localeCompare(b.id))
  const embellishments = stacks.filter((s) => s.layer === 'embellishment')
  const clipped: ChordStack[] = []
  for (let i = 0; i < primary.length; i++) {
    const s = primary[i]!
    const next = primary[i + 1]
    const maxEnd = next != null ? next.startTick : s.startTick + Math.max(1, s.durationTicks)
    const durationTicks = Math.max(1, Math.min(Math.max(1, s.durationTicks), maxEnd - s.startTick))
    clipped.push(durationTicks === s.durationTicks ? s : { ...s, durationTicks })
  }
  return [...clipped, ...embellishments].sort(
    (a, b) => a.startTick - b.startTick || a.id.localeCompare(b.id),
  )
}
