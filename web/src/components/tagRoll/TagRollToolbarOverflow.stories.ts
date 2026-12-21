import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TagRollToolbarOverflow from './TagRollToolbarOverflow.vue'

const meta = {
  title: 'Components/tagRoll/TagRollToolbarOverflow',
  component: TagRollToolbarOverflow,
  tags: ['autodocs'],
  args: {},
} satisfies Meta<typeof TagRollToolbarOverflow>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
