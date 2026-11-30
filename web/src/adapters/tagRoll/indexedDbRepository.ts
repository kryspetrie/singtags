import {
  deleteTagRollCheckpoint,
  deleteTagRollProject,
  getTagRollCheckpoint,
  getTagRollHistory,
  getTagRollProject,
  listAllTagRollCheckpoints,
  listTagRollCheckpoints,
  listTagRollProjects,
  putTagRollCheckpoint,
  putTagRollHistory,
  putTagRollProject,
} from '../../offline/tagRollDb'
import type { TagRollRepository } from '../../ports/TagRollRepository'

/** Adapter: IndexedDB Tag Studio repository. */
export function createIndexedDbTagRollRepository(): TagRollRepository {
  return {
    list: listTagRollProjects,
    get: getTagRollProject,
    put: putTagRollProject,
    remove: deleteTagRollProject,
    getHistory: getTagRollHistory,
    putHistory: putTagRollHistory,
    listCheckpoints: listTagRollCheckpoints,
    listAllCheckpoints: listAllTagRollCheckpoints,
    getCheckpoint: getTagRollCheckpoint,
    putCheckpoint: putTagRollCheckpoint,
    removeCheckpoint: deleteTagRollCheckpoint,
  }
}
