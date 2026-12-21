import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TagRollChordPreviewPanel from './TagRollChordPreviewPanel.vue'

const meta = {
  title: 'Components/tagRoll/TagRollChordPreviewPanel',
  component: TagRollChordPreviewPanel,
  tags: ['autodocs'],
  args: { open: true },
} satisfies Meta<typeof TagRollChordPreviewPanel>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
