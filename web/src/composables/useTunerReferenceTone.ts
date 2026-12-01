/**
 * Reference-tone playback for tuner piano / FFT sine click / region audition.
 * Suppresses live F0 while sounding; separate AudioContext from mic capture.
 */
import { onUnmounted, ref } from 'vue'
import { createInteractiveAudioContext } from '../audio/interactiveAudioContext'
import { createPitchTonePlayer, type PitchTonePlayer } from '../audio/pitchTone'
import {
  beginDetectSuppress,
  createDetectSuppressState,
  endDetectSuppress,
  type DetectSuppressState,
} from '../application/tuner/detectSuppress'
import { synthStackFrame } from '../audio/tuner/synthAudioFrame'

export function useTunerReferenceTone(opts: {
  setSuppressDetection: (on: boolean) => void
}) {
  const sounding = ref(false)
  let player: PitchTonePlayer | null = null
  let suppress: DetectSuppressState = createDetectSuppressState()
  let bufferCtx: AudioContext | null = null
  let bufferSource: AudioBufferSourceNode | null = null
  /** Press-and-hold FFT / stack oscillators (live until {@link stopHzTone}). */
  let holdOscs: OscillatorNode[] = []
  let holdGain: GainNode | null = null

  function ensurePlayer(): PitchTonePlayer {
    if (!player) player = createPitchTonePlayer('synth', { polyphony: true })
    return player
  }

  async function ensureBufferCtx(): Promise<AudioContext> {
    if (bufferCtx && bufferCtx.state !== 'closed') {
      if (bufferCtx.state === 'suspended') await bufferCtx.resume()
      return bufferCtx
    }
    bufferCtx = createInteractiveAudioContext()
    await bufferCtx.resume()
    return bufferCtx
  }

  function markOn(): void {
    suppress = beginDetectSuppress(suppress, 'tone')
    opts.setSuppressDetection(true)
    sounding.value = true
  }

  function markOff(): void {
    suppress = endDetectSuppress(suppress)
    if (!suppress.suppressed) {
      opts.setSuppressDetection(false)
      sounding.value = false
    }
  }

  async function playNote(note: string, detuneCents = 0): Promise<void> {
    const p = ensurePlayer()
    await p.warmUp?.()
    markOn()
    await p.noteOn(note, detuneCents)
  }

  function releaseNote(note: string): void {
    player?.noteOff(note, true)
    if (!player?.activeNotes().length) markOff()
  }

  function stopBufferSource(): void {
    try {
      bufferSource?.stop()
    } catch {
      /* ignore */
    }
    bufferSource = null
  }

  function stopHoldOscs(fadeSec = 0.04): void {
    const g = holdGain
    const oscs = holdOscs
    holdOscs = []
    holdGain = null
    if (!g && !oscs.length) return
    const ctx = g?.context ?? oscs[0]?.context
    const now = ctx?.currentTime ?? 0
    if (g && ctx) {
      try {
        g.gain.cancelScheduledValues(now)
        g.gain.setValueAtTime(g.gain.value, now)
        g.gain.linearRampToValueAtTime(0, now + Math.max(0.01, fadeSec))
      } catch {
        /* ignore */
      }
    }
    const stopAt = now + Math.max(0.01, fadeSec) + 0.01
    for (const osc of oscs) {
      try {
        osc.stop(stopAt)
      } catch {
        /* ignore */
      }
    }
    if (g) {
      window.setTimeout(() => {
        try {
          g.disconnect()
        } catch {
          /* ignore */
        }
      }, Math.ceil((fadeSec + 0.05) * 1000))
    }
  }

  function stopAll(): void {
    stopBufferSource()
    stopHoldOscs(0.02)
    player?.allNotesOff(true)
    suppress = endDetectSuppress(suppress)
    opts.setSuppressDetection(false)
    sounding.value = false
  }

  /**
   * Play a short multi-sine buffer (region audition / FFT peak chord).
   * `durationSec` capped at 3s. Reuses one AudioContext across clicks.
   */
  async function playHzChord(partialsHz: readonly number[], durationSec = 1.2): Promise<void> {
    stopBufferSource()
    stopHoldOscs(0.02)
    player?.allNotesOff(true)
    if (!partialsHz.length) return
    const dur = Math.max(0.2, Math.min(3, durationSec))
    const ctx = await ensureBufferCtx()
    const sr = ctx.sampleRate
    const samples = synthStackFrame(partialsHz, sr, Math.floor(sr * dur), 0.18)
    // Fade out last 40 ms
    const fade = Math.min(samples.length, Math.floor(sr * 0.04))
    for (let i = 0; i < fade; i++) {
      const t = i / fade
      samples[samples.length - 1 - i]! *= t
    }
    const buf = ctx.createBuffer(1, samples.length, sr)
    buf.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.connect(ctx.destination)
    bufferSource = src
    markOn()
    src.onended = () => {
      if (bufferSource === src) bufferSource = null
      markOff()
    }
    src.start()
  }

  /**
   * Sustain sine partials until {@link stopHzTone} (FFT press-and-hold / Hear stack).
   * Replaces any prior hold or one-shot buffer.
   */
  async function startHzTone(partialsHz: readonly number[]): Promise<void> {
    const hz = [...new Set(partialsHz.filter((h) => Number.isFinite(h) && h > 0))].slice(0, 8)
    if (!hz.length) return
    stopBufferSource()
    player?.allNotesOff(true)
    stopHoldOscs(0.02)
    const ctx = await ensureBufferCtx()
    const g = ctx.createGain()
    g.gain.value = Math.min(0.22, 0.14 + 0.02 * hz.length)
    g.connect(ctx.destination)
    const oscs: OscillatorNode[] = []
    for (const f of hz) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = f
      osc.connect(g)
      osc.start()
      oscs.push(osc)
    }
    holdGain = g
    holdOscs = oscs
    markOn()
  }

  /** Retune a single-partial hold (canvas drag). No-op if not holding one osc. */
  function setHzTone(hz: number): void {
    if (!(hz > 0) || !Number.isFinite(hz)) return
    if (holdOscs.length !== 1) return
    const osc = holdOscs[0]!
    const now = osc.context.currentTime
    try {
      osc.frequency.setTargetAtTime(hz, now, 0.015)
    } catch {
      osc.frequency.value = hz
    }
  }

  function stopHzTone(): void {
    if (!holdOscs.length && !holdGain) return
    stopHoldOscs(0.05)
    markOff()
  }

  onUnmounted(() => {
    stopAll()
    player?.dispose()
    player = null
    if (bufferCtx) {
      void bufferCtx.close().catch(() => {})
      bufferCtx = null
    }
  })

  return {
    sounding,
    playNote,
    releaseNote,
    playHzChord,
    startHzTone,
    setHzTone,
    stopHzTone,
    stopAll,
  }
}
