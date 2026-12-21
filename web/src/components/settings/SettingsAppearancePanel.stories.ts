import type { Meta, StoryObj } from '@storybook/vue3-vite'
import SettingsAppearancePanel from './SettingsAppearancePanel.vue'

const meta = {
  title: 'Components/settings/SettingsAppearancePanel',
  component: SettingsAppearancePanel,
  tags: ['autodocs'],
  args: {},
} satisfies Meta<typeof SettingsAppearancePanel>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
