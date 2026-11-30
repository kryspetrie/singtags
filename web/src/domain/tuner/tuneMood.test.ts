import { describe, expect, it } from 'vitest'
import { normalizeMoodMehCents, tuneMoodFromCents } from './tuneMood'

describe('tuneMoodFromCents', () => {
  it('waits without a reading', () => {
    expect(tuneMoodFromCents(null, 15, 30)).toBe('wait')
  })

  it('smiles inside the good window', () => {
    expect(tuneMoodFromCents(0, 15, 30)).toBe('smile')
    expect(tuneMoodFromCents(-15, 15, 30)).toBe('smile')
  })

  it('is meh between good and meh ceilings', () => {
    expect(tuneMoodFromCents(16, 15, 30)).toBe('meh')
    expect(tuneMoodFromCents(-30, 15, 30)).toBe('meh')
  })

  it('frowns beyond the meh ceiling', () => {
    expect(tuneMoodFromCents(31, 15, 30)).toBe('frown')
    expect(tuneMoodFromCents(-40, 15, 30)).toBe('frown')
  })
})

describe('normalizeMoodMehCents', () => {
  it('defaults to 2× the good window', () => {
    expect(normalizeMoodMehCents(undefined, 15)).toBe(30)
  })

  it('never drops below the good window', () => {
    expect(normalizeMoodMehCents(5, 15)).toBe(15)
  })

  it('clamps to 50¢', () => {
    expect(normalizeMoodMehCents(99, 15)).toBe(50)
  })
})
