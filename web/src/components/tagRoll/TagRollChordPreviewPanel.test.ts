/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createEmptyTagRollProject } from '../../lib/tagRoll/normalize'
import { useTagRollStore } from '../../stores/tagRoll'
import TagRollChordPreviewPanel from './TagRollChordPreviewPanel.vue'

vi.mock('../../lib/tagRoll/sheetScore/renderChordStackPreview', () => ({
  renderChordStackPreview: vi.fn(async () => {}),
}))

let wrapper: VueWrapper | null = null

function setup(open = true) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useTagRollStore()
  const project = createEmptyTagRollProject({ title: 'Preview' })
  const lead = project.parts.find((p) => p.name === 'Lead')!
  const tenor = project.parts.find((p) => p.name === 'Tenor')!
  const bari = project.parts.find((p) => p.name === 'Bari')!
  const bass = project.parts.find((p) => p.name === 'Bass')!
  project.notes = [
    { id: 'l', partId: lead.id, midi: 60, startTick: 0, durationTicks: 960 },
    { id: 't', partId: tenor.id, midi: 64, startTick: 480, durationTicks: 480 },
    { id: 'r', partId: bari.id, midi: 55, startTick: 480, durationTicks: 480 },
    { id: 'b', partId: bass.id, midi: 48, startTick: 480, durationTicks: 480 },
  ]
  project.view.playheadTick = 480
  store.current = project
  wrapper = mount(TagRollChordPreviewPanel, {
    props: { open },
    global: { plugins: [pinia] },
  })
  return { store, w: wrapper }
}

const panel = () => document.body.querySelector('.tr-chord-preview') as HTMLElement | null

describe('TagRollChordPreviewPanel', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    wrapper?.unmount()
    wrapper = null
    document.body.innerHTML = ''
  })

  it('renders nothing while closed', () => {
    setup(false)
    expect(panel()).toBeNull()
  })

  it('shows the chord name, note names, and held Lead at the playhead', () => {
    setup()
    const el = panel()
    expect(el).toBeTruthy()
    expect(el!.querySelector('.chord-name')?.textContent).toMatch(/C/)
    expect(el!.querySelector('.note-line')?.textContent).toMatch(/Lead/)
    expect(el!.querySelector('.held')?.textContent).toBe('held')
  })

  it('emits close from Close and the X button', async () => {
    const { w } = setup()
    const buttons = Array.from(panel()!.querySelectorAll('button'))
    const closeBtn = buttons.find((b) => b.textContent?.trim() === 'Close')!
    await closeBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(w.emitted('close')?.length).toBe(1)
    const xBtn = buttons.find((b) => b.textContent?.trim() === '✕')!
    await xBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(w.emitted('close')?.length).toBe(2)
  })
})
