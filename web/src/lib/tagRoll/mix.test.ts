import { describe, expect, it } from 'vitest'
import {
  applyOpenMixDefaults,
  applyOverallMixGain,
  chordLayerVoiceGain,
  detectedMixGain,
  defaultMixForPart,
  hydrateProjectMix,
  isDetectedAudible,
  isPartAudible,
  isSketchAudible,
  mixAudiblePeakVolume,
  mixForPart,
  mixGainOptsFromPrefs,
  mixRelativeVolume,
  mixVolumeToGain,
  partMixGain,
  projectHasDefinedChords,
  sheetPartVisibilityMixPatch,
  sketchMixGain,
  syncProjectMix,
  TAG_ROLL_CHORD_VOICE_PAD,
  TAG_ROLL_VOLUME_GAIN_CEILING,
  TAG_ROLL_VOLUME_MAX,
} from './mix'

describe('tagRoll mix', () => {
  it('defaults TLBB pan/volume at unity', () => {
    expect(defaultMixForPart({ id: 't', name: 'Tenor' }).pan).toBeCloseTo(-0.6)
    expect(defaultMixForPart({ id: 'l', name: 'Lead' }).pan).toBeCloseTo(-0.2)
    expect(defaultMixForPart({ id: 'b', name: 'Bass' }).pan).toBeCloseTo(0.2)
    expect(defaultMixForPart({ id: 'r', name: 'Bari' }).pan).toBeCloseTo(0.6)
    expect(defaultMixForPart({ id: 'l', name: 'Lead' }).volume).toBe(1)
    expect(defaultMixForPart({ id: 't', name: 'Tenor' }).volume).toBe(1)
  })

  it('maps fader to soft-knee overdrive past unity', () => {
    expect(mixVolumeToGain(0)).toBe(0)
    expect(mixVolumeToGain(0.5)).toBeCloseTo(0.5)
    expect(mixVolumeToGain(1)).toBe(1)
    expect(mixVolumeToGain(1.5)).toBeGreaterThan(1)
    expect(mixVolumeToGain(1.5)).toBeLessThan(1.5)
    expect(mixVolumeToGain(TAG_ROLL_VOLUME_MAX)).toBeCloseTo(TAG_ROLL_VOLUME_GAIN_CEILING)
    // Still louder as you push further into OD.
    expect(mixVolumeToGain(1.75)).toBeGreaterThan(mixVolumeToGain(1.25))
    expect(chordLayerVoiceGain(1)).toBeCloseTo(TAG_ROLL_CHORD_VOICE_PAD)
    expect(sketchMixGain([{
      partId: 'mix:harmony-sketch',
      volume: 1,
      pan: 0,
      mute: false,
      solo: false,
    }])).toBeCloseTo(TAG_ROLL_CHORD_VOICE_PAD)
  })

  it('solo gates audible parts', () => {
    const mix = [
      { partId: 'a', volume: 1, pan: 0, mute: false, solo: true },
      { partId: 'b', volume: 1, pan: 0, mute: false, solo: false },
      { partId: 'c', volume: 1, pan: 0, mute: true, solo: true },
    ]
    expect(isPartAudible('a', mix)).toBe(true)
    expect(isPartAudible('b', mix)).toBe(false)
    expect(isPartAudible('c', mix)).toBe(false)
  })

  it('sheet part visibility patch mutes or restores (incl. solo bus)', () => {
    const open = [
      { partId: 'a', volume: 1, pan: 0, mute: false, solo: false },
      { partId: 'b', volume: 1, pan: 0, mute: false, solo: false },
    ]
    expect(sheetPartVisibilityMixPatch('a', open)).toEqual({ mute: true })

    const muted = [
      { partId: 'a', volume: 1, pan: 0, mute: true, solo: false },
      { partId: 'b', volume: 1, pan: 0, mute: false, solo: false },
    ]
    expect(sheetPartVisibilityMixPatch('a', muted)).toEqual({ mute: false })

    const soloed = [
      { partId: 'a', volume: 1, pan: 0, mute: false, solo: false },
      { partId: 'b', volume: 1, pan: 0, mute: false, solo: true },
    ]
    expect(sheetPartVisibilityMixPatch('a', soloed)).toEqual({
      mute: false,
      solo: true,
    })
  })

  it('muted+soloed strip does not silence the whole mix', () => {
    // Stuck solo on a muted channel used to arm the solo bus with nothing audible.
    const mix = [
      { partId: 'a', volume: 1, pan: 0, mute: false, solo: false },
      { partId: 'b', volume: 1, pan: 0, mute: true, solo: true },
    ]
    expect(isPartAudible('a', mix)).toBe(true)
    expect(isPartAudible('b', mix)).toBe(false)
  })

  it('syncs mix rows to parts', () => {
    const parts = [
      { id: '1', name: 'Lead', color: '#000', midiGroup: 'upper' as const },
      { id: '2', name: 'Bass', color: '#000', midiGroup: 'lower' as const },
    ]
    const synced = syncProjectMix(parts, [
      { partId: '1', volume: 0.5, pan: -1, mute: true, solo: false },
      { partId: 'orphan', volume: 1, pan: 0, mute: false, solo: false },
    ])
    expect(synced).toHaveLength(5)
    expect(synced[0]!.mute).toBe(true)
    expect(synced[0]!.volume).toBe(0.5)
    expect(synced[1]!.partId).toBe('2')
    expect(synced[2]!.partId).toBe('mix:harmony-sketch')
    expect(synced[2]!.mute).toBe(false)
    expect(synced[3]!.partId).toBe('mix:harmony-detected')
    expect(synced[3]!.mute).toBe(true)
    expect(synced[4]!.partId).toBe('mix:metronome')
    expect(mixForPart('2', synced).pan).toBeCloseTo(0.2)
  })

  it('unmuted Sketch + Detected layer without solo (no exclusive gate)', () => {
    const parts = [{ id: '1', name: 'Lead', color: '#000', midiGroup: 'upper' as const }]
    const synced = syncProjectMix(parts, null).map((m) =>
      m.partId === 'mix:harmony-detected' || m.partId === 'mix:harmony-sketch'
        ? { ...m, mute: false, solo: false }
        : m,
    )
    expect(isSketchAudible(synced)).toBe(true)
    expect(isDetectedAudible(synced)).toBe(true)
    expect(isPartAudible('1', synced)).toBe(true)
  })

  it('detected channel is audible when soloed even if muted was default', () => {
    const parts = [{ id: '1', name: 'Lead', color: '#000', midiGroup: 'upper' as const }]
    const synced = syncProjectMix(parts, null)
    const detect = synced.find((m) => m.partId === 'mix:harmony-detected')!
    expect(detect.mute).toBe(true)
    expect(isPartAudible('mix:harmony-detected', synced)).toBe(false)
    const withSolo = synced.map((m) =>
      m.partId === 'mix:harmony-detected' ? { ...m, mute: false, solo: true } : m,
    )
    expect(isPartAudible('mix:harmony-detected', withSolo)).toBe(true)
    expect(isPartAudible('1', withSolo)).toBe(false)
  })

  it('Sketch + Detected both soloed (unmuted) are audible together', () => {
    const parts = [{ id: '1', name: 'Lead', color: '#000', midiGroup: 'upper' as const }]
    const both = syncProjectMix(parts, null).map((m) =>
      m.partId === 'mix:harmony-detected' || m.partId === 'mix:harmony-sketch'
        ? { ...m, mute: false, solo: true }
        : m,
    )
    expect(isSketchAudible(both)).toBe(true)
    expect(isDetectedAudible(both)).toBe(true)
    expect(isPartAudible('1', both)).toBe(false)
  })

  it('projectHasDefinedChords detects locked sketch or non-melody notes', () => {
    const parts = [
      { id: 'lead', name: 'Lead' },
      { id: 'bass', name: 'Bass' },
    ]
    expect(
      projectHasDefinedChords({
        parts,
        notes: [{ partId: 'lead' }],
        view: { melodyPartId: 'lead' },
        harmonySketch: [],
      }),
    ).toBe(false)
    expect(
      projectHasDefinedChords({
        parts,
        notes: [{ partId: 'lead' }],
        view: { melodyPartId: 'lead' },
        harmonySketch: [{ locked: true }],
      }),
    ).toBe(true)
    expect(
      projectHasDefinedChords({
        parts,
        notes: [{ partId: 'lead' }, { partId: 'bass' }],
        view: { melodyPartId: 'lead' },
        harmonySketch: [],
      }),
    ).toBe(true)
  })

  it('hydrateProjectMix keeps mute/solo/volume', () => {
    const parts = [
      { id: 'lead', name: 'Lead', color: '#000', midiGroup: 'upper' as const },
    ]
    const saved = [
      { partId: 'lead', volume: 0.8, pan: -0.2, mute: true, solo: true },
      { partId: 'mix:harmony-detected', volume: 0.4, pan: 0, mute: false, solo: true },
    ]
    const hydrated = hydrateProjectMix(parts, saved)
    expect(hydrated.find((m) => m.partId === 'lead')).toMatchObject({
      volume: 0.8,
      mute: true,
      solo: true,
    })
    expect(hydrated.find((m) => m.partId === 'mix:harmony-detected')).toMatchObject({
      mute: false,
      solo: true,
    })
  })

  it('applyOpenMixDefaults mutes Sketch+Detected when chords exist', () => {
    const parts = [
      { id: 'lead', name: 'Lead', color: '#000', midiGroup: 'upper' as const },
      { id: 'bass', name: 'Bass', color: '#000', midiGroup: 'lower' as const },
    ]
    const unmuted = [
      { partId: 'lead', volume: 1, pan: 0, mute: false, solo: false },
      { partId: 'bass', volume: 1, pan: 0, mute: false, solo: false },
      { partId: 'mix:harmony-sketch', volume: 0.6, pan: 0, mute: false, solo: true },
      { partId: 'mix:harmony-detected', volume: 0.5, pan: 0, mute: false, solo: true },
    ]
    const withChords = applyOpenMixDefaults(parts, unmuted, {
      parts,
      notes: [{ partId: 'lead' }, { partId: 'bass' }],
      view: { melodyPartId: 'lead' },
      harmonySketch: [],
    })
    expect(withChords.find((m) => m.partId === 'mix:harmony-sketch')).toMatchObject({
      mute: true,
      solo: false,
    })
    expect(withChords.find((m) => m.partId === 'mix:harmony-detected')).toMatchObject({
      mute: true,
      solo: false,
    })

    const melodyOnly = applyOpenMixDefaults(parts, unmuted, {
      parts,
      notes: [{ partId: 'lead' }],
      view: { melodyPartId: 'lead' },
      harmonySketch: [],
    })
    expect(melodyOnly.find((m) => m.partId === 'mix:harmony-sketch')!.mute).toBe(false)
  })

  describe('audible gain helpers', () => {
    const row = (partId: string, o: Partial<{ volume: number; mute: boolean; solo: boolean }> = {}) => ({
      partId,
      volume: 1,
      pan: 0,
      mute: false,
      solo: false,
      ...o,
    })

    it('mixVolumeToGain clamps junk input and never decreases', () => {
      expect(mixVolumeToGain(-3)).toBe(0)
      expect(mixVolumeToGain(99)).toBeCloseTo(TAG_ROLL_VOLUME_GAIN_CEILING)
      let prev = -1
      for (let v = 0; v <= TAG_ROLL_VOLUME_MAX; v += 0.05) {
        const g = mixVolumeToGain(v)
        expect(g).toBeGreaterThanOrEqual(prev)
        prev = g
      }
    })

    it('partMixGain is 0 when muted or outside the solo bus, else the soft-knee gain', () => {
      expect(partMixGain('a', [row('a', { volume: 1.5 })])).toBeCloseTo(mixVolumeToGain(1.5))
      expect(partMixGain('a', [row('a', { mute: true })])).toBe(0)
      expect(partMixGain('a', [row('a'), row('b', { solo: true })])).toBe(0)
      expect(partMixGain('b', [row('a'), row('b', { solo: true })])).toBe(1)
    })

    it('detectedMixGain pads the chord layer and respects mute / solo gating', () => {
      const id = 'mix:harmony-detected'
      expect(detectedMixGain([row(id, { volume: 1 })])).toBeCloseTo(TAG_ROLL_CHORD_VOICE_PAD)
      expect(detectedMixGain([row(id, { volume: 2 })])).toBeCloseTo(
        TAG_ROLL_VOLUME_GAIN_CEILING * TAG_ROLL_CHORD_VOICE_PAD,
      )
      expect(detectedMixGain([row(id, { mute: true })])).toBe(0)
      expect(detectedMixGain([row(id), row('lead', { solo: true })])).toBe(0)
    })

    it('a full four-note chord at unity stays below four times one hot part (no pile-up)', () => {
      expect(4 * chordLayerVoiceGain(1)).toBeLessThan(4)
      expect(chordLayerVoiceGain(0)).toBe(0)
    })

    it('normalize scales ratios so the loudest audible strip hits unity, then Overall Volume multiplies', () => {
      const mix = [
        row('tenor', { volume: 0.5 }),
        row('lead', { volume: 1 }),
        row('bass', { volume: 0.25, mute: true }),
        row('mix:metronome', { volume: 2 }),
      ]
      expect(mixAudiblePeakVolume(mix)).toBe(1)
      expect(mixRelativeVolume(0.5, mix, { normalize: true })).toBeCloseTo(0.5)
      expect(mixRelativeVolume(1, mix, { normalize: true })).toBe(1)
      // Muted bass is ignored for the peak even if its fader is high.
      expect(mixAudiblePeakVolume([row('a', { volume: 0.4 }), row('b', { volume: 2, mute: true })])).toBe(
        0.4,
      )
      expect(mixRelativeVolume(0.4, [row('a', { volume: 0.4 })], { normalize: true })).toBe(1)

      expect(partMixGain('tenor', mix, { normalize: true })).toBeCloseTo(0.5)
      expect(partMixGain('lead', mix, { normalize: true })).toBe(1)
      expect(partMixGain('tenor', mix, { normalize: true, overall: 0.5 })).toBeCloseTo(0.25)
      expect(applyOverallMixGain(1, TAG_ROLL_VOLUME_MAX)).toBeCloseTo(TAG_ROLL_VOLUME_GAIN_CEILING)

      const sk = [row('mix:harmony-sketch', { volume: 0.8 }), row('lead', { volume: 0.4 })]
      expect(sketchMixGain(sk, { normalize: true })).toBeCloseTo(TAG_ROLL_CHORD_VOICE_PAD)
      expect(sketchMixGain(sk, { normalize: true, overall: 0.5 })).toBeCloseTo(
        TAG_ROLL_CHORD_VOICE_PAD * 0.5,
      )
    })

    it('prefs always normalize strip ratios, even if a saved Normalize flag is off', () => {
      expect(
        mixGainOptsFromPrefs({ tagRollMixNormalize: false, tagRollOverallVolume: 0.8 }),
      ).toEqual({ normalize: true, overall: 0.8 })
    })
  })
})
