import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TagRollChordsPassingList from './TagRollChordsPassingList.vue'

const meta = {
  title: 'Components/tagRoll/TagRollChordsPassingList',
  component: TagRollChordsPassingList,
  tags: ['autodocs'],
  args: { ops: [], focusId: null, preferFlats: false },
} satisfies Meta<typeof TagRollChordsPassingList>

export default meta
type Story = StoryObj<typeof meta>

export const Empty: Story = {}
