/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TagRollChordsVoicingRow from './TagRollChordsVoicingRow.vue'
import type { RegisterOption } from '../../composables/useChordsVoicingList'
import type { VoicingRegister } from '../../lib/tagRoll/harmonizer/chords'

const ALL: VoicingRegister[] = ['closed', 'spread', 'lowBass', 'lowPair', 'highTenor']

function options(available: Partial<Record<VoicingRegister, boolean>> = {}): RegisterOption[] {
  return ALL.map((id) => ({
    id,
    label: { closed: 'Closed', spread: 'Spread', lowBass: 'Low bass', lowPair: 'Low pair', highTenor: 'High tenor' }[id],
    title: `${id} title`,
    available: available[id] ?? true,
  }))
}

const chips = [
  { v: '5317', stack: { tenor: '7', lead: '1', bari: '3', bass: '5' }, title: 'T7 L1', aria: '5317' },
  { v: '5713', stack: null, title: 'plain', aria: 'Inv B' },
]

function mountRow(props: Record<string, unknown> = {}) {
  return mount(TagRollChordsVoicingRow, {
    props: {
      stackMode: true,
      register: 'closed',
      registerOptions: options(),
      chips,
      voicing: '5317',
      showEmpty: false,
      rangeFilterOn: false,
      tagPreset: false,
      ...props,
    },
  })
}

const regLabels = (w: ReturnType<typeof mountRow>) =>
  w.findAll('.reg-row .btn').map((b) => b.text())

describe('TagRollChordsVoicingRow — register buttons', () => {
  it('shows Closed and Spread, collapses the tag registers behind More', () => {
    const w = mountRow()
    expect(regLabels(w)).toEqual(['Closed', 'Spread', 'More'])
  })

  it('More reveals Low bass / Low pair / High tenor and Less hides them again', async () => {
    const w = mountRow()
    const more = () => w.findAll('.reg-row .btn').find((b) => /More|Less/.test(b.text()))!
    await more().trigger('click')
    expect(regLabels(w)).toEqual(['Closed', 'Spread', 'Low bass', 'Low pair', 'High tenor', 'Less'])
    expect(more().attributes('aria-expanded')).toBe('true')
    await more().trigger('click')
    expect(regLabels(w)).toEqual(['Closed', 'Spread', 'More'])
  })

  it('never lists a register that sounds the same as Closed / is out of Ranges', () => {
    const w = mountRow({ registerOptions: options({ spread: false, lowPair: false }) })
    expect(regLabels(w)).toEqual(['Closed', 'More'])
  })

  it('omits More when no tag register is available', () => {
    const w = mountRow({
      registerOptions: options({ lowBass: false, lowPair: false, highTenor: false }),
    })
    expect(regLabels(w)).toEqual(['Closed', 'Spread'])
  })

  it('always shows the tag registers (and no More) under the Tag preset', () => {
    const w = mountRow({ tagPreset: true })
    expect(regLabels(w)).toEqual(['Closed', 'Spread', 'Low bass', 'Low pair', 'High tenor'])
  })

  it('keeps the active tag register visible even while collapsed', () => {
    const w = mountRow({ register: 'highTenor' })
    expect(regLabels(w)).toEqual(['Closed', 'Spread', 'High tenor', 'More'])
    expect(w.find('.reg-row .btn.on').text()).toBe('High tenor')
  })

  it('marks the current register on and disables everything in Sketch mode', () => {
    const w = mountRow({ register: 'spread', stackMode: false })
    expect(w.find('.reg-row .btn.on').text()).toBe('Spread')
    for (const b of w.findAll('.reg-row .btn')) expect(b.attributes('disabled')).toBeDefined()
    expect(w.find('section').classes()).toContain('dimmed')
    expect(w.text()).toContain('switch to Stack')
  })
})

describe('TagRollChordsVoicingRow — events and chips', () => {
  it('emits pickRegister / pickVoicing on pointerdown and stopHear on release', async () => {
    const w = mountRow()
    await w.findAll('.reg-row .btn')[1]!.trigger('pointerdown')
    await w.findAll('.voicing-grid .cell')[1]!.trigger('pointerdown')
    expect(w.emitted('pickRegister')![0]![0]).toBe('spread')
    expect(w.emitted('pickVoicing')![0]![0]).toBe('5713')
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave']) {
      await w.find('.voicing-grid .cell').trigger(type)
    }
    expect(w.emitted('stopHear')).toHaveLength(4)
  })

  it('renders the role stack (T / L / Br / Bs) or the fallback label, and marks the picked inversion', () => {
    const w = mountRow({ voicing: '5317' })
    const cells = w.findAll('.voicing-grid .cell')
    expect(cells[0]!.findAll('.vr').map((x) => x.text())).toEqual(['7', '1', '3', '5'])
    expect(cells[0]!.classes()).toContain('on')
    expect(cells[1]!.text()).toBe('Inv B')
    expect(cells[1]!.classes()).not.toContain('on')
  })

  it('shows the empty-state hint, naming the Tag preset when Ranges is on', () => {
    expect(mountRow({ showEmpty: false }).find('.empty').exists()).toBe(false)
    const plain = mountRow({ showEmpty: true, chips: [] })
    expect(plain.find('.empty').text()).toContain('No voicings for this melody role')
    const ranged = mountRow({ showEmpty: true, chips: [], rangeFilterOn: true })
    expect(ranged.find('.empty').text()).toContain('Tag range preset')
  })
})
