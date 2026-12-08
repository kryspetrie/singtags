/**
 * @vitest-environment happy-dom
 *
 * Diagnostic: measure autofix before/after on pristine example seeds.
 * Does not write files — use bakeSheetAutoFixBaselines.test.ts to persist.
 *
 *   npx vitest run src/lib/tagRoll/assessSheetAutoFix.probe.test.ts
 */
import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildGoldFromChart } from '../../domain/arranging/mixedChartGold/buildFromSeed'
import type { MixedChartGold } from '../../domain/arranging/mixedChartGold/types'
import {
  bakeSheetAutoFixBaseline,
  goldDocToDetectSegments,
  type SheetAutoFixBakeReport,
} from './sheetAutoFixBake'
import { loadMixedSeedProject, tagRollProjectToGoldChart } from './mixedChartGoldSeed'
import { normalizeTagRollProject } from './normalize'
import type { TagRollProject } from './types'

const __dirname = dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = resolve(__dirname, '../../..')
const REPO_ROOT = resolve(WEB_ROOT, '..')
const LILLY_REL = 'web/src/lib/tagRoll/defaultProjects/lillyMarleneV2.json'
const SEED_DIR_REL = 'web/public/tag-studio/polecat-mixed-seeds'
const GOLD_DIR = resolve(WEB_ROOT, 'src/domain/arranging/mixedChartGold/fixtures')

const POLECAT_IDS = [
  90001, 90002, 90003, 90004, 90005, 90006, 90007, 90008, 90009, 90010, 90011,
  90012,
] as const

function gitShowJson(relPath: string): unknown {
  const raw = execSync(`git show HEAD:${relPath}`, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  })
  return JSON.parse(raw)
}

function loadGold(tagId: number, project: TagRollProject): MixedChartGold {
  const fixturePath = join(GOLD_DIR, `${tagId}.json`)
  if (existsSync(fixturePath)) {
    return JSON.parse(readFileSync(fixturePath, 'utf8')) as MixedChartGold
  }
  return buildGoldFromChart({
    chart: tagRollProjectToGoldChart(project),
    tagId,
  })
}

function stripPriorBake(project: TagRollProject): TagRollProject {
  project.view.sheetMeasureLayout = {}
  project.view.sheetChordOffsetY = 0
  project.view.sheetExprOffsetY = 0
  project.view.sheetChordGap = 1
  project.view.sheetRampBandScale = 1
  // Keep seed top/system as published defaults; clear sketch so bake owns it.
  project.harmonySketch = []
  project.view.sheetShowSketchChords = false
  return project
}

function row(r: SheetAutoFixBakeReport & { sketchAfter?: number }): string {
  const delta = r.scoreBefore - r.scoreAfter
  const pct =
    r.scoreBefore > 0 ? `${Math.round((100 * delta) / r.scoreBefore)}%` : 'n/a'
  return [
    r.title.padEnd(48).slice(0, 48),
    String(Math.round(r.scoreBefore)).padStart(6),
    '→',
    String(Math.round(r.scoreAfter)).padStart(4),
    `(${pct})`.padStart(6),
    `t${r.troubleBefore.length}→${r.troubleAfter.length}`.padStart(7),
    r.globalApplied ? 'global' : 'local ',
    `p${r.passes}`,
    `m${r.measurePatchCount}`,
    r.sketchAfter != null ? `sk${r.sketchAfter}` : '',
  ].join(' ')
}

describe('assessSheetAutoFix (probe)', () => {
  it(
    'reports before/after autofix on pristine HEAD examples',
    async () => {
      const reports: Array<SheetAutoFixBakeReport & { sketchAfter?: number }> =
        []

      {
        const raw = gitShowJson(LILLY_REL)
        const project = normalizeTagRollProject(raw)
        expect(project).toBeTruthy()
        stripPriorBake(project!)
        const { project: baked, report } = await bakeSheetAutoFixBaseline(
          project!,
          { maxPasses: 3 },
        )
        reports.push({
          ...report,
          sketchAfter: baked.harmonySketch?.length ?? 0,
        })
      }

      for (const tagId of POLECAT_IDS) {
        const raw = gitShowJson(`${SEED_DIR_REL}/${tagId}.json`)
        const project = stripPriorBake(loadMixedSeedProject(raw))
        const gold = loadGold(tagId, project)
        const { project: baked, report } = await bakeSheetAutoFixBaseline(
          project,
          {
            detectSegments: goldDocToDetectSegments(gold, project),
            maxPasses: 3,
          },
        )
        reports.push({
          ...report,
          sketchAfter: baked.harmonySketch?.length ?? 0,
        })
      }

      const totalBefore = reports.reduce((s, r) => s + r.scoreBefore, 0)
      const totalAfter = reports.reduce((s, r) => s + r.scoreAfter, 0)
      const cleared = reports.filter((r) => r.scoreAfter === 0).length
      const improved = reports.filter((r) => r.scoreAfter < r.scoreBefore).length
      const withGlobal = reports.filter((r) => r.globalApplied).length

      // eslint-disable-next-line no-console
      console.log(
        [
          '',
          'title                                            before → after  cut  trouble  mode   pass patches sketch',
          ...reports.map(row),
          '',
          `totals: score ${Math.round(totalBefore)} → ${Math.round(totalAfter)} (${
            totalBefore > 0
              ? Math.round((100 * (totalBefore - totalAfter)) / totalBefore)
              : 0
          }% cut) · ${cleared}/${reports.length} fully clear · ${improved} improved · ${withGlobal} used global`,
          '',
        ].join('\n'),
      )

      expect(cleared).toBe(reports.length)
      expect(totalAfter).toBe(0)
    },
    180_000,
  )
})
