import { describe, expect, it } from 'vitest'
import { phrasePathRuns, smoothPhraseCents } from './smoothPhrasePath'

describe('smoothPhraseCents', () => {
  it('returns raw when smoothMs is 0', () => {
    expect(smoothPhraseCents(0, 20, 50, 0)).toBe(20)
  })

  it('crawls toward the new sample', () => {
    const out = smoothPhraseCents(0, 20, 100, 1000)
    expect(out).toBeGreaterThan(0)
    expect(out).toBeLessThan(20)
  })

  it('leaps on huge note jumps', () => {
    expect(smoothPhraseCents(0, 100, 50, 1000)).toBe(100)
  })
})

describe('phrasePathRuns', () => {
  it('splits on zone changes and shares the boundary point', () => {
    const runs = phrasePathRuns([
      { x: 0, y: 0, zone: 'in' },
      { x: 1, y: 1, zone: 'in' },
      { x: 2, y: 2, zone: 'far' },
      { x: 3, y: 3, zone: 'far' },
    ])
    expect(runs).toHaveLength(2)
    expect(runs[0]!.zone).toBe('in')
    expect(runs[0]!.points).toHaveLength(3) // includes boundary
    expect(runs[1]!.points[0]).toEqual({ x: 2, y: 2 })
  })
})
