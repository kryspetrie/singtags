import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TagRollMediaLaneToggles from './TagRollMediaLaneToggles.vue'

const meta = {
  title: 'Components/tagRoll/TagRollMediaLaneToggles',
  component: TagRollMediaLaneToggles,
  tags: ['autodocs'],
  args: { rolesOpen: false },
} satisfies Meta<typeof TagRollMediaLaneToggles>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
