/**
 * Sound Settings previews: one metronome measure, and an instrument scale.
 */
import { MetronomeClicker } from '../../audio/metronomeClicker'
import { midiToNote } from '../../audio/pianoSamples'
import { createPitchTonePlayer, type PitchTonePlayer } from '../../audio/pitchTone'
import { resolvePitchPipeVoiceById } from '../../audio/pitchPipeVoice'
import {
  beatsCrossed,
  METRONOME_CLICK_ADVANCE_SEC,
  subdivisionsCrossed,
  type MetronomeBeatHit,
} from './metronomeBeats'
import { applyOverallMixGain, mixVolumeToGain } from './mix'
import { wallSecondsAtScoreTick, swingUnitTicks } from './swingMap'
import { measureTicks } from './tempoMap'
import type { TagRollProject, TagRollTimeSignature } from './types'
import { TAG_ROLL_DEFAULT_BPM, TAG_ROLL_PPQ } from './types'

const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11, 12]
const MINOR_STEPS = [0, 2, 3, 5, 7, 8, 10, 12]

export type MetronomePreviewHit = {
  atSec: number
  downbeat: boolean
}

/**
 * Lower the preview by a half octave, then land on the tonic at or below that pitch
 * so the scale stays in the project key.
 */
const PREVIEW_SCALE_SHIFT_SEMITONES = 6

/** Ascending scale in the project key, starting below middle C. */
export function previewScaleMidis(
  tonality: number,
  mode: 'major' | 'minor' = 'major',
): number[] {
  const pc = ((Math.round(tonality) % 12) + 12) % 12
  let tonic = 60 + pc
  if (tonic > 71) tonic -= 12
  const target = tonic - PREVIEW_SCALE_SHIFT_SEMITONES
  tonic = target - ((((target - pc) % 12) + 12) % 12)
  const steps = mode === 'minor' ? MINOR_STEPS : MAJOR_STEPS
  return steps.map((s) => tonic + s)
}

function measureHits(
  ts: TagRollTimeSignature,
  swingOn: boolean,
  unitTicks: number,
  ppq: number,
): MetronomeBeatHit[] {
  const mt = measureTicks(ts, ppq)
  const hits: MetronomeBeatHit[] = [
    { tick: 0, beatIndex: 0, downbeat: true },
  ]
  if (swingOn) {
    hits.push(...subdivisionsCrossed(0, mt - 1, unitTicks, ts, ppq))
  } else {
    hits.push(...beatsCrossed(0, mt - 1, ts, ppq))
  }
  return hits
}

/** Click times for one measure at the project tempo and swing. */
export function metronomePreviewHits(project: TagRollProject): MetronomePreviewHit[] {
  const ppq = project.ppq || TAG_ROLL_PPQ
  const ts = project.timeSignature
  const bpm = project.bpm || TAG_ROLL_DEFAULT_BPM
  const swing = project.swing
  const swingOn = !!swing?.enabled && (swing.amount ?? 0) > 0
  const hits = measureHits(ts, swingOn, swingUnitTicks(swing?.unit ?? 'eighth', ts, ppq), ppq)
  const secondsAtTick = (tick: number) => (tick / ppq) * (60 / bpm)
  return hits.map((h) => ({
    downbeat: h.downbeat,
    atSec: wallSecondsAtScoreTick(h.tick, swing, secondsAtTick, ts, ppq),
  }))
}

export function metronomePreviewMeasureSec(project: TagRollProject): number {
  const ppq = project.ppq || TAG_ROLL_PPQ
  const bpm = project.bpm || TAG_ROLL_DEFAULT_BPM
  return (measureTicks(project.timeSignature, ppq) / ppq) * (60 / bpm)
}

function sleep(ms: number, signal: { cancelled: boolean }): Promise<void> {
  return new Promise((resolve) => {
    const start = Date.now()
    const tick = () => {
      if (signal.cancelled || Date.now() - start >= ms) {
        resolve()
        return
      }
      window.setTimeout(tick, 30)
    }
    tick()
  })
}

