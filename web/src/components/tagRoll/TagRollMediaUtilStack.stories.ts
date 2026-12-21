import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TagRollMediaUtilStack from './TagRollMediaUtilStack.vue'

const meta = {
  title: 'Components/tagRoll/TagRollMediaUtilStack',
  component: TagRollMediaUtilStack,
  tags: ['autodocs'],
  args: {},
} satisfies Meta<typeof TagRollMediaUtilStack>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
