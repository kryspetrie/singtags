import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TagRollChordsWalkStrip from './TagRollChordsWalkStrip.vue'

const sketch = {
  id: 's7',
  startTick: 1920 * 6,
  endTick: 1920 * 6 + 960,
  kind: 'sketch',
  rootPc: 7,
  quality: 'minor',
} as const

const meta = {
  title: 'Components/tagRoll/TagRollChordsWalkStrip',
  component: TagRollChordsWalkStrip,
  tags: ['autodocs'],
  args: {
    index: 11,
    total: 48,
    current: sketch,
    prev: { id: 's6', startTick: 1920 * 5, endTick: 1920 * 5 + 960, kind: 'sketch', rootPc: 0, quality: 'major' },
    next: { id: 'd8', startTick: 1920 * 7, endTick: 1920 * 7 + 960, kind: 'detected', rootPc: 5, quality: 'seventh' },
    empty: 9,
    preferFlats: false,
    measureTicks: 1920,
    hear: true,
    autoAdvance: false,
  },
} satisfies Meta<typeof TagRollChordsWalkStrip>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const FreshPiece: Story = {
  args: {
    index: 0,
    total: 32,
    current: { id: 'gap:n1', startTick: 0, endTick: 480, kind: 'gap' },
    prev: null,
    next: { id: 'gap:n2', startTick: 480, endTick: 960, kind: 'gap' },
    empty: 32,
  },
}

export const AllDone: Story = {
  args: { empty: 0, next: null },
}
