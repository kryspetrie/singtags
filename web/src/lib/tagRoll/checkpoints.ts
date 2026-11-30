/**
 * Named Tag Studio checkpoints — user-saved arrangement snapshots per project.
 * Separate from undo history: intentional restore points that can also spawn new projects.
 */
import { allocatePrefixedId } from './ids'
import {
  applyDocumentSnapshot,
  captureDocumentSnapshot,
  type TagRollDocumentSnapshot,
} from './history'
import { cloneTagRollProject } from './cloneProject'
import { createEmptyTagRollProject } from './normalize'
import type { TagRollProject } from './types'

export type TagRollCheckpointRecord = {
  id: string
  projectId: string
  name: string
  /** Optional notes about this restore point. */
  description: string
  /** When the arrangement snapshot was taken. */
  createdAt: number
  /** When name/description were last edited (Drive merge LWW). */
  updatedAt: number
  noteCount: number
  bpm: number
  snapshot: TagRollDocumentSnapshot
}

export type TagRollCheckpointSummary = {
  id: string
  projectId: string
  name: string
  description: string
  createdAt: number
  updatedAt: number
  noteCount: number
  bpm: number
}

export type TagRollCheckpointMetaPatch = {
  name?: string
  description?: string
}

export function newTagRollCheckpointId(): string {
  return allocatePrefixedId('tcp')
}

/** User-facing label for when the checkpoint was saved. */
export function formatCheckpointSavedAt(ms: number): string {
  try {
    const stamp = new Date(ms).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
    return stamp ? `Saved ${stamp}` : ''
  } catch {
    return ''
  }
}

/** Default name for one-tap “Checkpoint now” (locale date + time). */
export function defaultCheckpointName(now = Date.now()): string {
  try {
    const stamp = new Date(now).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
    return stamp ? `Checkpoint · ${stamp}` : 'Checkpoint'
  } catch {
    return 'Checkpoint'
  }
}

export function checkpointSummary(
  record: TagRollCheckpointRecord,
): TagRollCheckpointSummary {
  return {
    id: record.id,
    projectId: record.projectId,
    name: record.name,
    description: record.description ?? '',
    createdAt: record.createdAt,
    updatedAt: record.updatedAt ?? record.createdAt,
    noteCount: record.noteCount,
    bpm: record.bpm,
  }
}

/** Build a checkpoint from the live project (keeps current title in the snapshot). */
export function createCheckpointFromProject(
  project: TagRollProject,
  name: string,
  opts?: { id?: string; createdAt?: number; description?: string },
): TagRollCheckpointRecord | null {
  const trimmed = name.trim()
  if (!trimmed) return null
  const snapshot = captureDocumentSnapshot(project)
  const createdAt = opts?.createdAt ?? Date.now()
  return {
    id: opts?.id ?? newTagRollCheckpointId(),
    projectId: project.id,
    name: trimmed,
    description: (opts?.description ?? '').trim(),
    createdAt,
    updatedAt: createdAt,
    noteCount: snapshot.notes.length,
    bpm: snapshot.bpm,
    snapshot,
  }
}

/** Rename and/or edit description without changing the musical snapshot. */
export function updateCheckpointMeta(
  checkpoint: TagRollCheckpointRecord,
  patch: TagRollCheckpointMetaPatch,
  opts?: { updatedAt?: number },
): TagRollCheckpointRecord | null {
  const nextName =
    patch.name !== undefined ? patch.name.trim() : checkpoint.name.trim()
  if (!nextName) return null
  const nextDescription =
    patch.description !== undefined
      ? patch.description.trim()
      : (checkpoint.description ?? '').trim()
  if (
    nextName === checkpoint.name &&
    nextDescription === (checkpoint.description ?? '').trim()
  ) {
    return {
      ...checkpoint,
      name: nextName,
      description: nextDescription,
    }
  }
  return {
    ...checkpoint,
    name: nextName,
    description: nextDescription,
    updatedAt: opts?.updatedAt ?? Date.now(),
  }
}

/** Restore a checkpoint into an existing project (same id). */
export function restoreProjectFromCheckpoint(
  project: TagRollProject,
  checkpoint: TagRollCheckpointRecord,
): TagRollProject | null {
  if (checkpoint.projectId !== project.id) return null
  return applyDocumentSnapshot(project, checkpoint.snapshot)
}

/**
 * Spawn a new library project from a checkpoint.
 * Title defaults to the checkpoint name; musical content comes from the snapshot.
 */
export function projectFromCheckpoint(
  checkpoint: TagRollCheckpointRecord,
  opts?: { title?: string; now?: number },
): TagRollProject | null {
  const now = opts?.now ?? Date.now()
  const restored = applyDocumentSnapshot(
    createEmptyTagRollProject({ title: checkpoint.snapshot.title || 'Untitled' }),
    checkpoint.snapshot,
  )
  const title =
    opts?.title?.trim() ||
    checkpoint.name.trim() ||
    (checkpoint.snapshot.title?.trim()
      ? `${checkpoint.snapshot.title.trim()} (checkpoint)`
      : 'Untitled checkpoint')
  return cloneTagRollProject(
    { ...restored, localEntryId: null },
    { title, now },
  )
}

export function normalizeCheckpoint(raw: unknown): TagRollCheckpointRecord | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const id = typeof o.id === 'string' ? o.id.trim() : ''
  const projectId = typeof o.projectId === 'string' ? o.projectId.trim() : ''
  const name = typeof o.name === 'string' ? o.name.trim() : ''
  const snapshot = o.snapshot
  if (!id || !projectId || !name || !snapshot || typeof snapshot !== 'object') return null
  const createdAt = Number(o.createdAt)
  const updatedAt = Number(o.updatedAt)
  const noteCount = Number(o.noteCount)
  const bpm = Number(o.bpm)
  const created = Number.isFinite(createdAt) ? createdAt : Date.now()
  return {
    id,
    projectId,
    name,
    description: typeof o.description === 'string' ? o.description.trim() : '',
    createdAt: created,
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : created,
    noteCount: Number.isFinite(noteCount) ? noteCount : 0,
    bpm: Number.isFinite(bpm) && bpm > 0 ? bpm : 120,
    snapshot: snapshot as TagRollDocumentSnapshot,
  }
}
