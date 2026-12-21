import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { pitchPipeFullKeyboardNotes } from '../audio/pitchPlayer'
import SheetPianoKeys from './SheetPianoKeys.vue'

const notes = pitchPipeFullKeyboardNotes()

const meta = {
  title: 'Components/SheetPianoKeys',
  component: SheetPianoKeys,
  tags: ['autodocs'],
  args: {
    notes,
    keyScale: 100,
    showOctave: true,
    sounding: new Set<string>(),
    outOfPcWindow: () => false,
  },
} satisfies Meta<typeof SheetPianoKeys>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Sounding: Story = {
  args: { sounding: new Set(['C4', 'E4', 'G4']) },
}
