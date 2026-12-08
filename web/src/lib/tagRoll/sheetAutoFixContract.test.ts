/**
 * @vitest-environment happy-dom
 *
 * CI contract: Lilly + three polecat pilots bake to residual overlap score 0.
 * Does not write files — in-memory only.
 */
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildGoldFromChart } from '../../domain/arranging/mixedChartGold/buildFromSeed'
import type { MixedChartGold } from '../../domain/arranging/mixedChartGold/types'
import {
  bakeSheetAutoFixBaseline,
  goldDocToDetectSegments,
} from './sheetAutoFixBake'
import { loadMixedSeedProject, tagRollProjectToGoldChart } from './mixedChartGoldSeed'
import { normalizeTagRollProject } from './normalize'

const __dirname = dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = resolve(__dirname, '../../..')
const LILLY_PATH = resolve(
  WEB_ROOT,
  'src/lib/tagRoll/defaultProjects/lillyMarleneV2.json',
)
const SEED_DIR = resolve(WEB_ROOT, 'public/tag-studio/polecat-mixed-seeds')
const GOLD_DIR = resolve(WEB_ROOT, 'src/domain/arranging/mixedChartGold/fixtures')

const PILOTS = [90001, 90006, 90011] as const

function loadGold(tagId: number, project: ReturnType<typeof loadMixedSeedProject>) {
  const fixturePath = join(GOLD_DIR, `${tagId}.json`)
  if (existsSync(fixturePath)) {
    return JSON.parse(readFileSync(fixturePath, 'utf8')) as MixedChartGold
  }
  return buildGoldFromChart({
    chart: tagRollProjectToGoldChart(project),
    tagId,
  })
}

describe('sheetAutoFixContract', () => {
  it(
    'Lilly + pilots reach residual score 0 after bake',
    async () => {
      const lilly = normalizeTagRollProject(
        JSON.parse(readFileSync(LILLY_PATH, 'utf8')),
      )
      expect(lilly).toBeTruthy()
      // Strip existing baked patches so the contract exercises the solver.
      lilly!.view.sheetMeasureLayout = {}
      lilly!.view.sheetExprOffsetY = 0
      lilly!.view.sheetChordOffsetY = 0
      const lillyBake = await bakeSheetAutoFixBaseline(lilly!, { maxPasses: 3 })
      expect(lillyBake.report.scoreAfter).toBe(0)
      expect(lillyBake.report.troubleAfter).toEqual([])

      for (const tagId of PILOTS) {
        const path = join(SEED_DIR, `${tagId}.json`)
        const project = loadMixedSeedProject(
          JSON.parse(readFileSync(path, 'utf8')),
        )
        project.view.sheetMeasureLayout = {}
        project.view.sheetExprOffsetY = 0
        project.view.sheetChordOffsetY = 0
        const gold = loadGold(tagId, project)
        const bake = await bakeSheetAutoFixBaseline(project, {
          detectSegments: goldDocToDetectSegments(gold, project),
          maxPasses: 3,
        })
        expect(bake.report.scoreAfter, project.title).toBe(0)
        expect(bake.report.troubleAfter, project.title).toEqual([])
      }
    },
    120_000,
  )
})
