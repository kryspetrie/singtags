/**
 * @vitest-environment happy-dom
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createEmptyTagRollProject } from '../../lib/tagRoll/normalize'
import { usePreferencesStore } from '../../stores/preferences'
import { useTagRollStore } from '../../stores/tagRoll'
import TagRollNoteEntryDock from './TagRollNoteEntryDock.vue'

function setup() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useTagRollStore()
  store.current = createEmptyTagRollProject({ title: 'Dock' })
  store.noteEntryActive = true
  const w = mount(TagRollNoteEntryDock, { global: { plugins: [pinia] } })
  return { w, store, prefs: usePreferencesStore() }
}

describe('TagRollNoteEntryDock', () => {
  beforeEach(() => localStorage.clear())

  it('shows the mode badge, part, key, and position', () => {
    const { w, store } = setup()
    const part = store.current!.parts.find((p) => p.id === store.current!.view.activePartId)!
    expect(w.text()).toContain('NOTE ENTRY')
    expect(w.text()).toContain(part.name)
    expect(w.text()).toContain('major')
    expect(w.text()).toMatch(/m\. 1:1/)
    w.unmount()
  })

  it('chips emit entry actions', async () => {
    const { w } = setup()
    const byText = (t: string) => w.findAll('button').find((b) => b.text() === t)!
    await byText('Tab').trigger('click')
    await byText('C').trigger('click')
    await byText('PgUp').trigger('click')
    await byText('Done').trigger('click')
    expect(w.emitted('action')!.map((a) => a[0])).toEqual([
      { type: 'advance' },
      { type: 'letter', letter: 'C' },
      { type: 'octave', dir: 1 },
      { type: 'exit' },
    ])
    w.unmount()
  })

  it('lights the chip for a pressed key', async () => {
    const { w } = setup()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }))
    await w.vm.$nextTick()
    const e = w.findAll('button.k').find((b) => b.text() === 'E')!
    expect(e.classes()).toContain('lit')
    w.unmount()
  })

  it('collapses to the badge and remembers it', async () => {
    const { w, prefs } = setup()
    expect(w.find('.hints').exists()).toBe(true)
    await w.find('button[aria-expanded]').trigger('click')
    expect(prefs.tagRollNoteEntryDockCollapsed).toBe(true)
    expect(w.find('.hints').exists()).toBe(false)
    expect(w.text()).toContain('NOTE ENTRY')
    w.unmount()
  })
})
