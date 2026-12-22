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

  it('titles the window Stack and closes from the X button only', async () => {
    const { w } = setup()
    expect(panel()!.querySelector('.title')?.textContent?.trim()).toBe('Stack')
    const buttons = Array.from(panel()!.querySelectorAll('button'))
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['✕'])
    await buttons[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(w.emitted('close')?.length).toBe(1)
  })

  it('keeps a dragged position across toggle until window resize resets it', async () => {
    // happy-dom reports 0×0 layout; stub window size so clamp/place have room.
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1200 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
    const { w } = setup()
    await w.vm.$nextTick()
    await Promise.resolve()
    const el = panel()!
    expect(el).toBeTruthy()
    const firstLeft = Number.parseFloat(el.style.left || '0')
    expect(el.style.left).toBeTruthy()
    expect(el.style.top).toBeTruthy()

    const head = el.querySelector('.head') as HTMLElement
    head.dispatchEvent(
      new PointerEvent('pointerdown', {
        button: 0,
        clientX: firstLeft + 10,
        clientY: 100,
        pointerId: 1,
        bubbles: true,
      }),
    )
    head.dispatchEvent(
      new PointerEvent('pointermove', {
        clientX: firstLeft - 80,
        clientY: 40,
        pointerId: 1,
        bubbles: true,
      }),
    )
    head.dispatchEvent(
      new PointerEvent('pointerup', {
        clientX: firstLeft - 80,
        clientY: 40,
        pointerId: 1,
        bubbles: true,
      }),
    )
    await w.vm.$nextTick()
    const draggedLeft = Number.parseFloat(el.style.left || '0')
    const draggedTop = Number.parseFloat(el.style.top || '0')
    expect(draggedLeft).toBeLessThan(firstLeft)

    await w.setProps({ open: false })
    await w.setProps({ open: true })
    await w.vm.$nextTick()
    expect(Number.parseFloat(panel()!.style.left || '0')).toBe(draggedLeft)
    expect(Number.parseFloat(panel()!.style.top || '0')).toBe(draggedTop)

    window.dispatchEvent(new Event('resize'))
    await w.vm.$nextTick()
    await Promise.resolve()
    expect(Number.parseFloat(panel()!.style.left || '0')).not.toBe(draggedLeft)
  })
})
