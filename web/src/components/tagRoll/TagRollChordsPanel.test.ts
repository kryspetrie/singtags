/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

/** Silent stand-in for the audio engine: every method is a no-op, `activeNotes` is empty. */
vi.mock('../../audio/pitchTone', () => ({
  createPitchTonePlayer: () =>
    new Proxy({} as Record<string, unknown>, {
      get: (_t, key) => {
        if (key === 'activeNotes') return () => []
        if (key === 'isNoteActive') return () => false
        if (key === 'then') return undefined
        return vi.fn(async () => undefined)
      },
    }),
}))

import { createEmptyTagRollProject } from '../../lib/tagRoll/normalize'
import { useTagRollStore } from '../../stores/tagRoll'
import { usePreferencesStore } from '../../stores/preferences'
import TagRollChordsPanel from './TagRollChordsPanel.vue'
import { clearChordsSessionDrafts, chordsSessionDirtyCount } from '../../composables/useChordsSession'

let wrapper: VueWrapper | null = null

/** C major tag with a single lead note (G4 over a C chord) selected. */
async function setup() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useTagRollStore()
  const project = createEmptyTagRollProject({ title: 'Panel' })
  const lead = project.parts.find((p) => p.name === 'Lead')!
  project.notes = [
    { id: 'n1', partId: lead.id, midi: 67, startTick: 0, durationTicks: 480 },
  ] as never
  store.current = project
  store.selectNote('n1')
  wrapper = mount(TagRollChordsPanel, {
    props: { open: true, arrangingEnabled: false },
    global: { plugins: [pinia] },
  })
  await flushPromises()
  return { w: wrapper, store, prefs: usePreferencesStore() }
}

const regLabels = (w: VueWrapper) => w.findAll('.reg-row .btn').map((b) => b.text())
const activeReg = (w: VueWrapper) => w.find('.reg-row .btn.on').text()

async function pickFirstChord(w: VueWrapper) {
  const pick = w.find('button.chord[title^="G7 ·"]')
  expect(pick.exists(), 'a G7 chord button in the pick list').toBe(true)
  await pick.trigger('pointerdown', { button: 0, pointerId: 1 })
  await pick.trigger('pointerup')
  await flushPromises()
  expect(w.find('button.chord[aria-selected="true"]').exists()).toBe(true)
}

