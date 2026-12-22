/**
 * Start-of-song intros: blow pitch (no metronome), then optional metronome lead-in.
 */
import type { PitchTonePlayer } from '../../audio/pitchTone'
import { firstContentTick, planBlowPitch } from './blowPitch'
import {
  beatsCrossedSigned,
  METRONOME_CLICK_ADVANCE_SEC,
  subdivisionsCrossed,
} from './metronomeBeats'
import { swingUnitTicks } from './swingMap'
import { bpmAtTick, measureTicks, ticksToSecondsAtBpm } from './tempoMap'
import type { TagRollProject } from './types'
import { TAG_ROLL_DEFAULT_BPM, TAG_ROLL_PPQ } from './types'

export type IntroRuntime = {
  gen: () => number
  setRaf: (id: number) => void
}

type MeasureClock = {
  measureSec: number
  measureTicks: number
  startTick: number
  holdSec: number
}

export function shouldLeadInOnPlay(project: TagRollProject, fromTick: number): boolean {
  return !!project.leadInMeasureEnabled && fromTick <= 0
}

export function songStartTickAfterIntro(project: TagRollProject): number {
  return firstContentTick(project)
}

function introMeasureSec(project: TagRollProject, contentStartTick: number): number {
  const mt = measureTicks(project.timeSignature, project.ppq || TAG_ROLL_PPQ)
  const bpm = bpmAtTick(
    Math.max(0, contentStartTick),
    project.tempoMarkers,
    project.expressions,
    project.bpm || TAG_ROLL_DEFAULT_BPM,
  )
  return ticksToSecondsAtBpm(mt, bpm)
}

/** Blow-pitch measure with no metronome clicks. */
export async function runBlowPitchIntro(opts: {
  project: TagRollProject
  tone: PitchTonePlayer
  runtime: IntroRuntime
  onPlayhead: (tick: number) => void
}): Promise<boolean> {
  const plan = planBlowPitch(opts.project)
  if (!plan) return false
  const gen = opts.runtime.gen()
  const voiceKey = 'blow-pitch'
  opts.tone.setVoice({
    ...plan.voice,
    attackSec: plan.attackSec,
    releaseSec: plan.releaseSec,
  })
  // Envelope override fades from silence; pitch-pipe attack otherwise starts at 25%.
  opts.tone.setEnvelope?.({
    attackSec: plan.attackSec,
    decaySec: plan.releaseSec,
    phraseDecaySec: plan.releaseSec,
  })
  await opts.tone.noteOn(plan.noteName, 0, { voiceKey, pan: 0, gain: 1 })
  if (gen !== opts.runtime.gen()) {
    opts.tone.noteOff(voiceKey, false)
    return false
  }
  return waitMeasure({
    clock: {
      measureSec: plan.measureSec,
      measureTicks: plan.measureTicks,
      startTick: plan.pitchStartTick,
      holdSec: plan.holdSec,
    },
    gen,
    runtime: opts.runtime,
    onFrame: (_elapsed, virtual) => {
      if (plan.pitchStartTick >= 0) {
        opts.onPlayhead(Math.min(plan.contentStartTick, Math.round(virtual)))
      }
    },
    onHold: () => opts.tone.noteOff(voiceKey, plan.releaseSec),
    onDone: () => opts.onPlayhead(plan.contentStartTick),
    onCancel: () => opts.tone.noteOff(voiceKey, false),
  })
}

/** One measure of metronome clicks before the song. */
export async function runLeadInMeasure(opts: {
  project: TagRollProject
  runtime: IntroRuntime
  click: (downbeat: boolean) => void
  clicksAudible: boolean
}): Promise<boolean> {
  const p = opts.project
  const contentStartTick = firstContentTick(p)
  const mt = measureTicks(p.timeSignature, p.ppq || TAG_ROLL_PPQ)
  const measureSec = introMeasureSec(p, contentStartTick)
  if (!(measureSec > 0.05)) return false
  const startTick = contentStartTick - mt
  const gen = opts.runtime.gen()
  let prevVirtual = startTick
  if (opts.clicksAudible) opts.click(true)
  const swingOn = !!p.swing?.enabled && (p.swing.amount ?? 0) > 0
  const unit = swingUnitTicks(p.swing?.unit ?? 'eighth', p.timeSignature, p.ppq || TAG_ROLL_PPQ)
  return waitMeasure({
    clock: {
      measureSec,
      measureTicks: mt,
      startTick,
      holdSec: measureSec,
    },
    gen,
    runtime: opts.runtime,
    onFrame: (_elapsed, virtual) => {
      if (!opts.clicksAudible) {
        prevVirtual = virtual
        return
      }
      const clickTo = Math.min(
        virtual + mt * (METRONOME_CLICK_ADVANCE_SEC / measureSec),
        contentStartTick - 1e-4,
      )
      const hits = swingOn
        ? subdivisionsCrossed(prevVirtual, clickTo, unit, p.timeSignature, p.ppq || TAG_ROLL_PPQ)
        : beatsCrossedSigned(prevVirtual, clickTo, p.timeSignature, p.ppq || TAG_ROLL_PPQ)
      for (const h of hits) opts.click(h.downbeat)
      prevVirtual = clickTo
    },
    onHold: () => undefined,
    onDone: () => undefined,
    onCancel: () => undefined,
  })
}

function waitMeasure(opts: {
  clock: MeasureClock
  gen: number
  runtime: IntroRuntime
  onFrame: (elapsed: number, virtual: number) => void
  onHold: () => void
  onDone: () => void
  onCancel: () => void
}): Promise<boolean> {
  const t0 = performance.now()
  let released = false
  return new Promise((resolve) => {
    const tick = () => {
      if (opts.gen !== opts.runtime.gen()) {
        opts.onCancel()
        resolve(false)
        return
      }
      const elapsed = (performance.now() - t0) / 1000
      const frac = Math.min(1, elapsed / opts.clock.measureSec)
      const virtual = opts.clock.startTick + frac * opts.clock.measureTicks
      opts.onFrame(elapsed, virtual)
      if (!released && elapsed >= opts.clock.holdSec) {
        released = true
        opts.onHold()
      }
      if (elapsed >= opts.clock.measureSec) {
        opts.runtime.setRaf(0)
        opts.onDone()
        resolve(true)
        return
      }
      opts.runtime.setRaf(requestAnimationFrame(tick))
    }
    opts.runtime.setRaf(requestAnimationFrame(tick))
  })
}
