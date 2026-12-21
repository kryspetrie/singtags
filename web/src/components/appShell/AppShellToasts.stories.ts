import type { Meta, StoryObj } from '@storybook/vue3-vite'
import AppShellToasts from './AppShellToasts.vue'

const meta = {
  title: 'Components/appShell/AppShellToasts',
  component: AppShellToasts,
  tags: ['autodocs'],
  args: {},
} satisfies Meta<typeof AppShellToasts>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
