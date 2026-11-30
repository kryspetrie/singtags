/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from 'vitest'
import type { TagRollCheckpointRecord } from '../../lib/tagRoll/checkpoints'
import { createEmptyTagRollProject } from '../../lib/tagRoll/normalize'
import type { TagRollHistoryRecord } from '../../lib/tagRoll/history'
import { TAG_ROLL_PPQ, type TagRollProject } from '../../lib/tagRoll/types'
import type { TagRollRepository } from '../../ports/TagRollRepository'
import {
  createProjectFromNamedCheckpoint,
  saveNamedCheckpoint,
  updateNamedCheckpointMeta,
} from './checkpoints'

function memoryRepo(): TagRollRepository & {
  projects: Map<string, TagRollProject>
  checkpoints: Map<string, TagRollCheckpointRecord>
} {
  const projects = new Map<string, TagRollProject>()
  const history = new Map<string, TagRollHistoryRecord>()
  const checkpoints = new Map<string, TagRollCheckpointRecord>()
  return {
    projects,
    checkpoints,
    async list() {
      return [...projects.values()].map((p) => ({
        id: p.id,
        title: p.title,
        updatedAt: p.updatedAt,
        noteCount: p.notes.length,
        bpm: p.bpm,
      }))
    },
    async get(id) {
      return projects.get(id) ?? null
    },
    async put(project) {
      projects.set(project.id, project)
    },
    async remove(id) {
      projects.delete(id)
      history.delete(id)
      for (const [cid, row] of checkpoints) {
        if (row.projectId === id) checkpoints.delete(cid)
      }
    },
    async getHistory(projectId) {
      return history.get(projectId) ?? { projectId, undo: [], redo: [], updatedAt: 0 }
    },
    async putHistory(record) {
      history.set(record.projectId, record)
    },
    async listCheckpoints(projectId) {
      return [...checkpoints.values()].filter((c) => c.projectId === projectId)
    },
    async listAllCheckpoints() {
      return [...checkpoints.values()]
    },
    async getCheckpoint(id) {
      return checkpoints.get(id) ?? null
    },
    async putCheckpoint(record) {
      checkpoints.set(record.id, record)
    },
    async removeCheckpoint(id) {
      checkpoints.delete(id)
    },
  }
}

describe('tagRoll checkpoint use-cases', () => {
  it('saves a checkpoint and creates a new project from it', async () => {
    const repo = memoryRepo()
    const clock = { now: () => 1_700_000_000_000 }
    const project = createEmptyTagRollProject({ title: 'Original' })
    project.notes = [
      {
        id: 'n1',
        partId: project.parts[0]!.id,
        midi: 64,
        startTick: 0,
        durationTicks: TAG_ROLL_PPQ,
      },
    ]
    await repo.put(project)

    const saved = await saveNamedCheckpoint(repo, project, 'Take 2', clock, {
      description: 'After tenor fix',
    })
    expect(repo.checkpoints.get(saved.id)?.name).toBe('Take 2')
    expect(repo.checkpoints.get(saved.id)?.description).toBe('After tenor fix')

    const copy = await createProjectFromNamedCheckpoint(repo, saved, clock)
    expect(copy.id).not.toBe(project.id)
    expect(copy.title).toBe('Take 2')
    expect(copy.notes[0]?.midi).toBe(64)
    expect(repo.projects.has(copy.id)).toBe(true)

    const later = { now: () => 1_700_000_000_500 }
    const renamed = await updateNamedCheckpointMeta(
      repo,
      saved.id,
      { name: 'Take 2 final', description: 'Ship it' },
      later,
    )
    expect(renamed.name).toBe('Take 2 final')
    expect(renamed.description).toBe('Ship it')
    expect(renamed.createdAt).toBe(saved.createdAt)
    expect(renamed.updatedAt).toBe(1_700_000_000_500)
  })
})
