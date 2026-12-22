/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createEmptyTagRollProject } from '../../lib/tagRoll/normalize'
import { usePreferencesStore } from '../../stores/preferences'
import { useTagRollStore } from '../../stores/tagRoll'
import TagRollMediaLaneToggles from './TagRollMediaLaneToggles.vue'

let wrapper: VueWrapper | null = null

function setup(mode: 'compose' | 'view' = 'compose') {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useTagRollStore()
  const prefs = usePreferencesStore()
  const project = createEmptyTagRollProject({ title: 'Lanes' })
  project.view.mode = mode
  store.current = project
  wrapper = mount(TagRollMediaLaneToggles, {
    props: { rolesOpen: false },
    global: { plugins: [pinia] },
  })
  return { store, prefs, w: wrapper }
}

describe('TagRollMediaLaneToggles', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    wrapper?.unmount()
    wrapper = null
  })

  it('shows Ranges and Melody beside the lane chips in compose', () => {
    const { w } = setup()
    const labels = w.findAll('button.lane-tog').map((b) => b.text())
    expect(labels).toEqual(expect.arrayContaining(['Lyrics', 'Sketch', 'Detected', 'Mods', 'Ranges', 'Melody']))
  })

  it('hides Melody in view mode and toggles the Ranges strip', async () => {
    const { prefs, w } = setup('view')
    const labels = w.findAll('button.lane-tog').map((b) => b.text())
    expect(labels).not.toContain('Melody')
    expect(prefs.tagRollVoicingRangesOpen).toBe(false)
    const ranges = w.findAll('button.lane-tog').find((b) => b.text() === 'Ranges')!
    await ranges.trigger('click')
    expect(prefs.tagRollVoicingRangesOpen).toBe(true)
  })
})
