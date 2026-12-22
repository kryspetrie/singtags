/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createEmptyTagRollProject } from '../../lib/tagRoll/normalize'
import { useTagRollStore } from '../../stores/tagRoll'
import {
  clearChordsSessionDrafts,
  stashChordsSessionDraft,
} from '../../composables/useChordsSession'
import type { ChordsSessionDraft } from '../../lib/tagRoll/chordsSessionDraft'
import TagRollChordsDraftLane from './TagRollChordsDraftLane.vue'

let wrapper: VueWrapper | null = null

function draft(partial: Partial<ChordsSessionDraft> & Pick<ChordsSessionDraft, 'momentId' | 'startTick' | 'endTick' | 'rootPc'>): ChordsSessionDraft {
  return {
    id: partial.momentId,
    quality: 'major',
    baseline: null,
    source: 'harmonize',
    natureId: 'major',
    applyMode: 'sketch',
    voicing: null,
    register: 'closed',
    spread: false,
    melodyNoteId: null,
    spanId: null,
    ghosts: [],
    ...partial,
  }
}

describe('TagRollChordsDraftLane', () => {
  afterEach(() => {
    wrapper?.unmount()
    wrapper = null
    clearChordsSessionDrafts()
  })

  it('lists dirty drafts and emits apply / toggle / apply all', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useTagRollStore()
    const project = createEmptyTagRollProject({ title: 'Drafts' })
    store.current = project
    stashChordsSessionDraft(draft({ momentId: 'm1', startTick: 0, endTick: 480, rootPc: 0 }))
    wrapper = mount(TagRollChordsDraftLane, {
      props: { project, leftGutterPx: 96 },
      global: { plugins: [pinia] },
    })
    expect(wrapper.find('[aria-label="Unapplied chord drafts"]').exists()).toBe(true)
    await wrapper.findAll('button').find((b) => b.text() === 'Apply')!.trigger('click')
    expect(wrapper.emitted('apply')?.[0]).toEqual(['m1'])
    await wrapper.findAll('button').find((b) => b.text() === 'Reset')!.trigger('click')
    expect(wrapper.emitted('reset')?.[0]).toEqual(['m1'])
    await wrapper.findAll('button').find((b) => b.text() === 'Original')!.trigger('click')
    expect(wrapper.emitted('toggle')?.[0]).toEqual(['m1'])
    await wrapper.findAll('button').find((b) => b.text() === 'Apply all')!.trigger('click')
    expect(wrapper.emitted('applyAll')).toBeTruthy()
  })
})
