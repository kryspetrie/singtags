/**
 * @vitest-environment happy-dom
 *
 * Format gestures coalesce into a single undo step.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ref } from 'vue'
import {
  createFixedClock,
  createSequentialIdGenerator,
} from '../../adapters/system/systemServices'
import {
  createTagStudioServices,
  setTagStudioServicesForTests,
} from '../../composition/tagStudio'
import { createEmptyTagRollProject } from '../../lib/tagRoll/normalize'
import type { TagRollDocumentSnapshot } from '../../lib/tagRoll/history'
import type { StoreDeps } from './deps'
import { createTagRollHistoryActions } from './history'

describe('format gesture history coalesce', () => {
  beforeEach(() => {
    setTagStudioServicesForTests(
      createTagStudioServices({
        repository: {
          async list() {
            return []
          },
          async get() {
            return null
          },
          async put() {},
          async remove() {},
          async getHistory(projectId: string) {
            return { projectId, undo: [], redo: [], updatedAt: 0 }
          },
          async putHistory() {},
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
        } as never,
        idGen: createSequentialIdGenerator(1),
        clock: createFixedClock(1_700_000_000_000),
      }),
    )
  })

  afterEach(() => {
    setTagStudioServicesForTests(null)
  })

  function harness() {
    const project = createEmptyTagRollProject({ title: 'Gesture' })
    project.view.sheetChordOffsetY = 0
    const current = ref(project)
    const undoStack = ref<TagRollDocumentSnapshot[]>([])
    const redoStack = ref<TagRollDocumentSnapshot[]>([])
    const deps: StoreDeps = {
      current,
      undoStack,
      redoStack,
      slots: { historyTimer: null },
      selectedExpressionId: ref(null),
      clearNoteSelection: () => {},
      scheduleSave: () => {},
    }
    return { project, undoStack, history: createTagRollHistoryActions(deps).actions }
  }

  it('beginFormatGesture checkpoints once; pushFormatHistory is silent until end', () => {
    const { project, undoStack, history } = harness()

    history.beginFormatGesture()
    expect(undoStack.value).toHaveLength(1)

    project.view.sheetChordOffsetY = -4
    history.pushFormatHistory()
    project.view.sheetChordOffsetY = -8
    history.pushFormatHistory()
    expect(undoStack.value).toHaveLength(1)

    history.endFormatGesture()
    history.pushFormatHistory()
    expect(undoStack.value).toHaveLength(2)
  })

  it('nested beginFormatGesture does not double-push', () => {
    const { undoStack, history } = harness()
    history.beginFormatGesture()
    history.beginFormatGesture()
    expect(undoStack.value).toHaveLength(1)
    history.endFormatGesture()
  })
})
