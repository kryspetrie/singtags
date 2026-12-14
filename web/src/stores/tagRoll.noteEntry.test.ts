/**
 * @vitest-environment happy-dom
 */
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import {
  createFixedClock,
  createSequentialIdGenerator,
} from '../adapters/system/systemServices'
import { createTagStudioServices, setTagStudioServicesForTests } from '../composition/tagStudio'
import { createEmptyTagRollProject } from '../lib/tagRoll/normalize'
import type { TagRollHistoryRecord } from '../lib/tagRoll/history'
import { TAG_ROLL_PPQ, type TagRollProject } from '../lib/tagRoll/types'
import type { TagRollRepository } from '../ports/TagRollRepository'
import { useTagRollStore } from './tagRoll'

function memoryRepository(): TagRollRepository & { projects: Map<string, TagRollProject> } {
  const projects = new Map<string, TagRollProject>()
  const history = new Map<string, TagRollHistoryRecord>()
  return {
    projects,
    async list() {
      return []
    },
    async get(id) {
      return projects.get(id) ?? null
    },
    async put(project) {
      projects.set(project.id, project)
    },
    async remove(id) {
      projects.delete(id)
    },
    async getHistory(projectId) {
      return history.get(projectId) ?? { projectId, undo: [], redo: [], updatedAt: 0 }
    },
    async putHistory(record) {
      history.set(record.projectId, record)
    },
    async listCheckpoints() {
      return []
    },
    async listAllCheckpoints() {
      return []
    },
    async getCheckpoint() {
      return null
    },
    async putCheckpoint() {},
    async removeCheckpoint() {},
  }
}

async function openEmpty(opts?: { preferFlats?: boolean; tonality?: number }) {
  const repository = memoryRepository()
  setTagStudioServicesForTests(
    createTagStudioServices({
      repository,
      idGen: createSequentialIdGenerator(1),
      clock: createFixedClock(1_700_000_000_000),
    }),
  )
  vi.spyOn(
    await import('../lib/tagRoll/seedDefaultProjects'),
    'createTagRollDefaultProjects',
  ).mockReturnValue([])
  const store = useTagRollStore()
  const p = createEmptyTagRollProject({ title: 'Entry' })
  if (opts?.tonality != null) {
    p.tonality = opts.tonality
    p.preferFlats = !!opts.preferFlats
    p.keyMarkers = [
      {
        id: 'k0',
        tick: 0,
        tonality: opts.tonality,
        tonalityMode: 'major',
        preferFlats: !!opts.preferFlats,
      },
    ]
  }
  await repository.put(p)
  await store.openProject(p.id)
  const lead = store.current!.parts.find((x) => x.name === 'Lead')!
  store.setActivePart(lead.id)
  return { store, leadId: lead.id }
}

describe('tagRoll store note entry', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  afterEach(() => {
    setTagStudioServicesForTests(null)
    vi.restoreAllMocks()
  })

  it('enters a line: letters place notes, Tab advances, rests leave a gap', async () => {
    const { store, leadId } = await openEmpty()
    store.setNoteEntryActive(true)
    store.addDurationTicks = TAG_ROLL_PPQ
    store.setPlayheadTick(0, { snap: false })

    expect(store.enterNoteAtCursor('C')?.midi).toBeDefined()
    expect(store.selectedNoteIds).toHaveLength(1)
    expect(store.advanceEntryCursor()).toBe(TAG_ROLL_PPQ)
    expect(store.selectedNoteIds).toEqual([])

    // Rest: Tab with nothing selected advances by the entering duration.
    expect(store.advanceEntryCursor()).toBe(TAG_ROLL_PPQ * 2)

    store.enterNoteAtCursor('E')
    store.advanceEntryCursor()
    const notes = store.current!.notes.filter((n) => n.partId === leadId)
    expect(notes.map((n) => n.startTick)).toEqual([0, TAG_ROLL_PPQ * 2])
    expect(store.current!.view.playheadTick).toBe(TAG_ROLL_PPQ * 3)
  })

  it('uses the key signature and nearest octave for letters', async () => {
    const { store } = await openEmpty({ tonality: 10, preferFlats: true })
    store.setNoteEntryActive(true)
    store.setPlayheadTick(0, { snap: false })
    const first = store.enterNoteAtCursor('B')!
    expect(first.midi % 12).toBe(10)
    store.advanceEntryCursor()
    const second = store.enterNoteAtCursor('C')!
    expect(second.midi % 12).toBe(0)
    expect(Math.abs(second.midi - first.midi)).toBeLessThanOrEqual(6)
  })

  it('overwrites a note at the cursor and undoes in one step', async () => {
    const { store, leadId } = await openEmpty()
    store.setNoteEntryActive(true)
    store.setPlayheadTick(0, { snap: false })
    store.enterNoteAtCursor('C')
    store.setPlayheadTick(0, { snap: false })
    store.enterNoteAtCursor('D')
    const leadNotes = () => store.current!.notes.filter((n) => n.partId === leadId)
    expect(leadNotes()).toHaveLength(1)
    expect(leadNotes()[0]!.midi % 12).toBe(2)
    store.undo()
    expect(leadNotes()).toHaveLength(1)
    expect(leadNotes()[0]!.midi % 12).toBe(0)
  })

  it('steps scale tones, octaves, and slots', async () => {
    const { store } = await openEmpty()
    store.setNoteEntryActive(true)
    store.setPlayheadTick(0, { snap: false })
    const n = store.enterNoteAtCursor('E')!
    expect(store.stepSelectedScaleTone(1)).toBe(n.midi + 1)
    expect(store.shiftEntryOctave(1)).toBe(n.midi + 13)
    expect(store.nudgeEntryAccidental(1)).toBe(n.midi + 14)

    store.advanceEntryCursor()
    expect(store.stepEntrySlot(-1)).toBe(true)
    expect(store.current!.view.playheadTick).toBe(0)
    expect(store.selectedNoteIds).toEqual([n.id])
  })

  it('arms a pending accidental / octave when nothing is selected', async () => {
    const { store } = await openEmpty()
    store.setNoteEntryActive(true)
    store.setPlayheadTick(0, { snap: false })
    store.nudgeEntryAccidental(1)
    expect(store.entryAccidental).toBe(1)
    const n = store.enterNoteAtCursor('C')!
    expect(n.midi % 12).toBe(1)
    expect(store.entryAccidental).toBe(0)
  })
})
