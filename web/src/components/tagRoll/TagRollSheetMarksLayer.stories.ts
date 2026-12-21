import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TagRollSheetMarksLayer from './TagRollSheetMarksLayer.vue'

const meta = {
  title: 'Components/tagRoll/TagRollSheetMarksLayer',
  component: TagRollSheetMarksLayer,
  tags: ['autodocs'],
  args: {
    layoutEdit: false,
    previewMode: false,
    markSelection: null,
    overlapMarkIds: [],
    exprMarks: [],
    chordMarkBoxes: [],
    lyricMarkBoxes: [],
    restMarkBoxes: [],
    selectedMeasureHighlights: [],
    playbackHighlights: [],
    playhead: null,
  },
} satisfies Meta<typeof TagRollSheetMarksLayer>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
