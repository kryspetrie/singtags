/**
 * Tag Studio part mix defaults and audible-gate helpers.
 * Pan −1 = full L, +1 = full R (equal-power when rendered).
 */
import type { TagRollPart, TagRollPartMix } from './types'

/** Virtual mix channel for locked Sketch / harmony-sketch block chords. */
export const TAG_ROLL_SKETCH_MIX_ID = 'mix:harmony-sketch'
/** Virtual mix channel for Detected-lane hole fills (defaults muted). */
export const TAG_ROLL_DETECTED_MIX_ID = 'mix:harmony-detected'
/** Virtual mix channel for metronome clicks (always listed in Sound Settings). */
export const TAG_ROLL_METRONOME_MIX_ID = 'mix:metronome'

/** User-requested defaults: T 60%L, Lead 20%L, Bass 20%R, Bari 60%R. */
export const TAG_ROLL_DEFAULT_PAN: Record<string, number> = {
  tenor: -0.6,
  lead: -0.2,
  bass: 0.2,
  bari: 0.6,
  baritone: 0.6,
}

/** Fader range: 0…max. 1 = unity; above unity is soft-knee overdrive. */
export const TAG_ROLL_VOLUME_MAX = 2
/** Soft-limited peak linear gain when the fader is at {@link TAG_ROLL_VOLUME_MAX}. */
export const TAG_ROLL_VOLUME_GAIN_CEILING = 1.4

export const TAG_ROLL_DEFAULT_VOLUME = 1
export const TAG_ROLL_LEAD_VOLUME = 1
export const TAG_ROLL_SKETCH_VOLUME = 1
export const TAG_ROLL_DETECTED_VOLUME = 0.9
/**
 * Per-voice pad for Sketch/Detected chord stacks (4 notes). Mild headroom so a
 * full chord sits near a hot part, not 4× louder — without the old ~half-gain pad.
 */
export const TAG_ROLL_CHORD_VOICE_PAD = 0.88

export function defaultPanForPartName(name: string): number {
  return TAG_ROLL_DEFAULT_PAN[name.trim().toLowerCase()] ?? 0
}

export function defaultVolumeForPartName(name: string): number {
  return name.trim().toLowerCase() === 'lead' ? TAG_ROLL_LEAD_VOLUME : TAG_ROLL_DEFAULT_VOLUME
}

/**
 * Map a mixer fader value to linear playback gain.
 * 0…1 is linear (unity at 100%). Above 100% soft-knees toward
 * {@link TAG_ROLL_VOLUME_GAIN_CEILING} so overdrive gets louder without a hard clip.
 */
export function mixVolumeToGain(volume: number): number {
  const v = clamp(volume, 0, TAG_ROLL_VOLUME_MAX)
  if (v <= 1) return v
  const t = (v - 1) / (TAG_ROLL_VOLUME_MAX - 1)
  // Ease-out: early overdrive still moves; top of the throw compresses.
  const shaped = 1 - (1 - t) * (1 - t)
  return 1 + (TAG_ROLL_VOLUME_GAIN_CEILING - 1) * shaped
}

/** Per-voice gain for a Sketch/Detected chord layer at the strip's fader value. */
export function chordLayerVoiceGain(mixVolume: number): number {
  return mixVolumeToGain(mixVolume) * TAG_ROLL_CHORD_VOICE_PAD
}

export function defaultMixForPart(part: Pick<TagRollPart, 'id' | 'name'>): TagRollPartMix {
  return {
    partId: part.id,
    volume: defaultVolumeForPartName(part.name),
    pan: defaultPanForPartName(part.name),
    mute: false,
    solo: false,
  }
}

export function defaultSketchMix(prev?: TagRollPartMix | null): TagRollPartMix {
  return {
    partId: TAG_ROLL_SKETCH_MIX_ID,
    volume: clamp(prev?.volume ?? TAG_ROLL_SKETCH_VOLUME, 0, TAG_ROLL_VOLUME_MAX),
    pan: clamp(prev?.pan ?? 0, -1, 1),
    mute: prev?.mute === true ? true : false,
    solo: Boolean(prev?.solo),
  }
}

/** Detected defaults muted — unmute (and/or solo) like any other strip. */
export function defaultDetectedMix(prev?: TagRollPartMix | null): TagRollPartMix {
  return {
    partId: TAG_ROLL_DETECTED_MIX_ID,
    volume: clamp(prev?.volume ?? TAG_ROLL_DETECTED_VOLUME, 0, TAG_ROLL_VOLUME_MAX),
    pan: clamp(prev?.pan ?? 0, -1, 1),
    mute: prev == null ? true : Boolean(prev.mute),
    solo: Boolean(prev?.solo),
  }
}

export function defaultMetronomeMix(prev?: TagRollPartMix | null): TagRollPartMix {
  return {
    partId: TAG_ROLL_METRONOME_MIX_ID,
    volume: clamp(prev?.volume ?? 1, 0, TAG_ROLL_VOLUME_MAX),
    pan: clamp(prev?.pan ?? 0, -1, 1),
    mute: Boolean(prev?.mute),
    // Metronome is mute-only in the mixer — never participates in the solo bus.
    solo: false,
  }
}

