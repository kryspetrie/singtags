/**
 * One-at-a-time chord audition for the Chords dock.
 *
 * Every Hear (chord chip, inversion, Coach candidate, Sketch stab, alternates)
 * goes through {@link ChordAudition.play}: it cuts whatever is sounding, plays
 * the new notes under unique voice keys, and — because `noteOn` is async —
 * makes sure a Hear that was superseded (or released) while loading releases
 * only its own voices instead of leaving them hanging or cutting the newer one.
 */
export type ChordAuditionPlayer = {
  noteOn(note: string, detuneCents?: number, mix?: { voiceKey?: string }): Promise<void>
  noteOff(noteOrKey: string, fade?: boolean | number): void
}

export type ChordAudition = {
  /** Cut anything sounding and play `midis` (stab, or held until {@link stop}). */
  play(midis: readonly number[], hold?: boolean): Promise<void>
  /** Release everything (also invalidates an in-flight `play`). */
  stop(): void
}

export function createChordAudition(opts: {
  getPlayer: () => ChordAuditionPlayer
  midiToNote: (midi: number) => string
  /** Cut every sounding voice on the shared player (no-op while transport plays). */
  silence: () => void
  isTransportPlaying: () => boolean
  /** Held-note state for UI (true once a hold is sounding). */
  onHolding?: (on: boolean) => void
  stabMs?: number
}): ChordAudition {
  let gen = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  const stabMs = opts.stabMs ?? 700

  function clearTimer(): void {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }

  async function play(midis: readonly number[], hold = false): Promise<void> {
    if (opts.isTransportPlaying()) return
    clearTimer()
    if (!hold) opts.onHolding?.(false)
    opts.silence()
    const mine = ++gen
    const player = opts.getPlayer()
    const keys = midis.map((_, i) => `chords:${mine}:${i}`)
    const release = (): void => {
      for (const key of keys) player.noteOff(key, true)
    }
    await Promise.all(
      midis.map((m, i) => player.noteOn(opts.midiToNote(m), 0, { voiceKey: keys[i]! })),
    )
    // Superseded or released (pointerup / newer Hear) while noteOn was awaiting.
    if (mine !== gen) {
      release()
      return
    }
    if (hold) {
      opts.onHolding?.(true)
      return
    }
    timer = setTimeout(() => {
      timer = null
      if (mine === gen) release()
    }, stabMs)
  }

  function stop(): void {
    gen += 1
    clearTimer()
    opts.onHolding?.(false)
    opts.silence()
  }

  return { play, stop }
}
