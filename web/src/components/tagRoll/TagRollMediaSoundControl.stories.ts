import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TagRollMediaSoundControl from './TagRollMediaSoundControl.vue'

const meta = {
  title: 'Components/tagRoll/TagRollMediaSoundControl',
  component: TagRollMediaSoundControl,
  tags: ['autodocs'],
  args: {},
} satisfies Meta<typeof TagRollMediaSoundControl>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
