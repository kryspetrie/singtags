import { describe, expect, it } from 'vitest'
import { APP_STATE_LOCAL_KEYS, buildAppStateBackup, parseAppStateBackup } from './appStateBackup'
import {
  documentConflictCopyNote,
  documentMergeStats,
  mergeProjectsKeepingConflictCopies,
  mergeUserDocuments,
  parseUserDocuments,
} from './userDocuments'

describe('user documents', () => {
  it('ignores backups that never stored documents', () => {
    expect(parseUserDocuments(undefined)).toBeUndefined()
    expect(parseUserDocuments({})).toBeUndefined()
    const file = buildAppStateBackup(
      { records: [], collections: [], practice: { order: [], autoAdvance: false } },
      false,
    )
    expect(parseAppStateBackup(file).documents).toBeUndefined()
    expect(APP_STATE_LOCAL_KEYS).toContain('singtags.roulette.v1')
    expect(APP_STATE_LOCAL_KEYS).toContain('singtags.labs.tagStudio.enabled.v1')
  })

  it('keeps the newer copy of a project and unions ids', () => {
    const local = parseUserDocuments({
      tagStudio: {
        projects: [
          { id: 'a', updatedAt: 2, title: 'local' },
          { id: 'b', updatedAt: 1, title: 'only-local' },
        ],
      },
    })
    const cloud = parseUserDocuments({
      tagStudio: {
        projects: [
          { id: 'a', updatedAt: 5, title: 'cloud' },
          { id: 'c', updatedAt: 1, title: 'only-cloud' },
        ],
      },
    })
    const merged = mergeUserDocuments(local, cloud)
    const titles = Object.fromEntries(
      (merged?.tagStudio.projects ?? []).map((project) => [project.id, project.title]),
    )
    expect(titles).toEqual({ a: 'cloud', b: 'only-local', c: 'only-cloud' })
  })

  it('unions My Library prefs entryOrder across devices', () => {
    const local = parseUserDocuments({
      library: { prefs: { id: 'prefs', entryOrder: ['a', 'b'] } },
    })
    const cloud = parseUserDocuments({
      library: { prefs: { id: 'prefs', entryOrder: ['c', 'a'] } },
    })
    expect(mergeUserDocuments(local, cloud)?.library.prefs?.entryOrder).toEqual(['c', 'a', 'b'])
  })

  it('keeps a conflict copy when the same Tag Studio id diverged', () => {
    const local = parseUserDocuments({
      tagStudio: {
        projects: [{ id: 'p1', title: 'Local edit', updatedAt: 20, notes: 'L' }],
      },
    })
    const cloud = parseUserDocuments({
      tagStudio: {
        projects: [{ id: 'p1', title: 'Cloud edit', updatedAt: 10, notes: 'C' }],
      },
    })
    const merged = mergeUserDocuments(local, cloud)
    const projects = merged?.tagStudio.projects ?? []
    expect(documentMergeStats.conflictCopies).toBe(1)
    expect(documentConflictCopyNote()).toMatch(/conflict copy/i)
    expect(projects).toHaveLength(2)
    const winner = projects.find((p) => p.id === 'p1')
    const copy = projects.find((p) => p.id !== 'p1')
    expect(winner?.title).toBe('Local edit')
    expect(copy?.title).toMatch(/conflict copy/i)
    expect(copy?.title).toMatch(/Cloud edit/)
  })

  it('does not double-fork when rematching Drive after a conflict copy exists', () => {
    let n = 0
    const newId = () => `fork-${++n}`
    const cloud = [{ id: 'p1', title: 'Old', updatedAt: 10, body: 'old' }]
    const first = mergeProjectsKeepingConflictCopies(
      [{ id: 'p1', title: 'New', updatedAt: 20, body: 'new' }],
      cloud,
      newId,
    )
    expect(first.filter((p) => p.title.includes('conflict copy'))).toHaveLength(1)
    const second = mergeProjectsKeepingConflictCopies(first, cloud, newId)
    expect(second.filter((p) => p.title.includes('conflict copy'))).toHaveLength(1)
    expect(second.some((p) => p.id === 'fork-2')).toBe(false)
  })
})
