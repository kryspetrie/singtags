import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TagRollEditorHeader from './TagRollEditorHeader.vue'

const meta = {
  title: 'Components/tagRoll/TagRollEditorHeader',
  component: TagRollEditorHeader,
  tags: ['autodocs'],
  args: {
    title: 'Sample Tag',
    subtitle: '',
    composer: '',
    arranger: '',
    sheetNote: '',
    readOnly: false,
    editing: false,
  },
} satisfies Meta<typeof TagRollEditorHeader>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Editing: Story = {
  args: { editing: true, subtitle: 'Night tag', composer: 'Anon' },
}

export const ReadOnly: Story = {
  args: { readOnly: true },
}
