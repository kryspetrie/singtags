/**
 * @vitest-environment happy-dom
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { usePreferencesStore } from '../../stores/preferences'
import TagRollChordsWalkDock from './TagRollChordsWalkDock.vue'

describe('TagRollChordsWalkDock', () => {
  beforeEach(() => localStorage.clear())

  it('shows the badge, status, and key chips', () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const w = mount(TagRollChordsWalkDock, {
      props: { status: 'Chord 2 / 10 · m.3', chordLabel: 'G7 · Detected', empty: 4 },
      global: { plugins: [pinia] },
    })
    expect(w.text()).toContain('CHORD WALK')
    expect(w.text()).toContain('Chord 2 / 10')
    expect(w.text()).toContain('G7 · Detected')
    expect(w.text()).toContain('4 empty')
    expect(w.find('.hints').exists()).toBe(true)
    expect(w.text()).toContain('A')
    expect(w.text()).toContain('Lock All')
    expect(w.text()).not.toContain('⇧←→')
    w.unmount()
  })

  it('chips emit Chord Walk actions', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const w = mount(TagRollChordsWalkDock, { global: { plugins: [pinia] } })
    const byText = (t: string) => w.findAll('button.k').find((b) => b.text() === t)!
    await byText('Tab').trigger('click')
    await byText('→').trigger('click')
    await byText('D').trigger('click')
    await byText('Q').trigger('click')
    expect(w.emitted('action')!.map((a) => a[0])).toEqual([
      'applyNext',
      'nextMoment',
      'ditto',
      'nextEmpty',
    ])
    w.unmount()
  })

  it('collapses to the badge and remembers it', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const w = mount(TagRollChordsWalkDock, {
      props: { status: 'Chord 1 / 5 · m.1' },
      global: { plugins: [pinia] },
    })
    const prefs = usePreferencesStore()
    expect(w.find('.hints').exists()).toBe(true)
    await w.find('button[aria-expanded]').trigger('click')
    expect(prefs.tagRollChordWalkDockCollapsed).toBe(true)
    expect(w.find('.hints').exists()).toBe(false)
    expect(w.text()).toContain('CHORD WALK')
    w.unmount()
  })

  it('lights the chip for a pressed key', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const w = mount(TagRollChordsWalkDock, { global: { plugins: [pinia] } })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    await w.vm.$nextTick()
    const tab = w.findAll('button.k').find((b) => b.text() === 'Tab')!
    expect(tab.classes()).toContain('lit')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    await w.vm.$nextTick()
    const right = w.findAll('button.k').find((b) => b.text() === '→')!
    expect(right.classes()).toContain('lit')
    w.unmount()
  })
})
