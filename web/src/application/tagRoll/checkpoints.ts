/**
 * Named checkpoint use-cases for Tag Studio.
 */
import {
  checkpointSummary,
  createCheckpointFromProject,
  projectFromCheckpoint,
  restoreProjectFromCheckpoint,
  updateCheckpointMeta,
  type TagRollCheckpointMetaPatch,
  type TagRollCheckpointRecord,
  type TagRollCheckpointSummary,
} from '../../lib/tagRoll/checkpoints'
import type { TagRollProject } from '../../lib/tagRoll/types'
import type { Clock } from '../../ports/Clock'
import type { TagRollRepository } from '../../ports/TagRollRepository'
import { putNewTagRoll } from './persist'

export async function listCheckpointsForProject(
  repository: TagRollRepository,
  projectId: string,
): Promise<TagRollCheckpointSummary[]> {
  const rows = await repository.listCheckpoints(projectId)
  return rows.map(checkpointSummary)
}

export async function saveNamedCheckpoint(
  repository: TagRollRepository,
  project: TagRollProject,
  name: string,
  clock: Clock,
  opts?: { description?: string },
): Promise<TagRollCheckpointRecord> {
  const record = createCheckpointFromProject(project, name, {
    createdAt: clock.now(),
    description: opts?.description,
  })
  if (!record) throw new Error('Checkpoint name is required')
  await repository.putCheckpoint(record)
  return record
}

export async function updateNamedCheckpointMeta(
  repository: TagRollRepository,
  id: string,
  patch: TagRollCheckpointMetaPatch,
  clock: Clock,
): Promise<TagRollCheckpointRecord> {
  const existing = await repository.getCheckpoint(id)
  if (!existing) throw new Error('Checkpoint not found')
  const next = updateCheckpointMeta(existing, patch, { updatedAt: clock.now() })
  if (!next) throw new Error('Checkpoint name is required')
  await repository.putCheckpoint(next)
  return next
}

export async function deleteNamedCheckpoint(
  repository: TagRollRepository,
  id: string,
): Promise<void> {
  await repository.removeCheckpoint(id)
}

export async function loadCheckpoint(
  repository: TagRollRepository,
  id: string,
): Promise<TagRollCheckpointRecord> {
  const row = await repository.getCheckpoint(id)
  if (!row) throw new Error('Checkpoint not found')
  return row
}

/** Apply checkpoint into the open project (same id). Caller should push undo first. */
export function applyCheckpointToProject(
  project: TagRollProject,
  checkpoint: TagRollCheckpointRecord,
): TagRollProject {
  const next = restoreProjectFromCheckpoint(project, checkpoint)
  if (!next) throw new Error('Checkpoint belongs to a different project')
  return next
}

/** Create a new library project from a checkpoint and persist it. */
export async function createProjectFromNamedCheckpoint(
  repository: TagRollRepository,
  checkpoint: TagRollCheckpointRecord,
  clock: Clock,
  opts?: { title?: string },
): Promise<TagRollProject> {
  const copy = projectFromCheckpoint(checkpoint, {
    title: opts?.title,
    now: clock.now(),
  })
  if (!copy) throw new Error('Could not create a project from that checkpoint')
  return putNewTagRoll(repository, copy, clock)
}
