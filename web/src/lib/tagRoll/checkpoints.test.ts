import { describe, expect, it } from 'vitest'
import {
  createCheckpointFromProject,
  defaultCheckpointName,
  formatCheckpointSavedAt,
  projectFromCheckpoint,
  restoreProjectFromCheckpoint,
  updateCheckpointMeta,
} from './checkpoints'
import { createEmptyTagRollProject } from './normalize'
import { TAG_ROLL_PPQ } from './types'

describe('tagRoll checkpoints', () => {
  it('saves a named snapshot and restores it into the same project', () => {
    const project = createEmptyTagRollProject({ title: 'Chart' })
    project.notes = [
      {
        id: 'n1',
        partId: project.parts[0]!.id,
        midi: 60,
        startTick: 0,
        durationTicks: TAG_ROLL_PPQ,
      },
    ]
    project.updatedAt = 10
    const checkpoint = createCheckpointFromProject(project, 'Verse locked', {
      createdAt: 100,
    })
    expect(checkpoint).toMatchObject({
      name: 'Verse locked',
      projectId: project.id,
      noteCount: 1,
      createdAt: 100,
    })

    const edited = {
      ...project,
      notes: [],
      title: 'Edited away',
      updatedAt: 20,
    }
    const restored = restoreProjectFromCheckpoint(edited, checkpoint!)
    expect(restored?.notes).toHaveLength(1)
    expect(restored?.notes[0]?.midi).toBe(60)
    expect(restored?.title).toBe('Chart')
    expect(restored?.id).toBe(project.id)
  })

  it('rejects restore when the checkpoint belongs to another project', () => {
    const a = createEmptyTagRollProject({ title: 'A' })
    const b = createEmptyTagRollProject({ title: 'B' })
    const checkpoint = createCheckpointFromProject(a, 'A save')!
    expect(restoreProjectFromCheckpoint(b, checkpoint)).toBeNull()
  })

  it('creates a new library project from a checkpoint', () => {
    const project = createEmptyTagRollProject({ title: 'Source' })
    project.notes = [
      {
        id: 'n1',
        partId: project.parts[0]!.id,
        midi: 67,
        startTick: 0,
        durationTicks: TAG_ROLL_PPQ,
      },
    ]
    const checkpoint = createCheckpointFromProject(project, 'Bridge idea')!
    const copy = projectFromCheckpoint(checkpoint)
    expect(copy).not.toBeNull()
    expect(copy!.id).not.toBe(project.id)
    expect(copy!.title).toBe('Bridge idea')
    expect(copy!.notes).toHaveLength(1)
    expect(copy!.notes[0]?.midi).toBe(67)
    expect(copy!.localEntryId).toBeNull()
  })

  it('requires a non-empty checkpoint name', () => {
    const project = createEmptyTagRollProject({ title: 'X' })
    expect(createCheckpointFromProject(project, '   ')).toBeNull()
  })

  it('stores an optional description and renames without changing createdAt', () => {
    const project = createEmptyTagRollProject({ title: 'X' })
    const checkpoint = createCheckpointFromProject(project, 'Draft', {
      createdAt: 1_000,
      description: 'Before bridge rewrite',
    })!
    expect(checkpoint.description).toBe('Before bridge rewrite')
    expect(formatCheckpointSavedAt(checkpoint.createdAt)).toMatch(/^Saved /)

    const renamed = updateCheckpointMeta(
      checkpoint,
      { name: 'Draft v2', description: 'Ready for polish' },
      { updatedAt: 2_000 },
    )!
    expect(renamed.name).toBe('Draft v2')
    expect(renamed.description).toBe('Ready for polish')
    expect(renamed.createdAt).toBe(1_000)
    expect(renamed.updatedAt).toBe(2_000)
    expect(renamed.snapshot).toBe(checkpoint.snapshot)
  })

  it('builds a dated default name for one-tap checkpoint', () => {
    expect(defaultCheckpointName(1_700_000_000_000)).toMatch(/^Checkpoint · /)
  })
})
