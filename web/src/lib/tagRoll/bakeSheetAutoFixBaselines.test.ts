/**
 * @vitest-environment happy-dom
 *
 * Run sheet auto-fix over example seeds and write updated view baselines.
 * Spacing only — does not inject locked sketch chords (those belong to Sketch/Detected).
 *
 *   npx vitest run src/lib/tagRoll/bakeSheetAutoFixBaselines.test.ts
 */
import { execSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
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
import { serializeTagRollProjectJson } from './projectJson'
import type { TagRollProject } from './types'

const __dirname = dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = resolve(__dirname, '../../..')
const REPO_ROOT = resolve(WEB_ROOT, '..')
const LILLY_PATH = resolve(
  WEB_ROOT,
  'src/lib/tagRoll/defaultProjects/lillyMarleneV2.json',
)
const LILLY_REL = 'web/src/lib/tagRoll/defaultProjects/lillyMarleneV2.json'
const SEED_DIR = resolve(WEB_ROOT, 'public/tag-studio/polecat-mixed-seeds')
const SEED_DIR_REL = 'web/public/tag-studio/polecat-mixed-seeds'
const GOLD_DIR = resolve(WEB_ROOT, 'src/domain/arranging/mixedChartGold/fixtures')
const OVERRIDE_DIR = resolve(WEB_ROOT, '../polecats/mixed-musicxml/tagroll-overrides')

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

function writeProject(path: string, project: TagRollProject, rawIdTitle: {
  id?: string
  title?: string
  createdAt?: number
}): void {
  const serialized = serializeTagRollProjectJson(project)
  const out = {
    ...serialized,
    id: rawIdTitle.id ?? serialized.id,
    title: rawIdTitle.title ?? serialized.title,
    localEntryId: null,
    createdAt: rawIdTitle.createdAt ?? serialized.createdAt,
    updatedAt: Date.now(),
  }
  writeFileSync(path, `${JSON.stringify(out, null, 2)}\n`)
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

function summarize(report: SheetAutoFixBakeReport): string {
  return [
    report.title,
    `score ${report.scoreBefore.toFixed(0)}→${report.scoreAfter.toFixed(0)}`,
    `trouble ${report.troubleBefore.length}→${report.troubleAfter.length}`,
    `passes ${report.passes}`,
    report.globalApplied ? 'global' : 'no-global',
    `patches ${report.measurePatchCount}`,
  ].join(' | ')
}

describe('bakeSheetAutoFixBaselines', () => {
  it(
    'runs auto-fix on Lilly + polecat mixed seeds and saves view baselines',
    async () => {
      const reports: SheetAutoFixBakeReport[] = []

      {
        const raw = gitShowJson(LILLY_REL) as TagRollProject
        const project = normalizeTagRollProject(raw)
        expect(project, 'lilly normalize').toBeTruthy()
        const { project: baked, report } = await bakeSheetAutoFixBaseline(project!, {
          maxPasses: 3,
        })
        writeProject(LILLY_PATH, baked, raw)
        reports.push(report)
      }

      for (const tagId of POLECAT_IDS) {
        const path = join(SEED_DIR, `${tagId}.json`)
        const raw = gitShowJson(`${SEED_DIR_REL}/${tagId}.json`) as TagRollProject
        const project = loadMixedSeedProject(raw)
        const gold = loadGold(tagId, project)
        const detectSegments = goldDocToDetectSegments(gold, project)
        expect(detectSegments.length).toBeGreaterThan(0)

        // Gold segments inform overlap pressure during bake only — not written back.
        const { project: baked, report } = await bakeSheetAutoFixBaseline(project, {
          detectSegments,
          maxPasses: 3,
        })
        // Restore published sketch / Detected flags and empty sketch from HEAD.
        baked.harmonySketch = Array.isArray(raw.harmonySketch) ? raw.harmonySketch : []
        baked.view.sheetShowSketchChords = raw.view?.sheetShowSketchChords === true
        baked.view.sheetShowDetectedChords = raw.view?.sheetShowDetectedChords === true
        writeProject(path, baked, raw)

        const overridePath = join(OVERRIDE_DIR, `${tagId}.json`)
        if (existsSync(overridePath)) {
          const ov = JSON.parse(readFileSync(overridePath, 'utf8')) as TagRollProject
          writeProject(
            overridePath,
            {
              ...baked,
              harmonySketch: Array.isArray(ov.harmonySketch) ? ov.harmonySketch : [],
            },
            ov,
          )
        }

        reports.push(report)
      }

      // eslint-disable-next-line no-console
      console.log(
        '\nSheet auto-fix baselines:\n' +
          reports.map((r) => `  ${summarize(r)}`).join('\n'),
      )

      for (const r of reports) {
        expect(r.scoreAfter, r.title).toBe(0)
        expect(r.troubleAfter, r.title).toEqual([])
      }
    },
    180_000,
  )
})
