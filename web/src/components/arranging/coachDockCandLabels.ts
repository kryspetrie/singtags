/**
 * Chord candidate display labels for Arranging Coach (absolute / Roman / identity).
 */
import type { Ref } from 'vue'
import type { HarmonizeCandidate } from '../../domain/arranging/harmonize'
import {
  absoluteChordLabel,
} from '../../domain/arranging/chordAnalysisBar'
import {
  formatRomanWithAlt,
  romanForChordDetailed,
} from '../../domain/arranging/secondaryDominant'
import { voicingDisplayLabel } from '../../lib/tagRoll/harmonizer/inversionLabel'
import { layerHintForCandidate } from '../../application/arranging/CoachAlternates'
import { whyViewForCandidate } from '../../application/arranging/CandidateWhy'
import type { ArrangementProject } from '../../domain/arranging/types'
import type { ChordPickLabelMode } from '../../lib/tagRoll/chordsPrefs'

export function createCoachDockCandLabels(opts: {
  getProject: () => ArrangementProject | null | undefined
  preferFlats: Ref<boolean>
  chordLabelMode: Ref<ChordPickLabelMode> | { value: ChordPickLabelMode }
  filteredCandidates: Ref<readonly HarmonizeCandidate[]>
  candidates: Ref<readonly HarmonizeCandidate[]>
}) {
  function candNameLabel(c: HarmonizeCandidate): string {
    const p = opts.getProject()
    return absoluteChordLabel(c.rootPc, c.natureId, opts.preferFlats.value, {
      tonality: p?.tonality,
      tonalityMode: p?.tonalityMode ?? 'major',
    })
  }

  function candRomanLabel(c: HarmonizeCandidate): string {
    const p = opts.getProject()
    if (!p) return candNameLabel(c)
    const detailed = romanForChordDetailed({
      rootPc: c.rootPc,
      natureId: c.natureId,
      tonality: p.tonality,
      mode: p.tonalityMode ?? 'major',
      resolvesToRoot: c.nextPillarRoot ?? null,
    })
    return formatRomanWithAlt(detailed.roman, detailed.altRoman)
  }

  function candLabel(c: HarmonizeCandidate): string {
    return opts.chordLabelMode.value === 'roman' ? candRomanLabel(c) : candNameLabel(c)
  }

  function candAltLabel(c: HarmonizeCandidate): string {
    return opts.chordLabelMode.value === 'roman' ? candNameLabel(c) : candRomanLabel(c)
  }

  function candIdentity(c: HarmonizeCandidate): string {
    const v = c.voicing?.trim()
    const bits = [candLabel(c), candAltLabel(c)]
    if (v) bits.push(voicingDisplayLabel(v))
    if (c.spread) bits.push('spread')
    return bits.join(' · ')
  }

  function layerHint(c: HarmonizeCandidate): string {
    return layerHintForCandidate(c)
  }

  function whyFor(i: number) {
    return whyViewForCandidate(opts.filteredCandidates.value[i] ?? opts.candidates.value[i]!)
  }

  return { candLabel, candAltLabel, candIdentity, layerHint, whyFor }
}
