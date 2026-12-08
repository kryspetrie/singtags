/**
 * Shared clipboard for measure-layout section copy/cut/paste
 * (Format dock + bottom Layout lane hotkeys).
 */
import {
  captureSheetMeasureLayoutBlock,
  cloneSheetMeasureLayoutPatch,
  pasteSheetMeasureLayoutBlock,
  type SheetMeasureLayoutClipboardEntry,
  type SheetMeasureLayoutPatch,
} from './sheetMarkLayout'

export type SheetMeasureLayoutClipboard = {
  mode: 'copy' | 'cut'
  entries: SheetMeasureLayoutClipboardEntry[]
}

let clip: SheetMeasureLayoutClipboard | null = null

export function getSheetMeasureLayoutClipboard(): SheetMeasureLayoutClipboard | null {
  return clip
}

export function copySheetMeasureLayoutClipboard(
  map: Readonly<Record<number, SheetMeasureLayoutPatch>> | undefined,
  indices: readonly number[],
  fallbackPatch?: SheetMeasureLayoutPatch | null,
): boolean {
  const entries = captureSheetMeasureLayoutBlock(map, indices)
  if (entries.length) {
    clip = { mode: 'copy', entries }
    return true
  }
  const patch = cloneSheetMeasureLayoutPatch(fallbackPatch ?? null)
  if (!patch) {
    clip = null
    return false
  }
  clip = { mode: 'copy', entries: [{ offset: 0, patch }] }
  return true
}

export function markSheetMeasureLayoutClipboardCut(): void {
  if (!clip?.entries.length) return
  clip = { ...clip, mode: 'cut' }
}

export function pasteSheetMeasureLayoutClipboard(
  map: Readonly<Record<number, SheetMeasureLayoutPatch>> | undefined,
  destStart: number,
  measureCount: number,
): {
  map: Record<number, SheetMeasureLayoutPatch>
  destIndices: number[]
} | null {
  if (!clip?.entries.length) return null
  const result = pasteSheetMeasureLayoutBlock(map, clip.entries, destStart, measureCount)
  if (clip.mode === 'cut') clip = { ...clip, mode: 'copy' }
  return result
}

export function sheetMeasureLayoutClipboardHasEntries(): boolean {
  return !!clip?.entries.length
}
