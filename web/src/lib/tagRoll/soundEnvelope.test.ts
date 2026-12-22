import { describe, expect, it } from 'vitest'
import {
  defaultSoundEnvelopes,
  normalizeSoundEnvelope,
  normalizeSoundEnvelopes,
  releaseSecForNoteEnd,
  TAG_ROLL_ATTACK_SEC_MAX,
  TAG_ROLL_DECAY_SEC_MAX,
  TAG_ROLL_DEFAULT_SOUND_ENVELOPE,
  TAG_ROLL_PHRASE_DECAY_SEC_MAX,
  TAG_ROLL_SAMPLE_SOUND_ENVELOPE,
} from './soundEnvelope'

describe('soundEnvelope', () => {
  it('defaults and clamps', () => {
    expect(normalizeSoundEnvelope(undefined)).toEqual(TAG_ROLL_DEFAULT_SOUND_ENVELOPE)
    expect(normalizeSoundEnvelope({ attackSec: 99, decaySec: 0 }).attackSec).toBe(
      TAG_ROLL_ATTACK_SEC_MAX,
    )
    expect(
      normalizeSoundEnvelope({ attackSec: 0.05, decaySec: 0.5, phraseDecaySec: 0.5 }).decaySec,
    ).toBe(TAG_ROLL_DECAY_SEC_MAX)
    expect(
      normalizeSoundEnvelope({ attackSec: 0.05, decaySec: 0.05, phraseDecaySec: 9 }).phraseDecaySec,
    ).toBe(TAG_ROLL_PHRASE_DECAY_SEC_MAX)
  })

  it('migrates legacy single decay into phrase decay', () => {
    const env = normalizeSoundEnvelope({ attackSec: 0.05, decaySec: 0.4 })
    expect(env.decaySec).toBe(TAG_ROLL_DEFAULT_SOUND_ENVELOPE.decaySec)
    expect(env.phraseDecaySec).toBe(0.4)
  })

  it('picks release by phrase-end flag', () => {
    const env = { attackSec: 0.05, decaySec: 0.08, phraseDecaySec: 0.6 }
    expect(releaseSecForNoteEnd(env, false)).toBe(0.08)
    expect(releaseSecForNoteEnd(env, true)).toBe(0.6)
  })

  it('seeds per-engine defaults and copies a legacy envelope onto every engine', () => {
    expect(normalizeSoundEnvelopes(undefined)).toEqual(defaultSoundEnvelopes())
    expect(normalizeSoundEnvelopes(undefined).samples).toEqual(TAG_ROLL_SAMPLE_SOUND_ENVELOPE)
    const legacy = { attackSec: 0.2, decaySec: 0.1, phraseDecaySec: 0.8 }
    const copied = normalizeSoundEnvelopes(undefined, legacy)
    expect(copied.synth).toEqual(legacy)
    expect(copied.samples).toEqual(legacy)
    expect(copied.soundfont).toEqual(legacy)
    const split = normalizeSoundEnvelopes({
      synth: { attackSec: 0.3, decaySec: 0.1, phraseDecaySec: 0.5 },
      samples: { attackSec: 0.05, decaySec: 0.12, phraseDecaySec: 0.4 },
    })
    expect(split.synth.attackSec).toBe(0.3)
    expect(split.samples.decaySec).toBe(0.12)
    expect(split.soundfont).toEqual(TAG_ROLL_DEFAULT_SOUND_ENVELOPE)
  })
})
