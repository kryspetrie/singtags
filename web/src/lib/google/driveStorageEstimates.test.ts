import { describe, expect, it } from 'vitest'
import {
  DRIVE_CACHE_MIRROR_WARN_BYTES,
  driveCacheMirrorNeedsConfirm,
} from './driveStorageEstimates'

describe('driveStorageEstimates', () => {
  it('warns only for large cache mirrors', () => {
    expect(driveCacheMirrorNeedsConfirm(0)).toBe(false)
    expect(driveCacheMirrorNeedsConfirm(DRIVE_CACHE_MIRROR_WARN_BYTES - 1)).toBe(false)
    expect(driveCacheMirrorNeedsConfirm(DRIVE_CACHE_MIRROR_WARN_BYTES)).toBe(true)
    expect(driveCacheMirrorNeedsConfirm(Number.NaN)).toBe(false)
  })
})
