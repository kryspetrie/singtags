/** Named checkpoint actions for the open Tag Studio project. */

import { ref } from 'vue'
import {
  applyCheckpointToProject,
  createProjectFromNamedCheckpoint,
  deleteNamedCheckpoint,
  listCheckpointsForProject,
  loadCheckpoint,
  saveNamedCheckpoint,
  updateNamedCheckpointMeta,
} from '../../application/tagRoll/checkpoints'
import type {
  TagRollCheckpointMetaPatch,
  TagRollCheckpointSummary,
} from '../../lib/tagRoll/checkpoints'
import { checkpointSummary } from '../../lib/tagRoll/checkpoints'
import { hydrateProjectMix } from '../../lib/tagRoll/mix'
import type { TagRollProject } from '../../lib/tagRoll/types'
import { lazyFn, type StoreDeps } from './deps'
import { svc } from './runtime'

export function createTagRollCheckpointActions(deps: StoreDeps) {
  const busy = deps.busy
  const clearNoteSelection = lazyFn(() => deps.clearNoteSelection)
  const current = deps.current
  const error = deps.error
  const persistNow = lazyFn(() => deps.persistNow)
  const pushHistory = lazyFn(() => deps.pushHistory)
  const redoStack = deps.redoStack
  const refreshList = lazyFn(() => deps.refreshList)
  const scheduleSave = lazyFn(() => deps.scheduleSave)
  const selectedExpressionId = deps.selectedExpressionId
  const selectedTupletId = deps.selectedTupletId
  const undoStack = deps.undoStack

  const checkpoints = ref<TagRollCheckpointSummary[]>([])
  const checkpointsBusy = ref(false)

  async function refreshCheckpoints(): Promise<void> {
    const p = current.value as TagRollProject | null
    if (!p) {
      checkpoints.value = []
      return
    }
    try {
      checkpoints.value = await listCheckpointsForProject(svc().repository, p.id)
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to load checkpoints'
      checkpoints.value = []
    }
  }

  async function saveCheckpoint(
    name: string,
    opts?: { description?: string },
  ): Promise<TagRollCheckpointSummary | null> {
    const p = current.value as TagRollProject | null
    if (!p) throw new Error('No project open')
    const trimmed = name.trim()
    if (!trimmed) throw new Error('Name this checkpoint first')
    checkpointsBusy.value = true
    try {
      await persistNow()
      const live = current.value as TagRollProject | null
      if (!live) throw new Error('No project open')
      const record = await saveNamedCheckpoint(
        svc().repository,
        live,
        trimmed,
        svc().clock,
        { description: opts?.description },
      )
      await refreshCheckpoints()
      error.value = null
      return checkpointSummary(record)
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to save checkpoint'
      throw e
    } finally {
      checkpointsBusy.value = false
    }
  }

  async function updateCheckpointDetails(
    id: string,
    patch: TagRollCheckpointMetaPatch,
  ): Promise<TagRollCheckpointSummary> {
    checkpointsBusy.value = true
    try {
      const record = await updateNamedCheckpointMeta(
        svc().repository,
        id,
        patch,
        svc().clock,
      )
      await refreshCheckpoints()
      error.value = null
      return checkpointSummary(record)
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to update checkpoint'
      throw e
    } finally {
      checkpointsBusy.value = false
    }
  }

  async function restoreCheckpoint(id: string): Promise<void> {
    const p = current.value as TagRollProject | null
    if (!p) throw new Error('No project open')
    checkpointsBusy.value = true
    busy.value = true
    try {
      const checkpoint = await loadCheckpoint(svc().repository, id)
      pushHistory()
      const next = applyCheckpointToProject(p, checkpoint)
      current.value = {
        ...next,
        mix: hydrateProjectMix(next.parts, next.mix),
      }
      clearNoteSelection()
      selectedExpressionId.value = null
      selectedTupletId.value = null
      scheduleSave()
      error.value = null
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to restore checkpoint'
      throw e
    } finally {
      busy.value = false
      checkpointsBusy.value = false
    }
  }

  async function removeCheckpoint(id: string): Promise<void> {
    checkpointsBusy.value = true
    try {
      await deleteNamedCheckpoint(svc().repository, id)
      await refreshCheckpoints()
      error.value = null
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to delete checkpoint'
      throw e
    } finally {
      checkpointsBusy.value = false
    }
  }

  async function createProjectFromCheckpoint(
    id: string,
    opts?: { title?: string },
  ): Promise<TagRollProject> {
    checkpointsBusy.value = true
    busy.value = true
    try {
      const checkpoint = await loadCheckpoint(svc().repository, id)
      const saved = await createProjectFromNamedCheckpoint(
        svc().repository,
        checkpoint,
        svc().clock,
        opts,
      )
      current.value = {
        ...saved,
        mix: hydrateProjectMix(saved.parts, saved.mix),
      }
      clearNoteSelection()
      selectedExpressionId.value = null
      selectedTupletId.value = null
      undoStack.value = []
      redoStack.value = []
      await refreshList()
      await refreshCheckpoints()
      error.value = null
      return saved
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to create project from checkpoint'
      throw e
    } finally {
      busy.value = false
      checkpointsBusy.value = false
    }
  }

  const actions = {
    refreshCheckpoints,
    saveCheckpoint,
    updateCheckpointDetails,
    restoreCheckpoint,
    removeCheckpoint,
    createProjectFromCheckpoint,
  }
  Object.assign(deps, { ...actions, checkpoints, checkpointsBusy })

  function bindWatches(): void {}

  return {
    actions,
    bindWatches,
    checkpoints,
    checkpointsBusy,
  }
}
