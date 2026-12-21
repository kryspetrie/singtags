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

// The panel teleports to <body>.
const panel = () => document.body.querySelector('.tr-mix') as HTMLElement | null
const rows = () => Array.from(document.body.querySelectorAll<HTMLElement>('.tr-mix .row'))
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

  it('lists every part plus Sketch and Detected', () => {
    const { store } = setup()
    const names = rows().map((r) => r.querySelector('.name')!.textContent!.trim())
    expect(names).toEqual([...store.current!.parts.map((p) => p.name), 'Sketch', 'Detected'])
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
    const clear = Array.from(document.body.querySelectorAll('.head button')).find((b) =>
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
    const close = Array.from(document.body.querySelectorAll('.head button')).find((b) =>
      /✕/.test(b.textContent ?? ''),
    ) as HTMLButtonElement
    close.click()
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('Normalize switch and Overall Volume fader are prefs (not project mix rows)', async () => {
    setup()
    const prefs = usePreferencesStore()
    expect(prefs.tagRollMixNormalize).toBe(true)
    expect(prefs.tagRollOverallVolume).toBe(1)
    const norm = document.body.querySelector<HTMLButtonElement>(
      '.overall [role="switch"][aria-label="Normalize mix to 100%"]',
    )!
    expect(norm.getAttribute('aria-checked')).toBe('true')
    norm.click()
    expect(prefs.tagRollMixNormalize).toBe(false)

    const overallSlider = document.body.querySelector<HTMLInputElement>(
      '.overall input[aria-label="Overall volume"]',
    )!
    expect(Number(overallSlider.max)).toBe(TAG_ROLL_VOLUME_MAX)
    overallSlider.value = '0.6'
    overallSlider.dispatchEvent(new Event('input', { bubbles: true }))
    await Promise.resolve()
    expect(prefs.tagRollOverallVolume).toBeCloseTo(0.6)
  })
})