export type MetronomePreviewPrefs = {
  soundId: string
  sameSample: boolean
  measureGain: number
  beatGain: number
  volume: number
  overallVolume: number
}

/** Play one measure of the current click kit. */
export async function playMetronomeMeasurePreview(
  project: TagRollProject,
  prefs: MetronomePreviewPrefs,
  signal: { cancelled: boolean },
): Promise<void> {
  const clicker = new MetronomeClicker(prefs.soundId)
  clicker.setSoundId(prefs.soundId)
  clicker.setSameSample(prefs.sameSample)
  clicker.setAccentGains(prefs.measureGain, prefs.beatGain)
  clicker.setGain(applyOverallMixGain(mixVolumeToGain(prefs.volume), prefs.overallVolume))
  clicker.setEnabled(true)
  try {
    await clicker.ensureLoaded()
    const hits = metronomePreviewHits(project)
    const t0 = performance.now()
    for (const hit of hits) {
      if (signal.cancelled) return
      const wait = Math.max(0, hit.atSec - METRONOME_CLICK_ADVANCE_SEC) * 1000 - (performance.now() - t0)
      if (wait > 0) await sleep(wait, signal)
      if (signal.cancelled) return
      void clicker.click(hit.downbeat)
    }
    const tail = metronomePreviewMeasureSec(project) * 1000 - (performance.now() - t0)
    if (tail > 0) await sleep(tail, signal)
  } finally {
    clicker.dispose()
  }
}

function playerKey(project: TagRollProject): string {
  return [
    project.soundEngine,
    project.soundfontId ?? '',
    project.soundfontPatch ? JSON.stringify(project.soundfontPatch) : '',
  ].join('|')
}

export type InstrumentPreviewHandle = {
  playScale: (project: TagRollProject, signal: { cancelled: boolean }) => Promise<void>
  stop: () => void
  dispose: () => void
}

/** Dedicated player so Sound Settings preview does not steal transport voices. */
export function createInstrumentPreviewHandle(): InstrumentPreviewHandle {
  let player: PitchTonePlayer | null = null
  let key = ''

  function ensure(project: TagRollProject): PitchTonePlayer {
    const next = playerKey(project)
    if (!player || key !== next) {
      player?.dispose()
      player = createPitchTonePlayer(project.soundEngine, {
        polyphony: true,
        soundfontId: project.soundfontId,
        soundfontPatch: project.soundfontPatch,
      })
      key = next
    }
    if (project.soundEngine === 'synth') {
      player.setVoice(resolvePitchPipeVoiceById(project.pitchPipeSoundId))
    }
    if (project.soundEngine === 'soundfont' && project.soundfontPatch) {
      player.setSoundfontPatch?.(project.soundfontPatch)
    }
    player.setEnvelope?.(project.soundEnvelope)
    return player
  }

  return {
    async playScale(project, signal) {
      const tone = ensure(project)
      await tone.warmUp?.()
      if (signal.cancelled) return
      tone.allNotesOff(false)
      const bpm = project.bpm || TAG_ROLL_DEFAULT_BPM
      const stepMs = (60 / bpm) * 1000 * 0.5
      const midis = previewScaleMidis(project.tonality, project.tonalityMode ?? 'major')
      for (let i = 0; i < midis.length; i++) {
        if (signal.cancelled) return
        const name = midiToNote(midis[i]!)
        const voiceKey = `preview-scale-${i}`
        await tone.noteOn(name, 0, { voiceKey, gain: 0.85 })
        if (signal.cancelled) return
        await sleep(stepMs * 0.82, signal)
        if (signal.cancelled) return
        tone.noteOff(voiceKey, true)
        await sleep(stepMs * 0.18, signal)
      }
      if (!signal.cancelled) tone.allNotesOff(true)
    },
    stop() {
      player?.allNotesOff(true)
    },
    dispose() {
      player?.dispose()
      player = null
      key = ''
    },
  }
}
