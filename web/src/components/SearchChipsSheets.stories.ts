import type { Meta, StoryObj } from '@storybook/vue3-vite'
import SearchChipsSheets from './SearchChipsSheets.vue'
import { EMPTY_FILTERS } from '../search/filters'

const meta = {
  title: 'Components/SearchChipsSheets',
  component: SearchChipsSheets,
  tags: ['autodocs'],
  args: {
    sheet: 'year' as const,
    filters: { ...EMPTY_FILTERS },
    years: [2020, 2021, 2022, 2023, 2024],
    arrangers: ['Alice Arranger', 'Bob Builder'],
    types: ['tag', 'polecat'],
    catalogCollectionOptions: [{ id: 'series-a', label: 'Series A' }],
    pagedCustomCollectionOptions: [{ id: 'uc-1', label: 'My set', custom: true }],
    showCustomCollectionPager: false,
    collectionSheetPage: 0,
    customCollectionPageCount: 1,
    sheetAnchorTop: null,
  },
} satisfies Meta<typeof SearchChipsSheets>

export default meta
type Story = StoryObj<typeof meta>

export const YearSheet: Story = {}

export const ArrangerSheet: Story = {
  args: { sheet: 'arranger' },
}

export const CollectionSheet: Story = {
  args: { sheet: 'collection' },
}
