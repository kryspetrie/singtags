/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createEmptyTagRollProject } from '../../lib/tagRoll/normalize'
import {
  syncProjectMix,
  TAG_ROLL_DETECTED_MIX_ID,
  TAG_ROLL_SKETCH_MIX_ID,
  TAG_ROLL_VOLUME_MAX,
} from '../../lib/tagRoll/mix'
import { usePreferencesStore } from '../../stores/preferences'
import { useTagRollStore } from '../../stores/tagRoll'
import TagRollMixerPanel from './TagRollMixerPanel.vue'

let wrapper: VueWrapper | null = null

function setup(open = true) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useTagRollStore()
  store.current = createEmptyTagRollProject({ title: 'Mix' })
  wrapper = mount(TagRollMixerPanel, { props: { open }, global: { plugins: [pinia] } })
  return { store, w: wrapper }
}

/** Mix dock renders in-tree (no Teleport) so query the mounted wrapper. */
const panel = (): HTMLElement | null => {
  if (!wrapper) return null
  const hit = wrapper.find('.tr-mix')
  return hit.exists() ? (hit.element as HTMLElement) : null
}
const rows = () =>
  wrapper ? Array.from(wrapper.element.querySelectorAll<HTMLElement>('.tr-mix .row')) : []
const mixOf = (store: ReturnType<typeof useTagRollStore>, id: string) =>
  syncProjectMix(store.current!.parts, store.current!.mix).find((m) => m.partId === id)!

function rowFor(name: string): HTMLElement {
  return rows().find((r) => r.querySelector('.name')?.textContent?.trim() === name)!
}

async function setRange(input: HTMLInputElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await Promise.resolve()
}

