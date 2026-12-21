/** Optical transfer, recorder, share, and sheet preference refs. */

import { ref } from 'vue'

import { resolveInitialSheetErodeLevel, type SheetErodeLevel } from '../../lib/sheetErode'
import {
  DEFAULT_RECORDER_CAPTURE,
  DEFAULT_QUICK_RECORD,
  normalizeRecorderCapture,
  normalizeQuickRecordPrefs,
} from '../../types/recorder'
import {
  DEFAULT_OPTICAL_FRAME_BYTES,
  DEFAULT_OPTICAL_GRID_CODES,
  DEFAULT_OPTICAL_TX_FPS,
  normalizeOpticalDisplayScale,
  normalizeOpticalFrameBytes,
  normalizeOpticalGridCodes,
  normalizeOpticalTxFps,
} from '../../lib/decimen/sendSettings'
import {
  DEFAULT_OPTICAL_TRANSFER_PRESET,
  normalizeOpticalTransferPreset,
  type OpticalTransferPreset,
} from '../../lib/decimen/opticalTransferPresets'
import {
  DEFAULT_PDF_RASTER_CACHE_MAX_MB,
  normalizePdfRasterCacheMaxMb,
  PDF_RASTER_CACHE_MAX_MB_KEY,
} from '../../offline/pdfRasterCache'
import {
  OPTICAL_AUTO_DENSITY_KEY,
  OPTICAL_CAMERA_DEVICE_KEY,
  OPTICAL_DISPLAY_SCALE_KEY,
  OPTICAL_FRAME_BYTES_KEY,
  OPTICAL_GRID_CODES_KEY,
  OPTICAL_PRESET_KEY,
  OPTICAL_TX_FPS_KEY,
  QUICK_RECORD_KEY,
  RECORDER_CAPTURE_KEY,
  SHARE_BARBERSHOP_TAGS_KEY,
  SHARE_FULLSCREEN_KEY,
  SHEET_INVERT_KEY,
  type SheetFsPageMode,
  loadBool,
  loadNumber,
  loadSheetFsPageMode,
  loadSheetPianoHeightPx,
  loadSheetPianoKeyScale,
  loadString,
} from './storage'

export function createOpticalRecorderState() {
  /**
   * When true, Copy/Share tag links include `?fullscreen` so recipients open the sheet fullscreen.
   */
  const shareFullscreen = ref(loadBool(SHARE_FULLSCREEN_KEY, false))
  /**
   * When true, Copy/Share/QR use the barbershoptags.com tag page instead of this app.
   */
  const shareBarbershopTags = ref(loadBool(SHARE_BARBERSHOP_TAGS_KEY, false))
  /**
   * Fullscreen multi-page navigation: discrete one-page pager vs continuous vertical scroll.
   * Sticky across Local Library / tag sheet opens.
   */
  const sheetFsPageMode = ref<SheetFsPageMode>(loadSheetFsPageMode())
  /** Fullscreen sheet piano: key width percent (more/fewer keys visible). */
  const sheetPianoKeyScale = ref(loadSheetPianoKeyScale())
  const sheetPianoHeightPx = ref(loadSheetPianoHeightPx())
  /** When true, invert sheet page colors for night reading. */
  const sheetInvert = ref(loadBool(SHEET_INVERT_KEY, false))
  /** Sheet erode intensity (off / light / medium / strong). */
  const sheetErode = ref<SheetErodeLevel>(resolveInitialSheetErodeLevel())
  /** Last-used MediaRecorder capture settings for Labs Audio Recorder. */
  const recorderCapturePrefs = ref(
    (() => {
      try {
        const raw = localStorage.getItem(RECORDER_CAPTURE_KEY)
        if (!raw) return DEFAULT_RECORDER_CAPTURE
        return normalizeRecorderCapture(JSON.parse(raw))
      } catch {
        return DEFAULT_RECORDER_CAPTURE
      }
    })(),
  )
  /** Quick Record auto-labels / notes (capture format lives in recorderCapturePrefs). */
  const quickRecordPrefs = ref(
    (() => {
      try {
        const raw = localStorage.getItem(QUICK_RECORD_KEY)
        if (!raw) return DEFAULT_QUICK_RECORD
        return normalizeQuickRecordPrefs(JSON.parse(raw))
      } catch {
        return DEFAULT_QUICK_RECORD
      }
    })(),
  )
  /** Payload bytes per animated QR frame for optical transfer. */
  const opticalTransferFrameBytes = ref(
    normalizeOpticalFrameBytes(loadNumber(OPTICAL_FRAME_BYTES_KEY, DEFAULT_OPTICAL_FRAME_BYTES)),
  )
  /** When true, pick lowest density/FPS/grid that still aims for the preset airtime. */
  const opticalTransferAutoDensity = ref(loadBool(OPTICAL_AUTO_DENSITY_KEY, true))
  /** Experimental multi-stream grid code count (1, 2, 4, 6, 9). */
  const opticalTransferGridCodes = ref(
    normalizeOpticalGridCodes(loadNumber(OPTICAL_GRID_CODES_KEY, DEFAULT_OPTICAL_GRID_CODES)),
  )
  /** Animated frames per second while sending an optical transfer. */
  const opticalTransferTxFps = ref(
    normalizeOpticalTxFps(loadNumber(OPTICAL_TX_FPS_KEY, DEFAULT_OPTICAL_TX_FPS)),
  )
  /** Stage fill factor for fullscreen optical QR (1 = max stage, 0.4 = smallest). */
  const opticalTransferDisplayScale = ref(
    normalizeOpticalDisplayScale(loadNumber(OPTICAL_DISPLAY_SCALE_KEY, 1)),
  )
  /** Auto / Ultra / Reliable / Balanced / Fast / Fastest — user-facing send tuning. */
  const opticalTransferPreset = ref<OpticalTransferPreset>(
    normalizeOpticalTransferPreset(loadString(OPTICAL_PRESET_KEY, DEFAULT_OPTICAL_TRANSFER_PRESET)),
  )
  /** Preferred MediaDeviceInfo.deviceId for optical receive camera (empty = default). */
  const opticalTransferCameraDeviceId = ref(loadString(OPTICAL_CAMERA_DEVICE_KEY, ''))
  /**
   * Max durable PDF→WebP raster cache size (MB). FIFO eviction by insert time.
   * 0 disables IndexedDB writes (session memory may still help briefly).
   */
  const pdfRasterCacheMaxMb = ref(
    normalizePdfRasterCacheMaxMb(
      loadNumber(PDF_RASTER_CACHE_MAX_MB_KEY, DEFAULT_PDF_RASTER_CACHE_MAX_MB),
    ),
  )

  return {
    shareFullscreen,
    shareBarbershopTags,
    sheetFsPageMode,
    sheetPianoKeyScale,
    sheetPianoHeightPx,
    sheetInvert,
    sheetErode,
    recorderCapturePrefs,
    quickRecordPrefs,
    opticalTransferFrameBytes,
    opticalTransferAutoDensity,
    opticalTransferGridCodes,
    opticalTransferTxFps,
    opticalTransferDisplayScale,
    opticalTransferPreset,
    opticalTransferCameraDeviceId,
    pdfRasterCacheMaxMb,
  }
}
