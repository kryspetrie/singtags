/**
 * @vitest-environment node
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createChordAudition } from './chordAudition'

function harness(opts?: { transport?: boolean }) {
  const on = new Map<string, () => void>()
  const live = new Set<string>()
  const player = {
    noteOn: vi.fn(async (note: string, _d?: number, mix?: { voiceKey?: string }) => {
      // Resolve later so tests can interleave two Hears.
      await new Promise<void>((resolve) => on.set(mix!.voiceKey!, resolve))
      live.add(mix!.voiceKey!)
      void note
    }),
    noteOff: vi.fn((key: string) => {
      live.delete(key)
    }),
  }
  const silence = vi.fn(() => live.clear())
  const holding: boolean[] = []
  const audition = createChordAudition({
    getPlayer: () => player,
    midiToNote: (m) => `n${m}`,
    silence,
    isTransportPlaying: () => !!opts?.transport,
    onHolding: (v) => holding.push(v),
    stabMs: 100,
  })
  const settle = (prefix: string) => {
    for (const [k, resolve] of [...on]) {
      if (k.startsWith(prefix)) {
        on.delete(k)
        resolve()
      }
    }
  }
  return { audition, player, silence, live, settle, holding }
}

afterEach(() => vi.useRealTimers())

describe('createChordAudition', () => {
  it('cuts the previous sound before playing a new one', async () => {
    const h = harness()
    const first = h.audition.play([60, 64])
    h.settle('chords:1:')
    await first
    const second = h.audition.play([62, 65])
    expect(h.silence).toHaveBeenCalledTimes(2)
    h.settle('chords:2:')
    await second
    expect([...h.live].sort()).toEqual(['chords:2:0', 'chords:2:1'])
  })

  it('a superseded Hear releases only its own voices once its noteOn lands', async () => {
    const h = harness()
    const slow = h.audition.play([60, 64])
    const fast = h.audition.play([62, 65])
    h.settle('chords:2:')
    await fast
    h.settle('chords:1:')
    await slow
    // The newer chord keeps sounding; the stale one never lingers.
    expect([...h.live].sort()).toEqual(['chords:2:0', 'chords:2:1'])
  })

  it('stop() during load releases the held chord instead of sticking', async () => {
    const h = harness()
    const held = h.audition.play([60, 64], true)
    h.audition.stop()
    h.settle('chords:1:')
    await held
    expect(h.live.size).toBe(0)
    expect(h.holding.at(-1)).toBe(false)
  })

  it('a stab releases itself after the stab time, a hold does not', async () => {
    vi.useFakeTimers()
    const h = harness()
    const stab = h.audition.play([60])
    h.settle('chords:1:')
    await stab
    expect(h.live.size).toBe(1)
    vi.advanceTimersByTime(150)
    expect(h.live.size).toBe(0)

    const held = h.audition.play([62], true)
    h.settle('chords:2:')
    await held
    vi.advanceTimersByTime(1000)
    expect(h.live.size).toBe(1)
    expect(h.holding.at(-1)).toBe(true)
  })

  it('an old stab timer never cuts a newer chord', async () => {
    vi.useFakeTimers()
    const h = harness()
    const a = h.audition.play([60])
    h.settle('chords:1:')
    await a
    vi.advanceTimersByTime(50)
    const b = h.audition.play([62])
    h.settle('chords:2:')
    await b
    vi.advanceTimersByTime(60) // old timer would have fired here
    expect([...h.live]).toEqual(['chords:2:0'])
  })

  it('does nothing while the transport is playing', async () => {
    const h = harness({ transport: true })
    await h.audition.play([60])
    expect(h.player.noteOn).not.toHaveBeenCalled()
  })
})
