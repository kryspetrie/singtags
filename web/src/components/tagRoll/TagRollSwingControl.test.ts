/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createEmptyTagRollProject } from '../../lib/tagRoll/normalize'
import { useTagRollStore } from '../../stores/tagRoll'
import TagRollSwingControl from './TagRollSwingControl.vue'

let wrapper: VueWrapper | null = null

function setup() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useTagRollStore()
  store.current = createEmptyTagRollProject({ title: 'Swing' })
  wrapper = mount(TagRollSwingControl, {
    attachTo: document.body,
    global: { plugins: [pinia] },
  })
  return { store, w: wrapper }
}

describe('TagRollSwingControl', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    wrapper?.unmount()
    wrapper = null
    document.body.innerHTML = ''
  })

  it('shows Straight until swing is on, then the unit and amount', async () => {
    const { store, w } = setup()
    expect(w.find('.swing-btn').text()).toContain('Straight')
    store.setSwing({ enabled: true, amount: 0.67, unit: 'eighth' })
    await w.vm.$nextTick()
    expect(w.find('.swing-btn').text()).toContain('8th 67%')
  })

  it('opens a popover with amount and unit, and writes slider changes', async () => {
    const { store, w } = setup()
    await w.find('.swing-btn').trigger('click')
    await w.vm.$nextTick()
    const pop = document.body.querySelector('.swing-pop')
    expect(pop).toBeTruthy()
    const range = pop!.querySelector<HTMLInputElement>('[aria-label="Swing amount"]')!
    range.value = '0.5'
    range.dispatchEvent(new Event('input', { bubbles: true }))
    await w.vm.$nextTick()
    expect(store.current!.swing.enabled).toBe(true)
    expect(store.current!.swing.amount).toBeCloseTo(0.5)
    const sixteenth = Array.from(pop!.querySelectorAll('button')).find((b) => b.textContent === '16th')!
    sixteenth.click()
    await w.vm.$nextTick()
    expect(store.current!.swing.unit).toBe('sixteenth')
    expect(w.find('.swing-btn').text()).toContain('16th 50%')
  })
})