describe('TagRollChordsPanel (integration)', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('singtags.tagRoll.harmonizeWorkspace', 'pick')
    localStorage.setItem('singtags.tagRoll.harmonizeApplyMode', 'stack')
  })
  afterEach(() => {
    wrapper?.unmount()
    wrapper = null
    clearChordsSessionDrafts()
  })

  it('mounts with the Chords header and no raw checkboxes', async () => {
    const { w } = await setup()
    expect(w.find('[aria-label="Chords"]').exists()).toBe(true)
    expect(w.find('input[type="checkbox"]').exists()).toBe(false)
  })

  it('picking a chord starts on Closed with the register row enabled', async () => {
    const { w } = await setup()
    await pickFirstChord(w)
    expect(activeReg(w)).toBe('Closed')
    expect(w.find('.reg-row .btn').attributes('disabled')).toBeUndefined()
  })

  it('W (toggleSpread) walks Closed → Spread → Low bass → Low pair → High tenor and wraps', async () => {
    const { w } = await setup()
    await pickFirstChord(w)
    const seen = [activeReg(w)]
    for (let i = 0; i < 5; i++) {
      ;(w.vm as unknown as { toggleSpread(): void }).toggleSpread()
      await flushPromises()
      seen.push(activeReg(w))
    }
    expect(seen).toEqual(['Closed', 'Spread', 'Low bass', 'Low pair', 'High tenor', 'Closed'])
  })

  it('W does nothing in Sketch write depth (no voicing to cycle)', async () => {
    const { w } = await setup()
    await pickFirstChord(w)
    await w.findAll('.hz-toolbar .seg-btn').find((b) => b.text() === 'Sketch')!.trigger('click')
    ;(w.vm as unknown as { toggleSpread(): void }).toggleSpread()
    await flushPromises()
    expect(activeReg(w)).toBe('Closed')
  })

  it('clicking a register button selects it', async () => {
    const { w } = await setup()
    await pickFirstChord(w)
    const spread = w.findAll('.reg-row .btn').find((b) => b.text() === 'Spread')!
    expect(regLabels(w), 'Spread is offered for G7 under G4').toContain('Spread')
    await spread.trigger('pointerdown', { button: 0 })
    await flushPromises()
    expect(activeReg(w)).toBe('Spread')
  })

  it('lists every distinct register for the picked chord', async () => {
    const { w } = await setup()
    await pickFirstChord(w)
    expect(regLabels(w)).toEqual(['Closed', 'Spread', 'Low bass', 'Low pair', 'High tenor'])
  })

  it('styles Alternates as a regular button', async () => {
    const { w } = await setup()
    const alt = w.findAll('button').find((b) => b.text() === 'Alternates')
    expect(alt).toBeTruthy()
    expect(alt!.classes()).toContain('btn')
    expect(alt!.classes()).not.toContain('ghost')
  })

  it('marks the locked Sketch chord on the walk list', async () => {
    const { w, store } = await setup()
    const project = store.current!
    store.current = {
      ...project,
      harmonySketch: [
        {
          id: 'sk1',
          startTick: 0,
          endTick: 480,
          rootPc: 7,
          quality: 'seventh',
          source: 'user',
          locked: true,
        },
      ],
    }
    await flushPromises()
    expect(w.find('[aria-label="Chord marks"]').exists()).toBe(true)
    expect(w.text()).toMatch(/Sketch chord/)
    const g7 = w.find('button.chord[title^="G7 ·"]')
    expect(g7.exists()).toBe(true)
    expect(g7.find('.mk.mark-sketch').exists()).toBe(true)
  })

  it('marks Detected on first open when the playhead is still before the melody', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useTagRollStore()
    const project = createEmptyTagRollProject({ title: 'Marks' })
    const lead = project.parts.find((p) => p.name === 'Lead')!
    project.notes = [
      { id: 'n1', partId: lead.id, midi: 55, startTick: 1440, durationTicks: 480 },
    ] as never
    project.view.playheadTick = 0
    store.current = project
    wrapper = mount(TagRollChordsPanel, {
      props: {
        open: true,
        arrangingEnabled: false,
        detectSegments: [
          {
            id: 'd1',
            startTick: 1440,
            endTick: 1920,
            locked: false,
            implied: true,
            rootPc: 7,
            quality: 'seventh',
            name: 'G7',
            roman: 'V7',
            displayName: 'G7',
            displayRoman: 'V7',
            nameOptions: [],
            romanOptions: [],
          },
        ],
      },
      global: { plugins: [pinia] },
    })
    await flushPromises()
    expect(wrapper.find('[aria-label="Chord marks"]').text()).toMatch(/Detected chord/)
    const g7 = wrapper.find('button.chord[title^="G7 ·"]')
    expect(g7.exists()).toBe(true)
    expect(g7.find('.mk.mark-detected').exists()).toBe(true)
    wrapper.unmount()
    wrapper = null
  })

  it('marks the sounding stack under a held Lead at the playhead', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useTagRollStore()
    const project = createEmptyTagRollProject({ title: 'Stack mark' })
    const byName = Object.fromEntries(project.parts.map((p) => [p.name, p.id]))
    project.notes = [
      { id: 'l', partId: byName.Lead!, midi: 60, startTick: 1680, durationTicks: 2160 },
      { id: 't', partId: byName.Tenor!, midi: 65, startTick: 2880, durationTicks: 240 },
      { id: 'b', partId: byName.Bari!, midi: 57, startTick: 2880, durationTicks: 240 },
      { id: 's', partId: byName.Bass!, midi: 53, startTick: 2880, durationTicks: 240 },
    ] as never
    project.view.playheadTick = 2880
    store.current = project
    store.selectNote('l')
    wrapper = mount(TagRollChordsPanel, {
      props: { open: true, arrangingEnabled: false },
      global: { plugins: [pinia] },
    })
    await flushPromises()
    expect(wrapper.find('[aria-label="Chord marks"]').text()).toMatch(/Sounding stack/)
    const f = wrapper.find('button.chord[title^="F ·"]')
    expect(f.exists()).toBe(true)
    expect(f.find('.mk.mark-stack').exists()).toBe(true)
    wrapper.unmount()
    wrapper = null
  })

  it('marks the tritone substitute when Lead is the shared 3rd of a Sketch 7th', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useTagRollStore()
    const project = createEmptyTagRollProject({ title: 'Tritone mark' })
    const lead = project.parts.find((p) => p.name === 'Lead')!
    project.notes = [
      { id: 'n1', partId: lead.id, midi: 64, startTick: 0, durationTicks: 480 },
    ] as never
    project.harmonySketch = [
      {
        id: 'sk1',
        startTick: 0,
        endTick: 480,
        rootPc: 0,
        quality: 'seventh',
        source: 'user',
        locked: true,
      },
    ]
    store.current = project
    store.selectNote('n1')
    wrapper = mount(TagRollChordsPanel, {
      props: { open: true, arrangingEnabled: false },
      global: { plugins: [pinia] },
    })
    await flushPromises()
    expect(wrapper.find('[aria-label="Chord marks"]').text()).toMatch(/Tritone substitute/)
    const marked = wrapper.findAll('button.chord').find((b) => b.find('.mk.mark-tritone').exists())
    expect(marked, 'a tritone-marked chip').toBeTruthy()
    wrapper.unmount()
    wrapper = null
  })

  it('keeps a picked chord as a draft, restores it on return, and blocks close until Apply all', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useTagRollStore()
    const project = createEmptyTagRollProject({ title: 'Session' })
    const lead = project.parts.find((p) => p.name === 'Lead')!
    project.notes = [
      { id: 'n1', partId: lead.id, midi: 67, startTick: 0, durationTicks: 480 },
      { id: 'n2', partId: lead.id, midi: 65, startTick: 480, durationTicks: 480 },
    ] as never
    store.current = project
    store.selectNote('n1')
    wrapper = mount(TagRollChordsPanel, {
      props: { open: true, arrangingEnabled: false },
      global: { plugins: [pinia] },
    })
    await flushPromises()
    await pickFirstChord(wrapper)
    expect(chordsSessionDirtyCount.value).toBeGreaterThan(0)
    expect(wrapper.find('[aria-label="Hear as I walk"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Chord walk"]').exists()).toBe(false)
    ;(wrapper.vm as unknown as { runWalk(a: string): void }).runWalk('applyNext')
    await flushPromises()
    expect(store.current?.harmonySketch ?? []).toHaveLength(0)
    store.selectNote('n1')
    await flushPromises()
    expect(wrapper.find('button.chord[aria-selected="true"]').exists()).toBe(true)
    expect((wrapper.vm as unknown as { requestClose(): boolean }).requestClose()).toBe(false)
    ;(wrapper.vm as unknown as { applyAllDrafts(): void }).applyAllDrafts()
    await flushPromises()
    expect(chordsSessionDirtyCount.value).toBe(0)
    expect((store.current?.harmonySketch ?? []).length).toBeGreaterThan(0)
    wrapper.unmount()
    wrapper = null
  })

})
