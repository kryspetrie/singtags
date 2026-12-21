import type { Meta, StoryObj } from '@storybook/vue3-vite'
import BrowseJumpRail from './BrowseJumpRail.vue'

const meta = {
  title: 'Components/browse/BrowseJumpRail',
  component: BrowseJumpRail,
  tags: ['autodocs'],
  args: {
    showMidRestoreSkeleton: false,
    sortMode: 'title',
    titleJumpCollapsible: true,
    jumpRailCollapsed: false,
    titleJumpExpanded: true,
    jumpTopDisabled: false,
    jumpTopTitle: 'Jump to first section',
    singleJumpGroup: false,
    jumpRailStatus: '',
    showCollectionJumpPager: false,
    collectionJumpPage: 0,
    collectionJumpPageCount: 1,
    collectionJumpKeys: [],
    pagedCollectionJumpKeys: [],
    browseJumpKeys: ['A', 'B', 'C', 'D', 'E'],
    jumpKeysStyle: { gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' },
    bindCollectionStripHost: () => {},
    bindCollectionMeasureEl: () => {},
    isCustomJumpKey: () => false,
    jumpKeyLabels: (key: string) => ({ full: key, compact: key }),
    jumpSectionTip: (key: string) => `Jump to ${key}`,
  },
} satisfies Meta<typeof BrowseJumpRail>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Collection: Story = {
  args: {
    sortMode: 'collection',
    titleJumpCollapsible: false,
    browseJumpKeys: [],
    collectionJumpKeys: ['Favorites', 'Learning'],
    pagedCollectionJumpKeys: ['Favorites', 'Learning'],
    jumpKeysStyle: undefined,
  },
}
