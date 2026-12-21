import type { Meta, StoryObj } from '@storybook/vue3-vite'
import RecorderSessionDetails from './RecorderSessionDetails.vue'

const meta = {
  title: 'Components/RecorderSessionDetails',
  component: RecorderSessionDetails,
  tags: ['autodocs'],
  args: {
    sessionNotes: '',
    sessionLabels: ['warmup'],
    libraryEnabled: true,
    linkedTag: null,
    linkedLibrary: null,
    tagPickerOpen: false,
    libraryPickerOpen: false,
    tagQuery: '',
    libraryQuery: '',
    tagHits: [],
    libraryHits: [],
    libraryEmpty: false,
  },
} satisfies Meta<typeof RecorderSessionDetails>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const LinkedTag: Story = {
  args: {
    linkedTag: { tagId: 42, title: 'Tag Title' },
  },
}

export const TagPicker: Story = {
  args: {
    tagPickerOpen: true,
    tagQuery: 'hello',
    tagHits: [
      { id: 1, title: 'Hello' },
      { id: 2, title: 'Hello Again' },
    ],
  },
}
