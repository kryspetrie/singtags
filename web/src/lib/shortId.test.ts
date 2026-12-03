import { describe, expect, it } from 'vitest'
import {
  isLegacyUuidLocalId,
  newPrefixedShortId,
  newShortId,
  SHORT_ID_LENGTH,
} from './shortId'

describe('shortId', () => {
  it('generates bare alphanumeric nanoid slugs', () => {
    const id = newShortId()
    expect(id).toHaveLength(SHORT_ID_LENGTH)
    expect(id).toMatch(/^[0-9A-Za-z]+$/)
  })

  it('generates prefixed short ids', () => {
    const id = newPrefixedShortId('rt')
    expect(id.startsWith('rt_')).toBe(true)
    expect(id.slice(3)).toHaveLength(SHORT_ID_LENGTH)
    expect(id.slice(3)).toMatch(/^[0-9A-Za-z]+$/)
  })

  it('detects legacy UUID-based keys', () => {
    expect(isLegacyUuidLocalId('550e8400-e29b-41d4-a716-446655440000')).toBe(true)
    expect(isLegacyUuidLocalId('rs_550e8400-e29b-41d4-a716-446655440000')).toBe(true)
    expect(isLegacyUuidLocalId('rs_550e8400-e29b-41d4-a716-446655440000', 'rs')).toBe(true)
    expect(isLegacyUuidLocalId('rs_550e8400-e29b-41d4-a716-446655440000', 'rt')).toBe(false)
    expect(isLegacyUuidLocalId('V1StGXR8Za')).toBe(false)
    expect(isLegacyUuidLocalId('rt_AbCdEfGhIj')).toBe(false)
  })
})
