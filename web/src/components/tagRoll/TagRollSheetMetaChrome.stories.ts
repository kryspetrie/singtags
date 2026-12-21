import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TagRollSheetMetaChrome from './TagRollSheetMetaChrome.vue'

const meta = {
  title: 'Components/tagRoll/TagRollSheetMetaChrome',
  component: TagRollSheetMetaChrome,
  tags: ['autodocs'],
  args: {
    project: {
      title: 'Sample Tag',
      subtitle: 'Subtitle',
      composer: 'Composer',
      arranger: 'Arranger',
      sheetNote: 'Notes',
    } as never,
    hasMetaHeader: true,
    hasMetaFooter: true,
    isPageLayout: false,
    sheetSizeStyle: { '--sheet-size': '1' },
    continuousMetaPadStyle: {},
    pageTitleStyle: {},
    pageFooterStyle: {},
    variant: 'continuous-header',
  },
} satisfies Meta<typeof TagRollSheetMetaChrome>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
