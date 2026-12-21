/** Shared helpers for Sheet Format panel feature children. */

import { defaultSheetFormat } from '../../lib/tagRoll/sheetFormat'
import type { TagRollSheetMusicFont, TagRollSheetTextFont } from '../../lib/tagRoll/types'

export type SheetFormatNumField = keyof ReturnType<typeof defaultSheetFormat>

export type SheetFormatNumStore = {
  setSheetMeasureScale: (v: number) => void
  setSheetNoteSpacing: (v: number) => void
  setSheetStaveGapFine: (v: number) => void
  setSheetSystemGap: (v: number) => void
  setSheetTopMargin: (v: number) => void
  setSheetBottomMargin: (v: number) => void
  setSheetLyricSize: (v: number) => void
  setSheetMinBarWidth: (v: number) => void
  setSheetClefGutter: (v: number) => void
  setSheetStaffLineWeight: (v: number) => void
  setSheetStemLength: (v: number) => void
  setSheetPartNameSize: (v: number) => void
  setSheetPartNameGap: (v: number) => void
  setSheetPartNameOffsetY: (v: number) => void
  setSheetPartNameGutter: (v: number) => void
  setSheetPageWidthIn: (v: number) => void
  setSheetPageHeightIn: (v: number) => void
  setSheetPageNumberSize: (v: number) => void
  setSheetScoreScale: (v: number) => void
  setSheetChordGap: (v: number) => void
  setSheetChordOffsetY: (v: number) => void
  setSheetExprOffsetY: (v: number) => void
  setSheetRampBandScale: (v: number) => void
  setSheetMusicFont: (v: TagRollSheetMusicFont) => void
  setSheetTextFont: (v: TagRollSheetTextFont) => void
  setSheetStaveGap: (v: 'tight' | 'normal' | 'wide') => void
}

export function pct(v: number): string {
  return `${Math.round(v * 100)}%`
}

export function inches(v: number): string {
  return `${v.toFixed(2)}″`
}

export function toggleChecked(setter: (on: boolean) => void, e: Event): void {
  setter((e.target as HTMLInputElement).checked)
}

export function onStaveGap(store: SheetFormatNumStore, e: Event): void {
  const v = (e.target as HTMLSelectElement).value
  store.setSheetStaveGap(v === 'tight' || v === 'wide' ? v : 'normal')
}

export function numInput(
  store: SheetFormatNumStore,
  name: SheetFormatNumField,
  e: Event,
): void {
  const v = Number((e.target as HTMLInputElement).value)
  switch (name) {
    case 'sheetMeasureScale':
      store.setSheetMeasureScale(v)
      break
    case 'sheetNoteSpacing':
      store.setSheetNoteSpacing(v)
      break
    case 'sheetStaveGapFine':
      store.setSheetStaveGapFine(v)
      break
    case 'sheetSystemGap':
      store.setSheetSystemGap(v)
      break
    case 'sheetTopMargin':
      store.setSheetTopMargin(v)
      break
    case 'sheetBottomMargin':
      store.setSheetBottomMargin(v)
      break
    case 'sheetLyricSize':
      store.setSheetLyricSize(v)
      break
    case 'sheetMinBarWidth':
      store.setSheetMinBarWidth(v)
      break
    case 'sheetClefGutter':
      store.setSheetClefGutter(v)
      break
    case 'sheetStaffLineWeight':
      store.setSheetStaffLineWeight(v)
      break
    case 'sheetStemLength':
      store.setSheetStemLength(v)
      break
    case 'sheetPartNameSize':
      store.setSheetPartNameSize(v)
      break
    case 'sheetPartNameGap':
      store.setSheetPartNameGap(v)
      break
    case 'sheetPartNameOffsetY':
      store.setSheetPartNameOffsetY(v)
      break
    case 'sheetPartNameGutter':
      store.setSheetPartNameGutter(v)
      break
    case 'sheetPageWidthIn':
      store.setSheetPageWidthIn(v)
      break
    case 'sheetPageHeightIn':
      store.setSheetPageHeightIn(v)
      break
    case 'sheetPageNumberSize':
      store.setSheetPageNumberSize(v)
      break
    case 'sheetScoreScale':
    case 'sheetEngravingScale':
      store.setSheetScoreScale(v)
      break
    case 'sheetChordGap':
      store.setSheetChordGap(v)
      break
    case 'sheetChordOffsetY':
      store.setSheetChordOffsetY(v)
      break
    case 'sheetExprOffsetY':
      store.setSheetExprOffsetY(v)
      break
    case 'sheetRampBandScale':
      store.setSheetRampBandScale(v)
      break
    default:
      break
  }
}

export function onMusicFont(store: SheetFormatNumStore, e: Event): void {
  store.setSheetMusicFont((e.target as HTMLSelectElement).value as TagRollSheetMusicFont)
}

export function onTextFont(store: SheetFormatNumStore, e: Event): void {
  store.setSheetTextFont((e.target as HTMLSelectElement).value as TagRollSheetTextFont)
}
