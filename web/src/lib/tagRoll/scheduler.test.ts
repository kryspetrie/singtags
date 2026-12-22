import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTagRollScheduler } from './scheduler'
import {
  TAG_ROLL_CHORD_VOICE_PAD,
  TAG_ROLL_DETECTED_MIX_ID,
  TAG_ROLL_SKETCH_MIX_ID,
  TAG_ROLL_VOLUME_GAIN_CEILING,
} from './mix'
import { TAG_ROLL_PPQ } from './types'

function fakePlayer() {
  return {
    noteOn: vi.fn(async () => undefined),
    noteOff: vi.fn(),
  }
}

describe('createTagRollScheduler', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  function installClock() {
    let now = 0
    let rafCb: FrameRequestCallback | null = null
    vi.stubGlobal('performance', { now: () => now })
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafCb = cb
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', () => {
      rafCb = null
    })
    return {
      setNow: (t: number) => {
        now = t
      },
      tick: () => {
        rafCb?.(now)
      },
      get now() {
        return now
      },
    }
  }

  it('advances playhead and ends at length', () => {
    const clock = installClock()
    const playheads: number[] = []
    let ended = false
    const sched = createTagRollScheduler({
      getNotes: () => [
        {
          id: 'n1',
          partId: 'p',
          midi: 60,
          startTick: 0,
          durationTicks: TAG_ROLL_PPQ * 2,
        },
      ],
      getBpm: () => 120,
      getLengthTicks: () => TAG_ROLL_PPQ * 2,
      player: fakePlayer() as never,
      onPlayhead: (t) => playheads.push(t),
      onEnded: () => {
        ended = true
      },
    })

    sched.play(0)
    expect(sched.isPlaying()).toBe(true)
    // 120 BPM → 960 ticks/sec; 1s reaches length 960.
    clock.setNow(1000)
    clock.tick()
    expect(ended).toBe(true)
    expect(sched.isPlaying()).toBe(false)
    expect(playheads.at(-1)).toBe(TAG_ROLL_PPQ * 2)
    sched.dispose()
  })

  it('stops at the end of the last note before project length', () => {
    const clock = installClock()
    let ended = false
    const sched = createTagRollScheduler({
      getNotes: () => [
        {
          id: 'n1',
          partId: 'p',
          midi: 60,
          startTick: 0,
          durationTicks: TAG_ROLL_PPQ,
        },
      ],
      getBpm: () => 120,
      getLengthTicks: () => TAG_ROLL_PPQ * 16,
      player: fakePlayer() as never,
      onPlayhead: () => undefined,
      onEnded: () => {
        ended = true
      },
    })

    sched.play(0)
    // Last note ends at 480 ticks; 120 BPM → 960 ticks/sec → 0.5s.
    clock.setNow(500)
    clock.tick()
    expect(ended).toBe(true)
    expect(sched.isPlaying()).toBe(false)
    expect(sched.getPlayheadTick()).toBe(TAG_ROLL_PPQ)
    sched.dispose()
  })

  it('fires metronome clicks 20ms before the beat and does not repeat them', () => {
    const clock = installClock()
    const hits: number[] = []
    const sched = createTagRollScheduler({
      getNotes: () => [
        {
          id: 'n1',
          partId: 'p',
          midi: 60,
          startTick: 0,
          durationTicks: TAG_ROLL_PPQ * 4,
        },
      ],
      getBpm: () => 120,
      getLengthTicks: () => TAG_ROLL_PPQ * 4,
      getMetronomeEnabled: () => true,
      onMetronomeBeat: (hit) => hits.push(hit.tick),
      player: fakePlayer() as never,
      onPlayhead: () => undefined,
    })

    sched.play(0)
    expect(hits).toEqual([0])

    // 120 BPM → 960 ticks/sec. Beat 480 is at 500ms; 20ms early is 480ms.
    clock.setNow(470)
    clock.tick()
    expect(hits).toEqual([0])

    clock.setNow(481)
    clock.tick()
    expect(hits).toEqual([0, TAG_ROLL_PPQ])

    clock.setNow(510)
    clock.tick()
    expect(hits).toEqual([0, TAG_ROLL_PPQ])
    sched.dispose()
  })

  it('stop can reset playhead to zero', () => {
    vi.stubGlobal('requestAnimationFrame', () => 1)
    vi.stubGlobal('cancelAnimationFrame', () => undefined)
    const playheads: number[] = []
    const sched = createTagRollScheduler({
      getNotes: () => [],
      getBpm: () => 120,
      getLengthTicks: () => TAG_ROLL_PPQ * 4,
      player: fakePlayer() as never,
      onPlayhead: (t) => playheads.push(t),
    })
    sched.play(TAG_ROLL_PPQ)
    sched.stop({ resetPlayhead: true })
    expect(sched.getPlayheadTick()).toBe(0)
    expect(playheads.at(-1)).toBe(0)
  })

  it('holds after the note finishes, then gaps — no mid-note chop/resume', () => {
    const clock = installClock()
    const player = fakePlayer()
    const holdTicks = TAG_ROLL_PPQ // 1 beat at 120bpm = 0.5s
    const gapTicks = TAG_ROLL_PPQ / 2 // 0.25s
    const noteDur = TAG_ROLL_PPQ // 0.5s written
    const sched = createTagRollScheduler({
      getNotes: () => [
        {
          id: 'n1',
          partId: 'p',
          midi: 60,
          startTick: 0,
          durationTicks: noteDur,
        },
      ],
      getBpm: () => 120,
      getExpressions: () => [
        {
          id: 'f0',
          kind: 'fermata',
          tick: 0,
          holdTicks,
          gapTicks,
        },
      ],
      getLengthTicks: () => TAG_ROLL_PPQ * 8,
      player: player as never,
      onPlayhead: () => undefined,
    })

    sched.play(0)
    // Fermata waits until the note ends — not an immediate hold at onset.
    expect(sched.getPlayheadTick()).toBe(0)
    expect(player.noteOn).toHaveBeenCalled()
    expect(player.noteOn.mock.calls.length).toBe(1)

    // Mid-note: still advancing, still one attack
    clock.setNow(200)
    clock.tick()
    expect(sched.getPlayheadTick()).toBeGreaterThan(0)
    expect(sched.getPlayheadTick()).toBeLessThan(noteDur)
    expect(player.noteOff).not.toHaveBeenCalled()

    // At written end (~500ms): enter hold, sustain (no noteOff yet)
    clock.setNow(520)
    clock.tick()
    expect(Math.floor(sched.getPlayheadTick())).toBe(noteDur)
    expect(player.noteOff).not.toHaveBeenCalled()

    // After hold (0.5s written + 0.5s hold ≈ 1000ms): gap silences
    clock.setNow(1100)
    clock.tick()
    expect(player.noteOff).toHaveBeenCalled()

    // After gap: continue past the note — do not re-attack the same note
    const offs = player.noteOff.mock.calls.length
    const ons = player.noteOn.mock.calls.length
    clock.setNow(1400)
    clock.tick()
    expect(sched.getPlayheadTick()).toBeGreaterThan(noteDur)
    expect(player.noteOn.mock.calls.length).toBe(ons)
    expect(player.noteOff.mock.calls.length).toBeGreaterThanOrEqual(offs)

    sched.dispose()
  })

  it('does not re-attack a finished fermata note across the gap', () => {
    const clock = installClock()
    const player = fakePlayer()
    const sched = createTagRollScheduler({
      getNotes: () => [
        {
          id: 'n1',
          partId: 'p',
          midi: 60,
          startTick: 0,
          durationTicks: TAG_ROLL_PPQ,
        },
      ],
      getBpm: () => 120,
      getExpressions: () => [
        {
          id: 'f1',
          kind: 'fermata',
          tick: 0,
          holdTicks: TAG_ROLL_PPQ / 4,
          gapTicks: TAG_ROLL_PPQ / 4,
        },
      ],
      getLengthTicks: () => TAG_ROLL_PPQ * 8,
      player: player as never,
      onPlayhead: () => undefined,
    })

    sched.play(0)
    clock.setNow(50)
    clock.tick()
    clock.setNow(600) // past written end + hold
    clock.tick()
    clock.setNow(800) // past gap
    clock.tick()
    clock.setNow(900)
    clock.tick()
    // Single attack for the fermata note — never resume-chop it
    expect(player.noteOn.mock.calls.length).toBe(1)
    sched.dispose()
  })

  it('advances slower during a rit than at constant start tempo', () => {
    const clock = installClock()
    const rit = [
      {
        id: 'r1',
        kind: 'rit' as const,
        startTick: 0,
        endTick: TAG_ROLL_PPQ * 16,
        startBpm: 120,
        endBpm: 40,
      },
    ]
    const sustain = [
      {
        id: 'n1',
        partId: 'p',
        midi: 60,
        startTick: 0,
        durationTicks: TAG_ROLL_PPQ * 64,
      },
    ]
    const sched = createTagRollScheduler({
      getNotes: () => sustain,
      getBpm: () => 120,
      getTempoMarkers: () => [{ id: 't0', tick: 0, bpm: 120 }],
      getExpressions: () => rit,
      getLengthTicks: () => TAG_ROLL_PPQ * 64,
      player: fakePlayer() as never,
      onPlayhead: () => undefined,
    })

    sched.play(0)
    // Multiple frames so playhead enters the slowing region (not just t=0 rate).
    for (let t = 100; t <= 1000; t += 100) {
      clock.setNow(t)
      clock.tick()
    }
    const withRit = sched.getPlayheadTick()
    sched.dispose()

    const clock2 = installClock()
    const sched2 = createTagRollScheduler({
      getNotes: () => sustain,
      getBpm: () => 120,
      getTempoMarkers: () => [{ id: 't0', tick: 0, bpm: 120 }],
      getExpressions: () => [],
      getLengthTicks: () => TAG_ROLL_PPQ * 64,
      player: fakePlayer() as never,
      onPlayhead: () => undefined,
    })
    sched2.play(0)
    for (let t = 100; t <= 1000; t += 100) {
      clock2.setNow(t)
      clock2.tick()
    }
    const constant = sched2.getPlayheadTick()
    sched2.dispose()

    expect(withRit).toBeLessThan(constant)
  })

  it('skips only fermatas strictly before fromTick', () => {
    const clock = installClock()
    const player = fakePlayer()
    const sched = createTagRollScheduler({
      getNotes: () => [],
      getBpm: () => 120,
      getExpressions: () => [
        { id: 'f0', kind: 'fermata', tick: 0, holdTicks: TAG_ROLL_PPQ, gapTicks: 0 },
        { id: 'f1', kind: 'fermata', tick: TAG_ROLL_PPQ, holdTicks: TAG_ROLL_PPQ, gapTicks: 0 },
      ],
      getLengthTicks: () => TAG_ROLL_PPQ * 8,
      player: player as never,
      onPlayhead: () => undefined,
    })

    sched.play(TAG_ROLL_PPQ)
    expect(Math.floor(sched.getPlayheadTick())).toBe(TAG_ROLL_PPQ)
    clock.setNow(10)
    clock.tick()
    expect(Math.floor(sched.getPlayheadTick())).toBe(TAG_ROLL_PPQ)
    sched.dispose()
  })

  it('lookahead arms upcoming notes before they are due', () => {
    const clock = installClock()
    const player = fakePlayer()
    const sched = createTagRollScheduler({
      getNotes: () => [
        {
          id: 'n1',
          partId: 'p',
          midi: 60,
          startTick: TAG_ROLL_PPQ,
          durationTicks: TAG_ROLL_PPQ,
        },
      ],
      getBpm: () => 120,
      getLengthTicks: () => TAG_ROLL_PPQ * 8,
      player: player as never,
      onPlayhead: () => undefined,
    })
    sched.play(0)
    clock.setNow(400)
    clock.tick()
    expect(player.noteOn).not.toHaveBeenCalled()
    clock.setNow(450)
    clock.tick()
    expect(player.noteOn).toHaveBeenCalled()
    sched.dispose()
  })

  it('skips muted parts and applies pan/gain opts', () => {
    const clock = installClock()
    const player = fakePlayer()
    const sched = createTagRollScheduler({
      getNotes: () => [
        {
          id: 'lead',
          partId: 'lead',
          midi: 60,
          startTick: 0,
          durationTicks: TAG_ROLL_PPQ * 2,
        },
        {
          id: 'bass',
          partId: 'bass',
          midi: 48,
          startTick: 0,
          durationTicks: TAG_ROLL_PPQ * 2,
        },
      ],
      getBpm: () => 120,
      getLengthTicks: () => TAG_ROLL_PPQ * 8,
      getMix: () => [
        { partId: 'lead', volume: 1, pan: -0.2, mute: false, solo: false },
        { partId: 'bass', volume: 0.5, pan: 0.2, mute: true, solo: false },
      ],
      player: player as never,
      onPlayhead: () => undefined,
    })
    sched.play(0)
    clock.setNow(20)
    clock.tick()
    expect(player.noteOn).toHaveBeenCalledTimes(1)
    expect(player.noteOn.mock.calls[0]![0]).toBe('C4')
    expect(player.noteOn.mock.calls[0]![2]).toMatchObject({
      voiceKey: 'part:lead',
      gain: 1,
      pan: -0.2,
    })
    sched.dispose()
  })

  it('starts a note after unmute mid-play (does not permanently schedule silence)', () => {
    const clock = installClock()
    const player = fakePlayer()
    let leadMute = true
    const sched = createTagRollScheduler({
      getNotes: () => [
        {
          id: 'lead',
          partId: 'lead',
          midi: 60,
          startTick: 0,
          durationTicks: TAG_ROLL_PPQ * 4,
        },
      ],
      getBpm: () => 120,
      getLengthTicks: () => TAG_ROLL_PPQ * 8,
      getMix: () => [
        { partId: 'lead', volume: 1, pan: 0, mute: leadMute, solo: false },
      ],
      player: player as never,
      onPlayhead: () => undefined,
    })
    sched.play(0)
    clock.setNow(20)
    clock.tick()
    expect(player.noteOn).not.toHaveBeenCalled()
    leadMute = false
    clock.setNow(40)
    clock.tick()
    expect(player.noteOn).toHaveBeenCalled()
    sched.dispose()
  })

  it('glides on same-part overlap instead of a second attack', () => {
    const clock = installClock()
    const player = {
      noteOn: vi.fn(async () => undefined),
      noteOff: vi.fn(),
      glideTo: vi.fn(),
    }
    const sched = createTagRollScheduler({
      getNotes: () => [
        {
          id: 'a',
          partId: 'p',
          midi: 60,
          startTick: 0,
          durationTicks: TAG_ROLL_PPQ * 2,
        },
        {
          id: 'b',
          partId: 'p',
          midi: 64,
          startTick: TAG_ROLL_PPQ,
          durationTicks: TAG_ROLL_PPQ * 2,
        },
      ],
      getBpm: () => 120,
      getLengthTicks: () => TAG_ROLL_PPQ * 8,
      player: player as never,
      onPlayhead: () => undefined,
    })

    sched.play(0)
    clock.setNow(10)
    clock.tick()
    expect(player.noteOn).toHaveBeenCalledTimes(1)
    clock.setNow(520)
    clock.tick()
    expect(player.glideTo).toHaveBeenCalled()
    expect(player.noteOn.mock.calls.length).toBe(1)
    sched.dispose()
  })

  it('applies phrase decay when a note ends into silence, legato decay when abutting', () => {
    const clock = installClock()
    const player = fakePlayer()
    const sched = createTagRollScheduler({
      getNotes: () => [
        {
          id: 'a',
          partId: 'p',
          midi: 60,
          startTick: 0,
          durationTicks: TAG_ROLL_PPQ,
        },
        {
          id: 'b',
          partId: 'p',
          midi: 64,
          startTick: TAG_ROLL_PPQ,
          durationTicks: TAG_ROLL_PPQ,
        },
        {
          id: 'c',
          partId: 'p',
          midi: 67,
          startTick: TAG_ROLL_PPQ * 3,
          durationTicks: TAG_ROLL_PPQ,
        },
      ],
      getBpm: () => 120,
      getLengthTicks: () => TAG_ROLL_PPQ * 16,
      getSoundEnvelope: () => ({
        attackSec: 0.05,
        decaySec: 0.08,
        phraseDecaySec: 0.55,
      }),
      player: player as never,
      onPlayhead: () => undefined,
    })

    sched.play(0)
    clock.setNow(10)
    clock.tick()
    expect(player.noteOn).toHaveBeenCalled()

    // Past a→b abut: legato (primary) decay.
    clock.setNow(520)
    clock.tick()
    const legatoOff = player.noteOff.mock.calls.find((c) => c[1] === 0.08)
    expect(legatoOff).toBeTruthy()

    // Past b into gap before c: phrase decay.
    clock.setNow(1020)
    clock.tick()
    const phraseOff = player.noteOff.mock.calls.find((c) => c[1] === 0.55)
    expect(phraseOff).toBeTruthy()
    sched.dispose()
  })

  it('stops at untilTick and fires onEnded', () => {
    const clock = installClock()
    let ended = false
    const playheads: number[] = []
    const sched = createTagRollScheduler({
      getNotes: () => [
        {
          id: 'n1',
          partId: 'p',
          midi: 60,
          startTick: 0,
          durationTicks: TAG_ROLL_PPQ * 4,
        },
      ],
      getBpm: () => 120,
      getLengthTicks: () => TAG_ROLL_PPQ * 8,
      player: fakePlayer() as never,
      onPlayhead: (t) => playheads.push(t),
      onEnded: () => {
        ended = true
      },
    })

    const until = TAG_ROLL_PPQ // 480
    sched.play(0, { untilTick: until })
    // 120 BPM → 960 ticks/sec; 0.5s → 480 ticks.
    clock.setNow(500)
    clock.tick()
    expect(ended).toBe(true)
    expect(sched.isPlaying()).toBe(false)
    expect(playheads.at(-1)).toBe(until)
    sched.dispose()
  })

  describe('mixer gain reaching the player', () => {
    function playOnce(
      volume: number,
      extra: Partial<Parameters<typeof createTagRollScheduler>[0]> = {},
      mixOverride?: Parameters<typeof createTagRollScheduler>[0]['getMix'],
    ) {
      const clock = installClock()
      const player = fakePlayer()
      const sched = createTagRollScheduler({
        getNotes: () => [
          { id: 'n', partId: 'lead', midi: 60, startTick: 0, durationTicks: TAG_ROLL_PPQ * 2 },
        ],
        getBpm: () => 120,
        getLengthTicks: () => TAG_ROLL_PPQ * 8,
        getMix:
          mixOverride ??
          (() => [{ partId: 'lead', volume, pan: 0, mute: false, solo: false }]),
        player: player as never,
        onPlayhead: () => undefined,
        ...extra,
      })
      sched.play(0)
      clock.setNow(20)
      clock.tick()
      sched.dispose()
      return player
    }

    it('part notes: fader values go through the soft-knee, not straight to gain', () => {
      const gains = [0.5, 1, 1.5, 2].map(
        (v) => (playOnce(v).noteOn.mock.calls[0]![2] as { gain: number }).gain,
      )
      expect(gains[0]).toBeCloseTo(0.5)
      expect(gains[1]).toBe(1)
      expect(gains[2]).toBeGreaterThan(1)
      expect(gains[2]).toBeLessThan(1.5) // compressed, not linear
      expect(gains[3]).toBeCloseTo(TAG_ROLL_VOLUME_GAIN_CEILING)
      expect([...gains].sort((a, b) => a - b)).toEqual(gains) // monotonic
    })

    it('Sketch chord notes use the padded chord-layer gain (no stray 0.55 multiplier)', () => {
      const sketchMix = { partId: TAG_ROLL_SKETCH_MIX_ID, volume: 1, pan: 0, mute: false, solo: false }
      const player = playOnce(1, {
        getHarmonySketch: () => [
          { id: 'c', startTick: 0, endTick: TAG_ROLL_PPQ * 4, rootPc: 0, quality: 'major', locked: true },
        ],
      }, () => [
        { partId: 'lead', volume: 1, pan: 0, mute: false, solo: false },
        sketchMix,
      ])
      const chord = player.noteOn.mock.calls
        .map((c) => c[2] as { voiceKey: string; gain: number })
        .filter((o) => o.voiceKey.startsWith('hs:'))
      expect(chord).toHaveLength(4)
      for (const o of chord) expect(o.gain).toBeCloseTo(TAG_ROLL_CHORD_VOICE_PAD)
    })

    it('normalize + overall volume scale part gains without rewriting the faders', () => {
      const clock = installClock()
      const player = fakePlayer()
      const sched = createTagRollScheduler({
        getNotes: () => [
          { id: 't', partId: 'tenor', midi: 67, startTick: 0, durationTicks: TAG_ROLL_PPQ * 2 },
          { id: 'l', partId: 'lead', midi: 60, startTick: 0, durationTicks: TAG_ROLL_PPQ * 2 },
        ],
        getBpm: () => 120,
        getLengthTicks: () => TAG_ROLL_PPQ * 8,
        getMix: () => [
          { partId: 'tenor', volume: 0.5, pan: 0, mute: false, solo: false },
          { partId: 'lead', volume: 1, pan: 0, mute: false, solo: false },
        ],
        getMixGainOpts: () => ({ normalize: true, overall: 0.5 }),
        player: player as never,
        onPlayhead: () => undefined,
      })
      sched.play(0)
      clock.setNow(20)
      clock.tick()
      const byPart = Object.fromEntries(
        player.noteOn.mock.calls.map((c) => [
          (c[2] as { voiceKey: string }).voiceKey,
          (c[2] as { gain: number }).gain,
        ]),
      )
      expect(byPart['part:lead']).toBeCloseTo(0.5) // 1.0 after normalize × overall 0.5
      expect(byPart['part:tenor']).toBeCloseTo(0.25) // 0.5 after normalize × overall 0.5
      sched.dispose()
    })

    it('Detected chord notes follow the Detected fader, silent while muted', () => {
      const detected = (mute: boolean, volume: number) =>
        playOnce(1, {
          getDetectedSpans: () => [
            { id: 'd', startTick: 0, endTick: TAG_ROLL_PPQ * 4, rootPc: 7, quality: 'seventh' },
          ],
        }, () => [
          { partId: 'lead', volume: 1, pan: 0, mute: false, solo: false },
          { partId: TAG_ROLL_DETECTED_MIX_ID, volume, pan: 0, mute, solo: false },
        ]).noteOn.mock.calls
          .map((c) => c[2] as { voiceKey: string; gain: number })
          .filter((o) => o.voiceKey.startsWith('hd:'))
      expect(detected(true, 1)).toHaveLength(0)
      const quiet = detected(false, 0.5)
      const loud = detected(false, 2)
      expect(quiet).toHaveLength(4)
      expect(loud[0]!.gain).toBeGreaterThan(quiet[0]!.gain)
      expect(loud[0]!.gain).toBeCloseTo(TAG_ROLL_VOLUME_GAIN_CEILING * TAG_ROLL_CHORD_VOICE_PAD)
    })
  })
})