/** Ensure every part has a mix row; keep sketch + detected + metronome; drop other orphans. */
export function syncProjectMix(
  parts: readonly TagRollPart[],
  mix: readonly TagRollPartMix[] | undefined | null,
  opts?: {
    includeSketch?: boolean
    includeDetected?: boolean
    includeMetronome?: boolean
  },
): TagRollPartMix[] {
  const byId = new Map((mix ?? []).map((m) => [m.partId, m]))
  const rows = parts.map((p) => {
    const prev = byId.get(p.id)
    if (!prev) return defaultMixForPart(p)
    return {
      partId: p.id,
      volume: clamp(prev.volume, 0, TAG_ROLL_VOLUME_MAX),
      pan: clamp(prev.pan, -1, 1),
      mute: Boolean(prev.mute),
      solo: Boolean(prev.solo),
    }
  })
  if (opts?.includeSketch !== false) {
    rows.push(defaultSketchMix(byId.get(TAG_ROLL_SKETCH_MIX_ID)))
  }
  if (opts?.includeDetected !== false) {
    rows.push(defaultDetectedMix(byId.get(TAG_ROLL_DETECTED_MIX_ID)))
  }
  if (opts?.includeMetronome !== false) {
    rows.push(defaultMetronomeMix(byId.get(TAG_ROLL_METRONOME_MIX_ID)))
  }
  return rows
}

function clamp(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return lo
  return Math.max(lo, Math.min(hi, n))
}

/**
 * Solo wins: if any *unmuted* part is soloed, only soloed parts sound.
 * Muted+soloed rows must not engage the solo bus (that used to silence everything).
 */
export function isPartAudible(
  partId: string,
  mix: readonly TagRollPartMix[],
): boolean {
  const row = mix.find((m) => m.partId === partId)
  if (!row) return true
  if (row.mute) return false
  // Metronome never contributes to / participates in the solo bus.
  const anySolo = mix.some(
    (m) => m.solo && !m.mute && m.partId !== TAG_ROLL_METRONOME_MIX_ID,
  )
  if (anySolo) return row.solo
  return true
}

/**
 * Patch for sheet part chips / hotkeys: turn audible parts off via mute;
 * turn silent parts back on (join the solo bus when another strip is soloed).
 */
export function sheetPartVisibilityMixPatch(
  partId: string,
  mix: readonly TagRollPartMix[],
): Partial<Omit<TagRollPartMix, 'partId'>> {
  if (isPartAudible(partId, mix)) return { mute: true }
  const anySolo = mix.some(
    (m) => m.solo && !m.mute && m.partId !== TAG_ROLL_METRONOME_MIX_ID,
  )
  if (anySolo) return { mute: false, solo: true }
  return { mute: false }
}

export function isSketchAudible(mix: readonly TagRollPartMix[]): boolean {
  return isPartAudible(TAG_ROLL_SKETCH_MIX_ID, mix)
}

export function isDetectedAudible(mix: readonly TagRollPartMix[]): boolean {
  return isPartAudible(TAG_ROLL_DETECTED_MIX_ID, mix)
}

/** Metronome is mute-only — clicks ignore the part solo bus. */
export function isMetronomeAudible(mix: readonly TagRollPartMix[]): boolean {
  const row = mix.find((m) => m.partId === TAG_ROLL_METRONOME_MIX_ID)
  if (!row) return true
  return !row.mute
}

export function mixForPart(
  partId: string,
  mix: readonly TagRollPartMix[],
): { volume: number; pan: number } {
  const row = mix.find((m) => m.partId === partId)
  return {
    volume: row ? clamp(row.volume, 0, TAG_ROLL_VOLUME_MAX) : TAG_ROLL_DEFAULT_VOLUME,
    pan: row ? clamp(row.pan, -1, 1) : 0,
  }
}

/**
 * Playback gain options shared by the mixer, scheduler, and Hear.
 * Faders stay as written ratios; {@link normalize} scales the loudest audible
 * music strip to unity, then {@link MixGainOpts.overall} multiplies the whole mix.
 */
export type MixGainOpts = {
  /** When true, scale so the loudest audible music strip hits 100% before Overall Volume. */
  normalize?: boolean
  /** Overall Volume fader (0…{@link TAG_ROLL_VOLUME_MAX}). Default 1 (unity). */
  overall?: number
}

/** Build {@link MixGainOpts} from Tag Studio mixer prefs. Strip ratios always normalize. */
export function mixGainOptsFromPrefs(prefs: {
  tagRollMixNormalize?: boolean
  tagRollOverallVolume: number
}): MixGainOpts {
  return { normalize: true, overall: prefs.tagRollOverallVolume }
}

