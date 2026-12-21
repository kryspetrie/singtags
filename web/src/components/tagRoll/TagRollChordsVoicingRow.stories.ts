import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TagRollChordsVoicingRow from './TagRollChordsVoicingRow.vue'

const registerOptions = [
  { id: 'closed', label: 'Closed', title: 'Closed voicing', available: true },
  { id: 'spread', label: 'Spread', title: 'Spread voicing — bari an octave lower', available: true },
  { id: 'lowBass', label: 'Low bass', title: 'Bass an octave lower — low tag ring', available: true },
  { id: 'lowPair', label: 'Low pair', title: 'Bass and bari an octave lower', available: false },
  { id: 'highTenor', label: 'High tenor', title: 'Tenor an octave higher — high tag', available: true },
] as const

const chips = [
  { v: '5317', stack: { tenor: '7', lead: '1', bari: '3', bass: '5' }, title: 'T7 L1 Br3 Bs5', aria: '5317' },
  { v: '5713', stack: { tenor: '3', lead: '1', bari: '7', bass: '5' }, title: 'T3 L1 Br7 Bs5', aria: '5713' },
  { v: '3715', stack: { tenor: '5', lead: '1', bari: '7', bass: '3' }, title: 'T5 L1 Br7 Bs3', aria: '3715' },
]

const meta = {
  title: 'Components/tagRoll/TagRollChordsVoicingRow',
  component: TagRollChordsVoicingRow,
  tags: ['autodocs'],
  args: {
    stackMode: true,
    register: 'closed',
    registerOptions: [...registerOptions],
    chips,
    voicing: '5317',
    showEmpty: false,
    rangeFilterOn: false,
    tagPreset: false,
  },
} satisfies Meta<typeof TagRollChordsVoicingRow>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const HighTenorTag: Story = {
  args: { register: 'highTenor' },
}

export const TagPreset: Story = {
  args: { tagPreset: true },
}

export const SketchMode: Story = {
  args: { stackMode: false },
}

export const NothingInRange: Story = {
  args: { chips: [], voicing: null, showEmpty: true, rangeFilterOn: true },
}
