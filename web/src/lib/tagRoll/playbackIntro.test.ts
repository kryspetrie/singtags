/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it, vi } from 'vitest'
import type { PitchTonePlayer } from '../../audio/pitchTone'
import { createEmptyTagRollProject } from './normalize'
import { planBlowPitch } from './blowPitch'
import {
  runBlowPitchIntro,
  shouldLeadInOnPlay,
  songStartTickAfterIntro,
} from './playbackIntro'
import { TAG_ROLL_PPQ } from './types'

describe('playbackIntro', () => {
  it('starts lead-in only from the beginning when enabled', () => {
    const p = createEmptyTagRollProject()
    expect(shouldLeadInOnPlay(p, 0)).toBe(false)
    p.leadInMeasureEnabled = true
    expect(shouldLeadInOnPlay(p, 0)).toBe(true)
    expect(shouldLeadInOnPlay(p, -12)).toBe(true)
    expect(shouldLeadInOnPlay(p, 1)).toBe(false)
  })

  it('plays the song from the first content measure after the intro', () => {
    const p = createEmptyTagRollProject()
    const lead = p.parts[0]!
    p.notes = [
      {
        id: 'n1',
        partId: lead.id,
        midi: 60,
        startTick: TAG_ROLL_PPQ * 4,
        durationTicks: TAG_ROLL_PPQ,
      },
    ]
    expect(songStartTickAfterIntro(p)).toBe(TAG_ROLL_PPQ * 4)
  })

  it('fades blow pitch in from silence and out over the planned release', async () => {
    const p = createEmptyTagRollProject()
    p.blowPitchEnabled = true
    p.bpm = 240
    p.tempoMarkers = [{ id: 't0', tick: 0, bpm: 240 }]
    const lead = p.parts[0]!
    p.notes = [{ id: 'n1', partId: lead.id, midi: 60, startTick: 0, durationTicks: TAG_ROLL_PPQ }]
    const plan = planBlowPitch(p)!
    const setVoice = vi.fn()
    const setEnvelope = vi.fn()
    const noteOn = vi.fn(async () => undefined)
    const noteOff = vi.fn()
    const tone = {
      setVoice,
      setEnvelope,
      noteOn,
      noteOff,
    } as unknown as PitchTonePlayer
    let gen = 1
    let raf = 0
    const done = runBlowPitchIntro({
      project: p,
      tone,
      runtime: {
        gen: () => gen,
        setRaf: (id) => {
          raf = id
        },
      },
      onPlayhead: () => undefined,
    })
    expect(setVoice).toHaveBeenCalledWith(
      expect.objectContaining({ attackSec: plan.attackSec, releaseSec: plan.releaseSec }),
    )
    expect(setEnvelope).toHaveBeenCalledWith({
      attackSec: plan.attackSec,
      decaySec: plan.releaseSec,
      phraseDecaySec: plan.releaseSec,
    })
    expect(noteOn).toHaveBeenCalled()
    await vi.waitFor(() => expect(noteOff).toHaveBeenCalledWith('blow-pitch', plan.releaseSec), {
      timeout: 4000,
    })
    await done
    expect(raf).toBe(0)
    gen += 1
  })
})
