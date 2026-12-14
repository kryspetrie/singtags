import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TagRollNoteEntryToggle from './TagRollNoteEntryToggle.vue'

const meta = {
  title: 'Components/tagRoll/TagRollNoteEntryToggle',
  component: TagRollNoteEntryToggle,
  tags: ['autodocs'],
} satisfies Meta<typeof TagRollNoteEntryToggle>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
