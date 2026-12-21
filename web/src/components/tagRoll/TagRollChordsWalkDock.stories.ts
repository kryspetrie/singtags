import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TagRollChordsWalkDock from './TagRollChordsWalkDock.vue'

const meta = {
  title: 'Components/tagRoll/TagRollChordsWalkDock',
  component: TagRollChordsWalkDock,
  tags: ['autodocs'],
  args: {
    status: 'Chord 12 / 48 · m.7',
    chordLabel: 'Gm7 · Sketch',
    empty: 9,
  },
} satisfies Meta<typeof TagRollChordsWalkDock>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const AllDone: Story = {
  args: { empty: 0, chordLabel: 'C · Sketch' },
}

export const CollapsedHint: Story = {
  args: { status: 'Chord 1 / 32 · m.1', chordLabel: '— · No chord', empty: 32 },
}