/** Peak fader among audible music strips (parts + Sketch + Detected; not metronome). */
export function mixAudiblePeakVolume(mix: readonly TagRollPartMix[]): number {
  let peak = 0
  for (const row of mix) {
    if (row.partId === TAG_ROLL_METRONOME_MIX_ID) continue
    if (!isPartAudible(row.partId, mix)) continue
    const v = clamp(row.volume, 0, TAG_ROLL_VOLUME_MAX)
    if (v > peak) peak = v
  }
  return peak
}

/**
 * Strip fader → relative volume used for gain.
 * With normalize on: `volume / peak` so the loudest audible strip is 1.
 */
export function mixRelativeVolume(
  volume: number,
  mix: readonly TagRollPartMix[],
  opts?: Pick<MixGainOpts, 'normalize'>,
): number {
  const v = clamp(volume, 0, TAG_ROLL_VOLUME_MAX)
  if (!opts?.normalize) return v
  const peak = mixAudiblePeakVolume(mix)
  if (!(peak > 0)) return 0
  return v / peak
}

/** Apply the Overall Volume fader after a strip's linear gain. */
export function applyOverallMixGain(gain: number, overall = 1): number {
  return gain * mixVolumeToGain(overall)
}

/** Audible linear gain for a part strip (0 when muted/solo-gated). */
export function partMixGain(
  partId: string,
  mix: readonly TagRollPartMix[],
  opts?: MixGainOpts,
): number {
  if (!isPartAudible(partId, mix)) return 0
  const vol = mixRelativeVolume(mixForPart(partId, mix).volume, mix, opts)
  return applyOverallMixGain(mixVolumeToGain(vol), opts?.overall)
}

/** Sketch chord-layer per-voice gain (0 when muted/solo-gated). */
export function sketchMixGain(mix: readonly TagRollPartMix[], opts?: MixGainOpts): number {
  if (!isSketchAudible(mix)) return 0
  const vol = mixRelativeVolume(mixForPart(TAG_ROLL_SKETCH_MIX_ID, mix).volume, mix, opts)
  return applyOverallMixGain(chordLayerVoiceGain(vol), opts?.overall)
}

/** Detected chord-layer per-voice gain (0 when muted/solo-gated). */
export function detectedMixGain(mix: readonly TagRollPartMix[], opts?: MixGainOpts): number {
  if (!isDetectedAudible(mix)) return 0
  const vol = mixRelativeVolume(mixForPart(TAG_ROLL_DETECTED_MIX_ID, mix).volume, mix, opts)
  return applyOverallMixGain(chordLayerVoiceGain(vol), opts?.overall)
}

/** Detected pad gain even when the strip is muted (Hear / force-audition). */
export function forcedDetectedMixGain(mix: readonly TagRollPartMix[], opts?: MixGainOpts): number {
  const raw = mixForPart(TAG_ROLL_DETECTED_MIX_ID, mix).volume
  const vol = mixRelativeVolume(raw > 0 ? raw : TAG_ROLL_DETECTED_VOLUME, mix, opts)
  return applyOverallMixGain(chordLayerVoiceGain(vol), opts?.overall)
}

/** Locked Sketch and/or written non-melody notes count as defined harmony. */
export function projectHasDefinedChords(project: {
  notes: readonly { partId: string }[]
  parts: readonly { id: string; name: string }[]
  harmonySketch?: readonly { locked?: boolean }[] | null
  view?: { melodyPartId?: string | null } | null
}): boolean {
  if ((project.harmonySketch ?? []).some((s) => s.locked)) return true
  const mid =
    project.view?.melodyPartId ??
    project.parts.find((p) => p.name.trim().toLowerCase() === 'lead')?.id ??
    null
  if (!mid) return project.notes.length > 0
  return project.notes.some((n) => n.partId !== mid)
}

/** Mute Sketch + Detected (and clear their solos) — open default when chords exist. */
export function muteSketchAndDetectedMix(
  mix: readonly TagRollPartMix[],
): TagRollPartMix[] {
  return mix.map((m) => {
    if (m.partId === TAG_ROLL_SKETCH_MIX_ID || m.partId === TAG_ROLL_DETECTED_MIX_ID) {
      return { ...m, mute: true, solo: false }
    }
    return m
  })
}

/**
 * Open/import hydrate: keep saved mute/solo/volume/pan.
 * Mixer state is part of the project document — do not rewrite mute/solo on open.
 */
export function hydrateProjectMix(
  parts: readonly TagRollPart[],
  mix: readonly TagRollPartMix[] | undefined | null,
): TagRollPartMix[] {
  return syncProjectMix(parts, mix)
}

/**
 * Force Sketch + Detected muted when a project has defined chords.
 * Prefer {@link hydrateProjectMix} on open/import so user mixer prefs persist;
 * keep this for an explicit “reset listen path” if the UI needs it.
 */
export function applyOpenMixDefaults(
  parts: readonly TagRollPart[],
  mix: readonly TagRollPartMix[] | undefined | null,
  project: Parameters<typeof projectHasDefinedChords>[0],
): TagRollPartMix[] {
  const synced = syncProjectMix(parts, mix)
  if (!projectHasDefinedChords(project)) return synced
  return muteSketchAndDetectedMix(synced)
}

