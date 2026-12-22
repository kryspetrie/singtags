/**
 * Tag Studio sound envelope: attack + two note-off decays.
 * - decaySec — release into the next same-part note (legato / abutting)
 * - phraseDecaySec — release when a note ends into silence (phrase end, fermata gap)
 */
import type { PianoSoundEngineId } from '../../audio/pianoSamples'

export type TagRollSoundEnvelope = {
  /** Seconds from silence to full level on note-on. */
  attackSec: number
  /** Seconds to silence when another same-part note follows immediately. */
  decaySec: number
  /** Seconds to silence when the note ends into a gap (phrase end). */
  phraseDecaySec: number
}

/** Per-engine envelopes so switching instruments restores that engine's last values. */
export type TagRollSoundEnvelopes = Record<PianoSoundEngineId, TagRollSoundEnvelope>

export const TAG_ROLL_DEFAULT_SOUND_ENVELOPE: TagRollSoundEnvelope = {
  attackSec: 0.05,
  decaySec: 0.05,
  phraseDecaySec: 0.45,
}

/** Sample piano keeps recorded attack; these are the default note-off fades. */
export const TAG_ROLL_SAMPLE_SOUND_ENVELOPE: TagRollSoundEnvelope = {
  attackSec: 0.05,
  decaySec: 0.04,
  phraseDecaySec: 0.3,
}

export const TAG_ROLL_ATTACK_SEC_MIN = 0.005
export const TAG_ROLL_ATTACK_SEC_MAX = 0.5
export const TAG_ROLL_DECAY_SEC_MIN = 0.005
export const TAG_ROLL_DECAY_SEC_MAX = 0.5
export const TAG_ROLL_PHRASE_DECAY_SEC_MIN = 0.005
export const TAG_ROLL_PHRASE_DECAY_SEC_MAX = 1.5
/** Range input step for attack/decay (5 ms). */
export const TAG_ROLL_ENVELOPE_SEC_STEP = 0.005

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n))
}

export function normalizeSoundEnvelope(raw: unknown): TagRollSoundEnvelope {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const hasPhrase = typeof o.phraseDecaySec === 'number' && Number.isFinite(o.phraseDecaySec)
  const oldDecay =
    typeof o.decaySec === 'number' && Number.isFinite(o.decaySec) ? o.decaySec : null
  return {
    attackSec: clamp(
      Number(o.attackSec) || TAG_ROLL_DEFAULT_SOUND_ENVELOPE.attackSec,
      TAG_ROLL_ATTACK_SEC_MIN,
      TAG_ROLL_ATTACK_SEC_MAX,
    ),
    // Legacy single-decay projects: keep short legato default; map old value → phrase.
    decaySec: clamp(
      hasPhrase
        ? (oldDecay ?? TAG_ROLL_DEFAULT_SOUND_ENVELOPE.decaySec)
        : TAG_ROLL_DEFAULT_SOUND_ENVELOPE.decaySec,
      TAG_ROLL_DECAY_SEC_MIN,
      TAG_ROLL_DECAY_SEC_MAX,
    ),
    phraseDecaySec: clamp(
      hasPhrase
        ? Number(o.phraseDecaySec)
        : (oldDecay ?? TAG_ROLL_DEFAULT_SOUND_ENVELOPE.phraseDecaySec),
      TAG_ROLL_PHRASE_DECAY_SEC_MIN,
      TAG_ROLL_PHRASE_DECAY_SEC_MAX,
    ),
  }
}

/** Release length for a note-off given whether the note ends a phrase (no follower). */
export function releaseSecForNoteEnd(
  env: TagRollSoundEnvelope,
  phraseEnd: boolean,
): number {
  return phraseEnd ? env.phraseDecaySec : env.decaySec
}

export function defaultSoundEnvelopes(): TagRollSoundEnvelopes {
  return {
    synth: { ...TAG_ROLL_DEFAULT_SOUND_ENVELOPE },
    samples: { ...TAG_ROLL_SAMPLE_SOUND_ENVELOPE },
    soundfont: { ...TAG_ROLL_DEFAULT_SOUND_ENVELOPE },
  }
}

export function cloneSoundEnvelopes(src: TagRollSoundEnvelopes): TagRollSoundEnvelopes {
  return {
    synth: { ...src.synth },
    samples: { ...src.samples },
    soundfont: { ...src.soundfont },
  }
}

/**
 * Load per-engine envelopes. Legacy projects with a single `soundEnvelope`
 * copy that envelope onto every engine so existing playback stays the same.
 */
export function normalizeSoundEnvelopes(
  raw: unknown,
  legacy?: unknown,
): TagRollSoundEnvelopes {
  const defaults = defaultSoundEnvelopes()
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null
  const fallback = legacy !== undefined ? normalizeSoundEnvelope(legacy) : null
  const pick = (engine: PianoSoundEngineId): TagRollSoundEnvelope => {
    if (o && o[engine] != null) return normalizeSoundEnvelope(o[engine])
    if (fallback) return { ...fallback }
    return { ...defaults[engine] }
  }
  return {
    synth: pick('synth'),
    samples: pick('samples'),
    soundfont: pick('soundfont'),
  }
}

export function soundEnvelopeForEngine(
  envelopes: TagRollSoundEnvelopes | undefined,
  engine: PianoSoundEngineId,
  fallback?: TagRollSoundEnvelope,
): TagRollSoundEnvelope {
  if (envelopes?.[engine]) return envelopes[engine]
  return fallback ?? TAG_ROLL_DEFAULT_SOUND_ENVELOPE
}
