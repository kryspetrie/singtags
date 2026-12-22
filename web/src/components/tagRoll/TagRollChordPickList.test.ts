/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { chordPickMoreOpen } from '../../composables/chordPickMoreOpen'
import { buildHarmonizeChordOptions } from '../../lib/tagRoll/harmonizer/chordPickOptions'
import TagRollChordPickList from './TagRollChordPickList.vue'

describe('TagRollChordPickList marks', () => {
  it('shows stack, sketch, detected, and tritone badges on the matching chips', () => {
    const lists = buildHarmonizeChordOptions({
      tonality: 0,
      preferFlats: false,
      leadMidi: 64,
      chordOnly: false,
    })
    const w = mount(TagRollChordPickList, {
      props: {
        primary: lists.primary,
        more: lists.more,
        marks: [
          { rootPc: 0, natureId: 'major', kind: 'stack', label: 'C' },
          { rootPc: 0, natureId: 'major', kind: 'sketch', label: 'C' },
          { rootPc: 0, natureId: 'seventh', kind: 'detected', label: 'C7' },
          { rootPc: 6, natureId: 'seventh', kind: 'tritone', label: 'F#7' },
        ],
      },
    })
    expect(w.get('[aria-label="Chord marks"]').text()).toMatch(/Sounding stack/)
    expect(w.get('[aria-label="Chord marks"]').text()).toMatch(/Tritone substitute/)
    const marked = w.findAll('button.chord').filter((b) => b.find('.marks').exists())
    const texts = marked.map((b) => b.text().replace(/\s+/g, ' '))
    expect(texts.some((t) => t.includes('St') && t.includes('Sk'))).toBe(true)
    expect(texts.some((t) => t.includes('Det'))).toBe(true)
    expect(texts.some((t) => t.includes('Tri'))).toBe(true)
    expect(w.get('button.more-tog').text()).toMatch(/^More \(/)
    expect(chordPickMoreOpen.value).toBe(false)
    expect(w.findAll('button.chord').some((b) => b.text().includes('Tri'))).toBe(true)
    w.unmount()
  })

  it('tracks whether Chromatic / More is expanded', async () => {
    const lists = buildHarmonizeChordOptions({
      tonality: 0,
      preferFlats: false,
      leadMidi: 64,
      chordOnly: false,
    })
    const w = mount(TagRollChordPickList, {
      props: {
        primary: lists.primary,
        more: lists.more,
        moreToggleLabel: (n, open) => (open ? 'Hide chromatic' : `Chromatic (${n})`),
      },
    })
    expect(chordPickMoreOpen.value).toBe(false)
    await w.get('button.more-tog').trigger('click')
    expect(chordPickMoreOpen.value).toBe(true)
    expect(w.get('button.more-tog').text()).toBe('Hide chromatic')
    w.unmount()
    expect(chordPickMoreOpen.value).toBe(false)
  })
})
