import type { Meta, StoryObj } from '@storybook/vue3-vite'
import AppSideNav from './AppSideNav.vue'

const meta = {
  title: 'Components/appShell/AppSideNav',
  component: AppSideNav,
  tags: ['autodocs'],
  args: {
    pinnedNavSlots: ['browse', 'favorites', 'recent', 'pitch-pipe'],
    moreOpen: false,
    moreNavActive: false,
    mainWide: false,
  },
} satisfies Meta<typeof AppSideNav>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const CollapsedMore: Story = {
  args: { moreOpen: true, moreNavActive: true },
}