describe('TagRollMixerPanel', () => {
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

  it('opens as an in-stage dock without drag positioning', () => {
    setup()
    const el = panel()!
    expect(el.classList.contains('tr-stage-dock')).toBe(true)
    expect(el.classList.contains('tr-mix')).toBe(true)
    expect(el.getAttribute('style')).toBeNull()
    expect(el.querySelector('.head')?.getAttribute('title')).toBeNull()
  })

  it('titles the dock Sound and switches Mix / Metronome / Instrument tabs', async () => {
    const { w } = setup()
    const el = panel()!
    expect(el.getAttribute('aria-label')).toBe('Sound')
    expect(el.querySelector('.title')?.textContent?.trim()).toBe('Sound')
    const tabs = Array.from(el.querySelectorAll('[role="tab"]'))
    expect(tabs.map((t) => t.textContent?.trim())).toEqual(['Mix', 'Metronome', 'Instrument'])
    expect(el.querySelector('[aria-label="Mix"]')).toBeTruthy()
    expect(el.textContent).toMatch(/Blow pitch/i)
    expect(el.textContent).toMatch(/Main Mix/i)
    expect(el.querySelector('[aria-label="Normalize mix to 100%"]')).toBeNull()

    ;(tabs[1] as HTMLButtonElement).click()
    await w.vm.$nextTick()
    expect(panel()!.textContent).toMatch(/Metronome Settings/i)
    expect(panel()!.querySelector('[aria-label="Swing"]')).toBeTruthy()
    expect(panel()!.querySelector('[role="switch"][aria-label="Enable swing"]')).toBeTruthy()
    expect(panel()!.querySelector('input[type="checkbox"]')).toBeNull()
    expect(panel()!.textContent).toMatch(/Click sound/i)
    expect(panel()!.querySelector('[aria-label="Click sound kit"]')).toBeTruthy()
    expect(panel()!.querySelector('[role="switch"][aria-label="Same sample for measure and beat clicks"]')).toBeTruthy()
    expect(panel()!.querySelector('[aria-label="Measure click volume"]')).toBeTruthy()
    expect(panel()!.querySelector('[aria-label="Beat click volume"]')).toBeTruthy()
    expect(panel()!.querySelector('[aria-label="Metronome swing subdivisions"]')).toBeNull()
    expect(panel()!.textContent).toMatch(/Akai MPC3000/)
    expect(
      Array.from(panel()!.querySelectorAll('button')).some((b) => b.textContent?.trim() === 'Shuffle'),
    ).toBe(false)
    expect(panel()!.querySelector('[aria-label="Swing style"]')).toBeNull()
    expect(panel()!.querySelector('[aria-label="Preview metronome"]')).toBeTruthy()

    ;(tabs[2] as HTMLButtonElement).click()
    await w.vm.$nextTick()
    expect(panel()!.textContent).toMatch(/Instrument Settings/i)
    expect(panel()!.querySelector('[aria-label="Sound engine"]')).toBeTruthy()
    expect(panel()!.querySelector('[aria-label="Key"]')).toBeNull()
    expect(panel()!.querySelector('[aria-label="Attack seconds"]')).toBeTruthy()
    expect(panel()!.querySelector('[aria-label="Pitch pipe sound"]')).toBeTruthy()
    const preview = panel()!.querySelector<HTMLButtonElement>('[aria-label="Preview instrument"]')!
    expect(preview).toBeTruthy()
    preview.click()
    await w.vm.$nextTick()
    expect(preview.disabled).toBe(false)
    preview.click()
    await w.vm.$nextTick()
    expect(preview.disabled).toBe(false)
  })

  it('shows only the settings that apply to the selected engine', async () => {
    const { store, w } = setup()
    const tabs = Array.from(panel()!.querySelectorAll('[role="tab"]'))
    ;(tabs[2] as HTMLButtonElement).click()
    await w.vm.$nextTick()

    store.setSoundEngine('samples')
    await w.vm.$nextTick()
    expect(panel()!.querySelector('[aria-label="Attack seconds"]')).toBeNull()
    expect(panel()!.querySelector('[aria-label="Pitch pipe sound"]')).toBeNull()
    expect(panel()!.querySelector('[aria-label="Decay seconds into next note"]')).toBeTruthy()
    expect(panel()!.querySelector('[aria-label="Phrase-end decay seconds"]')).toBeTruthy()

    store.setSoundEngine('soundfont')
    await w.vm.$nextTick()
    expect(panel()!.querySelector('[aria-label="Attack seconds"]')).toBeNull()
    expect(panel()!.querySelector('[aria-label="Decay seconds into next note"]')).toBeNull()
    expect(panel()!.querySelector('[aria-label="Phrase-end decay seconds"]')).toBeNull()
    expect(panel()!.querySelector('[aria-label="SoundFont piano bank"]')).toBeTruthy()

    store.setSoundEngine('synth')
    await w.vm.$nextTick()
    expect(panel()!.querySelector('[aria-label="Attack seconds"]')).toBeTruthy()
  })

  it('keeps envelope values per engine when switching instruments', async () => {
    const { store } = setup()
    store.setSoundEnvelope({ attackSec: 0.22, decaySec: 0.11, phraseDecaySec: 0.66 })
    store.setSoundEngine('samples')
    store.setSoundEnvelope({ decaySec: 0.18, phraseDecaySec: 0.4 })
    store.setSoundEngine('synth')
    expect(store.current!.soundEnvelope.attackSec).toBe(0.22)
    expect(store.current!.soundEnvelope.decaySec).toBe(0.11)
    store.setSoundEngine('samples')
    expect(store.current!.soundEnvelope.decaySec).toBe(0.18)
    expect(store.current!.soundEnvelopes.synth.attackSec).toBe(0.22)
  })

  it('lists every part plus Sketch, Detected, and Metronome', () => {
    const { store } = setup()
    const names = rows().map((r) => r.querySelector('.name')!.textContent!.trim())
    expect(names).toEqual([
      ...store.current!.parts.map((p) => p.name),
      'Sketch',
      'Detected',
      'Metronome',
    ])
  })

  it('click kit stays on one device, with same-sample and measure/beat volume trims', async () => {
    const { w } = setup()
    const prefs = usePreferencesStore()
    const tabs = Array.from(panel()!.querySelectorAll('[role="tab"]'))
    ;(tabs[1] as HTMLButtonElement).click()
    await w.vm.$nextTick()
    const kit = panel()!.querySelector<HTMLSelectElement>('[aria-label="Click sound kit"]')!
    kit.value = '3000'
    kit.dispatchEvent(new Event('change', { bubbles: true }))
    await w.vm.$nextTick()
    expect(prefs.tagRollMetronomeSound).toBe('3000')

    const same = panel()!.querySelector<HTMLButtonElement>(
      '[role="switch"][aria-label="Same sample for measure and beat clicks"]',
    )!
    same.click()
    await w.vm.$nextTick()
    expect(prefs.tagRollMetronomeSameSample).toBe(true)

    const measureVol = panel()!.querySelector<HTMLInputElement>('[aria-label="Measure click volume"]')!
    measureVol.value = '0.4'
    measureVol.dispatchEvent(new Event('input', { bubbles: true }))
    const beatVol = panel()!.querySelector<HTMLInputElement>('[aria-label="Beat click volume"]')!
    beatVol.value = '0.7'
    beatVol.dispatchEvent(new Event('input', { bubbles: true }))
    await Promise.resolve()
    expect(prefs.tagRollMetronomeMeasureGain).toBeCloseTo(0.4)
    expect(prefs.tagRollMetronomeBeatGain).toBeCloseTo(0.7)
  })

  it('metronome On toggles project.metronomeEnabled', async () => {
    const { store, w } = setup()
    expect(store.current!.metronomeEnabled).toBe(false)
    const power = rowFor('Metronome').querySelector<HTMLButtonElement>('.ms-btn.power')!
    power.click()
    await w.vm.$nextTick()
    expect(store.current!.metronomeEnabled).toBe(true)
  })

  it('lead-in measure switch toggles project.leadInMeasureEnabled', async () => {
    const { store, w } = setup()
    expect(store.current!.leadInMeasureEnabled).toBe(false)
    const leadIn = panel()!.querySelector<HTMLButtonElement>(
      '[role="switch"][aria-label="Lead-in measure"]',
    )!
    leadIn.click()
    await w.vm.$nextTick()
    expect(store.current!.leadInMeasureEnabled).toBe(true)
  })

  it('blow pitch uses switches; Pitch Override appears only after Override Pitch', async () => {
    const { store, w } = setup()
    expect(panel()!.querySelector('[aria-label="Override Pitch"]')).toBeNull()
    expect(panel()!.querySelector('[aria-label="Pitch Override"]')).toBeNull()
    const blow = panel()!.querySelector<HTMLButtonElement>('[role="switch"][aria-label="Blow pitch"]')!
    blow.click()
    await w.vm.$nextTick()
    expect(store.current!.blowPitchEnabled).toBe(true)
    expect(panel()!.querySelector('[aria-label="Pitch Override"]')).toBeNull()

    const override = panel()!.querySelector<HTMLButtonElement>(
      '[role="switch"][aria-label="Override Pitch"]',
    )!
    override.click()
    await w.vm.$nextTick()
    expect(store.current!.blowPitchMidi).not.toBeNull()
    const sel = panel()!.querySelector<HTMLSelectElement>('[aria-label="Pitch Override"]')!
    expect(sel).toBeTruthy()
    sel.value = '55'
    sel.dispatchEvent(new Event('change', { bubbles: true }))
    await w.vm.$nextTick()
    expect(store.current!.blowPitchMidi).toBe(55)
  })

  it('volume sliders reach the overdrive ceiling', () => {
    setup()
    const slider = rowFor('Sketch').querySelector<HTMLInputElement>('input[type="range"]')!
    expect(Number(slider.max)).toBe(TAG_ROLL_VOLUME_MAX)
    expect(TAG_ROLL_VOLUME_MAX).toBeGreaterThan(1)
  })

  it('dragging a volume slider patches the mix without a history entry, clamped to the max', async () => {
    const { store } = setup()
    const part = store.current!.parts[0]!
    const slider = rowFor(part.name).querySelector<HTMLInputElement>('input[type="range"]')!
    await setRange(slider, '1.3')
    expect(mixOf(store, part.id).volume).toBeCloseTo(1.3)
    await setRange(slider, '99')
    expect(mixOf(store, part.id).volume).toBe(TAG_ROLL_VOLUME_MAX)
  })

  it('marks anything above 100% as overdrive in the readout', async () => {
    const { store, w } = setup()
    const part = store.current!.parts[0]!
    const val = () => rowFor(part.name).querySelector('.val')!
    expect(val().classList.contains('od')).toBe(false)
    expect(val().textContent).not.toContain('OD')
    await setRange(rowFor(part.name).querySelector<HTMLInputElement>('input[type="range"]')!, '1.25')
    await w.vm.$nextTick()
    expect(val().classList.contains('od')).toBe(true)
    expect(val().textContent!.replace(/\s+/g, ' ').trim()).toBe('125% OD')
  })

  it('solo unmutes the strip; mute drops the solo', async () => {
    const { store, w } = setup()
    const id = TAG_ROLL_SKETCH_MIX_ID
    const btn = (cls: string) => rowFor('Sketch').querySelector<HTMLButtonElement>(`.ms-btn.${cls}`)!
    store.patchPartMix(id, { mute: true })
    await w.vm.$nextTick()
    btn('solo').click()
    await w.vm.$nextTick()
    expect(mixOf(store, id)).toMatchObject({ solo: true, mute: false })
    btn('mute').click()
    await w.vm.$nextTick()
    expect(mixOf(store, id)).toMatchObject({ solo: false, mute: true })
  })

  it('Clear solos clears every solo', async () => {
    const { store, w } = setup()
    store.patchPartMix(TAG_ROLL_SKETCH_MIX_ID, { solo: true })
    store.patchPartMix(TAG_ROLL_DETECTED_MIX_ID, { solo: true })
    await w.vm.$nextTick()
    const clear = Array.from(panel()!.querySelectorAll('.head button')).find((b) =>
      /Clear solos/.test(b.textContent ?? ''),
    ) as HTMLButtonElement
    clear.click()
    await w.vm.$nextTick()
    expect(store.current!.mix.some((m) => m.solo)).toBe(false)
  })

  it('pan is hidden until a row is expanded, then labelled C / L / R', async () => {
    const { store, w } = setup()
    const part = store.current!.parts[0]!
    const row = () => rowFor(part.name)
    expect(row().querySelectorAll('input[type="range"]')).toHaveLength(1)
    row().querySelector<HTMLButtonElement>('.expand')!.click()
    await w.vm.$nextTick()
    const ranges = row().querySelectorAll<HTMLInputElement>('input[type="range"]')
    expect(ranges).toHaveLength(2)
    await setRange(ranges[1]!, '0')
    await w.vm.$nextTick()
    expect(row().textContent).toMatch(/Pan\s*C$/)
    await setRange(ranges[1]!, '-0.5')
    await w.vm.$nextTick()
    expect(mixOf(store, part.id).pan).toBeCloseTo(-0.5)
    expect(row().textContent).toContain('L50')
    await setRange(ranges[1]!, '0.25')
    await w.vm.$nextTick()
    expect(row().textContent).toContain('R25')
  })

  it('close button emits close', () => {
    const { w } = setup()
    const close = Array.from(panel()!.querySelectorAll('.head button')).find((b) =>
      /✕/.test(b.textContent ?? ''),
    ) as HTMLButtonElement
    close.click()
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('Main Mix fader is a pref (not a project mix row) and Normalize has no control', async () => {
    setup()
    const prefs = usePreferencesStore()
    expect(prefs.tagRollOverallVolume).toBe(1)
    expect(panel()!.querySelector('[aria-label="Normalize mix to 100%"]')).toBeNull()

    const overallSlider = panel()!.querySelector<HTMLInputElement>(
      '.overall input[aria-label="Main Mix volume"]',
    )!
    expect(Number(overallSlider.max)).toBe(TAG_ROLL_VOLUME_MAX)
    overallSlider.value = '0.6'
    overallSlider.dispatchEvent(new Event('input', { bubbles: true }))
    await Promise.resolve()
    expect(prefs.tagRollOverallVolume).toBeCloseTo(0.6)
  })
})
