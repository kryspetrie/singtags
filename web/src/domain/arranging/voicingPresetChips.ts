/** Preset chips shown by the Ranges strip and Path Optimize (Custom is added by the latter). */
import type { VoicingPresetId } from './voicingProfile'

export type VoicingPresetChip = {
  id: Exclude<VoicingPresetId, 'custom'>
  label: string
  title?: string
}

export const VOICING_PRESET_CHIPS: readonly VoicingPresetChip[] = [
  { id: 'ttbb', label: 'TTBB' },
  {
    id: 'tag',
    label: 'Tag',
    title:
      'Wider ranges for tags that go way up or down (bass to D2, tenor to C6, larger outer span). Applies when Use ranges is on.',
  },
  { id: 'satb', label: 'SATB' },
  { id: 'ssaa', label: 'SSAA' },
]
