import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TagRollSheetFormatLayoutFeature from './TagRollSheetFormatLayoutFeature.vue'
import type { TagRollProject } from '../../lib/tagRoll/types'

const project = {
  view: {
    sheetLayout: 'page',
    sheetScoreScale: 1,
    sheetMarginLeftIn: 0.5,
    sheetMarginRightIn: 0.5,
    sheetMarginTopIn: 0.5,
    sheetMarginBottomIn: 0.5,
    sheetShowPageNumbers: true,
    sheetPageNumberSize: 14,
    sheetPageNumberAlign: 'right',
    sheetPageWidthIn: 8.5,
    sheetPageHeightIn: 11,
    sheetPageDpi: 96,
    sheetStaveGap: 'tight',
    sheetStaveGapFine: 1,
    sheetSystemGap: 1,
    sheetClefGutter: 1,
    sheetBottomMargin: 1,
    sheetMeasureSizing: 'dynamic',
    sheetFullJustify: true,
    sheetMeasureScale: 1,
    sheetNoteSpacing: 1,
    sheetMinBarWidth: 1,
    sheetZoom: 40,
    sheetShowSketchChords: true,
    sheetShowDetectedChords: false,
    sheetChordMarkStyle: 'boxed',
    sheetChordLabelMode: 'both',
    sheetChordOffsetY: 0,
    sheetExprOffsetY: 0,
    sheetTopMargin: 1,
    sheetChordGap: 1,
    sheetRampBandScale: 1,
    sheetAutoFixOverlaps: false,
    sheetMusicFont: 'bravura',
    sheetTextFont: 'academico',
    sheetStaffLineWeight: 1,
    sheetStemLength: 0.8,
    sheetPartNames: false,
    sheetNoteColors: false,
    sheetShowCrossoverMarks: true,
    sheetPlaybackHighlight: true,
    sheetShowEngravedHeader: true,
    sheetShowEngravedFooter: true,
    sheetMeasureLayout: {},
  },
  timeSignature: { numerator: 4, denominator: 4 },
  ppq: 480,
  notes: [],
  tempoMarkers: [],
  expressions: [],
} as unknown as TagRollProject

const meta = {
  title: 'Components/tagRoll/TagRollSheetFormatLayoutFeature',
  component: TagRollSheetFormatLayoutFeature,
  tags: ['autodocs'],
  args: { project,
    selectedSorted: [],
    selectedSection: null,
    inspectPatch: {},
    layoutSections: [],
    troubleMeasureIndices: [],
    hasLayoutClip: false,
    resetMenuOpen: false,
    markSelSnapshot: null,
    hasLayoutOverrides: false,
    autoFixStatus: null,
    sectionLabel: (sec: { start: number; end: number }) =>
      sec.start === sec.end ? `m${sec.start + 1}` : `m${sec.start + 1}–${sec.end + 1}` },
} satisfies Meta<typeof TagRollSheetFormatLayoutFeature>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
