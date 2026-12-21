import type { Meta, StoryObj } from '@storybook/vue3-vite'
import RecorderSessionExport from './RecorderSessionExport.vue'

const meta = {
  title: 'Components/RecorderSessionExport',
  component: RecorderSessionExport,
  tags: ['autodocs'],
  args: {
    exportFormat: 'original' as const,
    shareTakeAvailable: true,
    hasActiveTake: true,
    hasTakes: true,
    busyExport: false,
  },
} satisfies Meta<typeof RecorderSessionExport>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Busy: Story = {
  args: { busyExport: true },
}

export const NoShare: Story = {
  args: { shareTakeAvailable: false },
}
