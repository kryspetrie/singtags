/**
 * CI floor for Auto Coach honest micros (no gold pillars).
 * Runs the Node harness once; fails if micro regresses below checked-in floors.
 *
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest'
import { readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import floor from './honestAutoFloor.json'

const SITE = resolve(import.meta.dirname, '../../../../../')
const LATEST = resolve(SITE, 'work/polecat-honest-loop/latest.json')
const SCRIPT = resolve(SITE, 'scripts/arranging/polecatHonestScore.mjs')

/**
 * The harness scores `polecats/<song>/pitch_studio.json`. Those auto-seeds were retired
 * (see `polecats/stacks_to_tag_studio.py`) and are no longer in the repo, so without them
 * the harness scores zero tags. Run this floor only where the inputs exist.
 */
function hasPitchStudioInputs(): boolean {
  const root = resolve(SITE, 'polecats')
  try {
    return readdirSync(root, { withFileTypes: true }).some(
      (d) => d.isDirectory() && existsSync(resolve(root, d.name, 'pitch_studio.json')),
    )
  } catch {
    return false
  }
}

describe('honest Auto floor', () => {
  it.skipIf(!hasPitchStudioInputs())(
    'pmnRootHit / timeHit stay above checked-in floors',
    () => {
      execFileSync(process.execPath, [SCRIPT, '--label', 'ci-floor'], {
        cwd: SITE,
        stdio: 'pipe',
        timeout: 180_000,
      })
      expect(existsSync(LATEST)).toBe(true)
      const latest = JSON.parse(readFileSync(LATEST, 'utf8')) as {
        micro: { pmnRootHit: number; timeHit: number }
      }
      const eps = floor.eps ?? 0.03
      expect(
        latest.micro.pmnRootHit,
        `pmnRootHit ${latest.micro.pmnRootHit} < floor ${floor.micro.pmnRootHit - eps}`,
      ).toBeGreaterThanOrEqual(floor.micro.pmnRootHit - eps)
      expect(
        latest.micro.timeHit,
        `timeHit ${latest.micro.timeHit} < floor ${floor.micro.timeHit - eps}`,
      ).toBeGreaterThanOrEqual(floor.micro.timeHit - eps)
    },
    200_000,
  )
})
