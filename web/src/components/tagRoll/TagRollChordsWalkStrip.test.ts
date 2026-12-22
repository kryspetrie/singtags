/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TagRollChordsWalkStrip from './TagRollChordsWalkStrip.vue'
import type { WalkMoment } from '../../lib/tagRoll/chordWalkMoments'

const M = 1920
const sketch = { id: 's7', startTick: M * 6, endTick: M * 6 + 960, kind: 'sketch', rootPc: 7, quality: 'seventh' } as WalkMoment
const prev = { id: 's6', startTick: M * 5, endTick: M * 5 + 960, kind: 'sketch', rootPc: 0, quality: 'major' } as WalkMoment
const next = { id: 'd8', startTick: M * 7, endTick: M * 7 + 960, kind: 'detected', rootPc: 5, quality: 'major' } as WalkMoment

function mountStrip(props: Record<string, unknown> = {}) {
  return mount(TagRollChordsWalkStrip, {
    props: {
      index: 11,
      total: 48,
      current: sketch,
      prev,
      next,
      empty: 9,
      preferFlats: false,
      measureTicks: M,
      hear: true,
      ...props,
    },
  })
}

describe('TagRollChordsWalkStrip', () => {
  it('shows position, the current chord with its measure and kind', () => {
    const w = mountStrip()
    expect(w.find('.pos').text()).toBe('12 / 48')
    expect(w.find('.now').text()).toContain('m.7')
    expect(w.find('.now').text()).toContain('G7')
    expect(w.find('.now').text()).toContain('Sketch')
  })

  it('shows the sounding stack when notes already name a chord', () => {
    const w = mountStrip({ soundingLabel: 'C' })
    expect(w.find('.now').text()).toContain('C')
    expect(w.find('.now').text()).toContain('Stack')
    expect(w.find('.now').text()).not.toContain('G7')
  })

  it('labels Detected and no-chord moments', () => {
    expect(mountStrip({ current: next }).find('.kind').text()).toContain('Detected')
    const gap = { id: 'g', startTick: 0, endTick: 480, kind: 'gap' } as WalkMoment
    const w = mountStrip({ current: gap, index: 0, total: 3 })
    expect(w.find('.kind').text()).toContain('No chord')
    expect(w.find('.now').text()).toContain('—')
  })

  it('handles an empty piece and a missing current moment', () => {
    expect(mountStrip({ total: 0, current: null, prev: null, next: null }).find('.pos').text()).toBe(
      'No chord moments yet',
    )
    expect(mountStrip({ current: null }).find('.pos').text()).toBe('48 moments')
    expect(mountStrip({ current: null }).find('.now').exists()).toBe(false)
  })

  it('spells flats when asked', () => {
    const bb = { ...sketch, rootPc: 10, quality: 'major' } as WalkMoment
    expect(mountStrip({ current: bb, preferFlats: true }).find('.now').text()).toContain('Bb')
    expect(mountStrip({ current: bb, preferFlats: false }).find('.now').text()).toContain('A#')
  })

  it('prev / next buttons jump to the neighbouring moment', async () => {
    const w = mountStrip()
    await w.find('.nav-btn.prev').trigger('click')
    await w.find('.nav-btn.next').trigger('click')
    expect(w.emitted('jump')).toEqual([[prev], [next]])
    expect(w.emitted('step')).toBeUndefined()
  })

  it('disables the nav buttons at the ends and steps instead of jumping', async () => {
    const w = mountStrip({ prev: null, next: null })
    expect(w.find('.nav-btn.prev').attributes('disabled')).toBeDefined()
    expect(w.find('.nav-btn.next').attributes('disabled')).toBeDefined()
    expect(w.find('.nav-btn.prev').attributes('title')).toBe('Start of the piece')
    expect(w.find('.nav-btn.next').attributes('title')).toBe('End of the piece')
  })

  it('empty button counts, jumps to the next empty, and reads Filled at zero', async () => {
    const w = mountStrip()
    expect(w.find('button.empty').text()).toBe('9 empty')
    await w.find('button.empty').trigger('click')
    expect(w.emitted('nextEmpty')).toHaveLength(1)
    const done = mountStrip({ empty: 0 })
    expect(done.find('button.empty').text()).toBe('Filled')
    expect(done.find('button.empty').attributes('disabled')).toBeDefined()
  })

  it('Hear is a switch that emits its new value', async () => {
    const w = mountStrip({ hear: true })
    const switches = w.findAll('[role="switch"]')
    expect(switches).toHaveLength(1)
    const hear = switches[0]!
    expect(hear.attributes('aria-label')).toBe('Hear as I walk')
    expect(hear.attributes('aria-checked')).toBe('true')
    await hear.trigger('click')
    expect(w.emitted('update:hear')![0]).toEqual([false])
    expect(w.find('.opt')!.classes()).toContain('on')
    expect(w.text()).not.toContain('Auto-advance')
  })

  it('shows how many unapplied drafts are waiting', () => {
    expect(mountStrip({ draftCount: 2 }).find('.drafts').text()).toBe('2 drafts')
    expect(mountStrip().find('.drafts').exists()).toBe(false)
  })

  it('contains no raw checkboxes', () => {
    expect(mountStrip().find('input[type="checkbox"]').exists()).toBe(false)
  })
})
