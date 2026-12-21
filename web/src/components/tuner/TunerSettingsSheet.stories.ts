import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TunerSettingsSheet from './TunerSettingsSheet.vue'

/**
 * Auto-generated visual smoke story. Prefer hand-curating args when this
 * component becomes a design surface; regenerate with --force only when
 * intentional.
 */
const meta = {
  title: 'Components/tuner/TunerSettingsSheet',
  component: TunerSettingsSheet,
  tags: ['autodocs'],
  args: {
  open: true
},
} satisfies Meta<typeof TunerSettingsSheet>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
