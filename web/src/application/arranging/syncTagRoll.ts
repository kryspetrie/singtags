/**
 * Sync helpers: Tag Studio TagRollProject ↔ ArrangementProject via tagRollBridge.
 * Schemas stay separate; TTBB notes + harmony sketch / pillars are projected.
 */
import {
  arrangementToTagRoll,
  tagRollToArrangement,
  type BridgeIdGen,
} from '../../domain/arranging/bridge/tagRollBridge'
import type { ArrangementProject } from '../../domain/arranging/types'
import { clipOverlappingPrimaryStackDurations } from '../../domain/arranging/stackDurations'
import {
  authoritativeSketch,
  pillarsFromHarmonySketch,
  replaceSketchFromPillars,
} from '../../lib/tagRoll/harmonySketch'
import type { TagRollNote, TagRollProject } from '../../lib/tagRoll/types'

const TTBB = new Set(['Tenor', 'Lead', 'Bari', 'Bass'])

/** Open coach: Tag Studio document → arrangement; locked sketch seeds pillars. */
export function tagStudioToArrangement(
  project: TagRollProject,
  idGen?: BridgeIdGen,
): ArrangementProject {
  // Bridge uses a portable subset; SingTags extras (swing, expressions) are ignored on import.
  const arr = tagRollToArrangement(project as never, idGen)
  const next =
    idGen?.next.bind(idGen) ??
    ((prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 8)}`)
  const fromSketch = pillarsFromHarmonySketch(project.harmonySketch ?? [], next)
  return {
    ...arr,
    pillars: fromSketch.map((p) => ({
      id: p.id,
      rootPc: p.rootPc,
      startTick: p.startTick,
      endTick: p.endTick,
      source: p.source,
      confirmed: p.confirmed,
    })),
  }
}

/**
 * Project arrangement stacks onto an existing TagRoll document.
 * Preserves Lead notes (and non-TTBB parts) from the live roll so portamento
 * overlaps stay intact; Tenor/Bari/Bass come from coach stacks.
 * Pillars fully replace authoritative sketch (qualities preserved where spans match).
 */
export function mergeArrangementIntoTagRoll(
  tag: TagRollProject,
  arrangement: ArrangementProject,
  idGen?: BridgeIdGen,
): TagRollProject {
  // Cap primary stack lengths before projecting TBB — Optimize fill can leave a
  // long melody-duration stack that overlaps later mid-hold stacks.
  const clippedArrangement: ArrangementProject = {
    ...arrangement,
    stacks: clipOverlappingPrimaryStackDurations(arrangement.stacks),
  }
  const projected = arrangementToTagRoll(clippedArrangement, idGen)
  const partIdByName = new Map(tag.parts.map((p) => [p.name, p.id]))
  const projectedIdByName = new Map(projected.parts.map((p) => [p.name, p.id]))

  const leadPart =
    (tag.view.melodyPartId
      ? tag.parts.find((p) => p.id === tag.view.melodyPartId)
      : undefined) ?? tag.parts.find((p) => p.name === 'Lead')

  const kept = tag.notes.filter((n) => {
    const part = tag.parts.find((p) => p.id === n.partId)
    if (!part) return true
    if (leadPart && n.partId === leadPart.id) return true
    return !TTBB.has(part.name)
  })

  const mapped: TagRollNote[] = []
  for (const n of projected.notes) {
    const name = projected.parts.find((p) => p.id === n.partId)?.name
    // Lead stays from the live roll; only write harmony parts from stacks.
    if (!name || name === 'Lead' || !TTBB.has(name)) continue
    const partId = partIdByName.get(name) ?? projectedIdByName.get(name)
    if (!partId) continue
    mapped.push({ ...n, partId })
  }

  const harmonySketch = replaceSketchFromPillars(
    tag.harmonySketch ?? [],
    clippedArrangement.pillars,
  )

  return {
    ...tag,
    title: clippedArrangement.title || tag.title,
    bpm: clippedArrangement.bpm || tag.bpm,
    tonality: clippedArrangement.tonality,
    tonalityMode: clippedArrangement.tonalityMode ?? 'major',
    preferFlats: clippedArrangement.preferFlats,
    lengthTicks: Math.max(tag.lengthTicks, projected.lengthTicks),
    notes: [...kept, ...clipMappedHarmonyOverlaps(mapped)],
    harmonySketch,
    updatedAt: Date.now(),
  }
}

/** Safety net: Tenor/Bari/Bass notes from stacks must not overlap on the roll. */
function clipMappedHarmonyOverlaps(notes: readonly TagRollNote[]): TagRollNote[] {
  const byPart = new Map<string, TagRollNote[]>()
  for (const n of notes) {
    const list = byPart.get(n.partId) ?? []
    list.push(n)
    byPart.set(n.partId, list)
  }
  const clippedIds = new Map<string, number>()
  for (const list of byPart.values()) {
    list.sort((a, b) => a.startTick - b.startTick || a.id.localeCompare(b.id))
    for (let i = 0; i < list.length; i++) {
      const n = list[i]!
      const next = list[i + 1]
      if (!next) continue
      const maxDur = Math.max(1, next.startTick - n.startTick)
      if (n.durationTicks > maxDur) clippedIds.set(n.id, maxDur)
    }
  }
  if (!clippedIds.size) return [...notes]
  return notes.map((n) => {
    const d = clippedIds.get(n.id)
    return d != null ? { ...n, durationTicks: d } : n
  })
}

export { authoritativeSketch, replaceSketchFromPillars }
