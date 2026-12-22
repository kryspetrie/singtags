/**
 * Shared Chords-session draft map. The dock writes it; the editor reads it
 * for Play / Sketch-lane chrome without threading another god-file prop.
 */
import { computed, ref } from 'vue'
import {
  auditionPreviewDrafts,
  dirtyChordsSessionDrafts,
  draftForMoment,
  removeChordsSessionDraft,
  sessionGhostNotes,
  upsertChordsSessionDraft,
  type ChordsSessionDraft,
} from '../lib/tagRoll/chordsSessionDraft'
import type { HarmonyPreviewDraft } from '../lib/tagRoll/harmonyPreviewDraft'

export const chordsSessionDrafts = ref<ChordsSessionDraft[]>([])
export const chordsSessionCloseBlocked = ref(false)

export const chordsSessionDirtyCount = computed(
  () => dirtyChordsSessionDrafts(chordsSessionDrafts.value).length,
)

export function stashChordsSessionDraft(draft: ChordsSessionDraft): void {
  chordsSessionDrafts.value = upsertChordsSessionDraft(chordsSessionDrafts.value, draft)
}

export function dropChordsSessionDraft(momentId: string): void {
  chordsSessionDrafts.value = removeChordsSessionDraft(chordsSessionDrafts.value, momentId)
}

export function toggleChordsSessionDraftAudition(momentId: string): void {
  chordsSessionDrafts.value = chordsSessionDrafts.value.map((d) =>
    d.momentId === momentId ? { ...d, auditionOff: !d.auditionOff } : d,
  )
}

export function clearChordsSessionDrafts(): void {
  chordsSessionDrafts.value = []
  chordsSessionCloseBlocked.value = false
}

export function chordsSessionDraftAt(
  momentId: string | null | undefined,
  tick?: number | null,
): ChordsSessionDraft | null {
  return draftForMoment(chordsSessionDrafts.value, momentId, tick)
}

export function chordsSessionGhosts() {
  return sessionGhostNotes(chordsSessionDrafts.value)
}

/** Session drafts win over the single live Coach/Chords preview. */
export function chordsSessionAuditionDrafts(
  current: HarmonyPreviewDraft | null,
): HarmonyPreviewDraft[] {
  return auditionPreviewDrafts(chordsSessionDrafts.value, current)
}
