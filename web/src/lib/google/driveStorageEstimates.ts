/**
 * User-facing Drive storage ballparks for the Connect Google modal.
 * App-state / Tag Studio / My Library sync to Drive appData; catalog cache mirror is opt-in.
 */

/** Prefs, favorites metadata, recents, Labs flags — tiny JSON. */
export const DRIVE_APP_STATE_BALLPARK = 'usually under 1 MB'

/** Tag Studio project documents — text/JSON, not media. */
export const DRIVE_TAG_STUDIO_BALLPARK = 'typically a few MB'

/** My Library user uploads — grows with what you import. */
export const DRIVE_MY_LIBRARY_BALLPARK = 'as large as your uploads'

/**
 * Soft cap copy for optional catalog cache mirror (Feature B).
 * Sheets + lo-fi audio packs already used on-device; mirroring reuses those sizes.
 */
export const DRIVE_CACHE_MIRROR_SOFT_CAP = 'up to ~700 MB if you mirror full packs'

/** Warn + confirm before enabling a large song-cache mirror (F3 Q2). */
export const DRIVE_CACHE_MIRROR_WARN_BYTES = 400 * 1024 * 1024

export function driveCacheMirrorNeedsConfirm(estimatedBytes: number): boolean {
  return Number.isFinite(estimatedBytes) && estimatedBytes >= DRIVE_CACHE_MIRROR_WARN_BYTES
}

export const DRIVE_CACHE_MIRROR_WARN_MESSAGE =
  'Mirroring this song cache to Google Drive can use several hundred MB of your Drive quota. Continue?'
