/**
 * @vitest-environment happy-dom
 *
 * Regression fence for Lilly Marlene (v2) dual-voice rests:
 * on-line half/whole keys, upper>lower lanes, stacked X (no stagger).
 */
import { describe, expect, it } from 'vitest'
import lilly from '../defaultProjects/lillyMarleneV2.json'
import { normalizeTagRollProject } from '../normalize'
import { ensureVexFonts, renderVexSheetScore } from './renderVexScore'
import {
  degreeToVexKey,
  isDegreeOnStaffLine,
  restDurationKind,
  vexKeyToDegree,
} from './restPlacement'
import { assignSheetStaves } from './assignStaves'
import { buildSheetRhythm } from './rhythmLayout'

describe('lilly rest regression fence', () => {
  it('keeps half/whole on staff lines, lanes ordered, dual rests stacked', async () => {
    const project = normalizeTagRollProject(lilly)
    const assignment = assignSheetStaves(project.parts, project.clefFamily, {
      melodyPartId: project.view.melodyPartId,
      notes: project.notes,
    })
    const events = buildSheetRhythm({
      assignment,
      notes: project.notes,
      lengthTicks: project.lengthTicks,
      timeSignature: project.timeSignature,
      ppq: project.ppq,
    })
    const partStaff = new Map<string, 'treble' | 'bass'>()
    const partVoice = new Map<string, 1 | 2>()
    for (const staff of assignment.staves) {
      const clef = staff.clef.startsWith('bass') ? 'bass' : 'treble'
      for (const v of staff.voices) {
        partStaff.set(v.partId, clef)
        partVoice.set(v.partId, v.voice)
      }
    }

    await ensureVexFonts()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const layout = await renderVexSheetScore({ host, project, pxPerBeat: 40 })

    const halfWhole = layout.restLaidOut.filter((r) => {
      const ev = events.find(
        (e) =>
          e.partId === r.partId &&
          e.startTick === r.startTick &&
          e.durationTicks === r.durationTicks &&
          e.concertMidi == null,
      )
      if (!ev) return false
      const kind = restDurationKind(ev.duration.type)
      return kind === 'half' || kind === 'whole'
    })
    expect(halfWhole.length).toBeGreaterThan(0)
    for (const r of halfWhole) {
      const clef = partStaff.get(r.partId) ?? 'treble'
      expect(
        isDegreeOnStaffLine(clef, r.degree),
        `${r.partId} ${degreeToVexKey(r.degree)}`,
      ).toBe(true)
    }

    // Same staff + overlapping tick → upper degree > lower; |Δx| ≤ 1.
    type Pair = { a: (typeof layout.restLaidOut)[0]; b: (typeof layout.restLaidOut)[0] }
    const pairs: Pair[] = []
    for (let i = 0; i < layout.restLaidOut.length; i++) {
      const a = layout.restLaidOut[i]!
      for (let j = i + 1; j < layout.restLaidOut.length; j++) {
        const b = layout.restLaidOut[j]!
        if (partStaff.get(a.partId) !== partStaff.get(b.partId)) continue
        const a0 = a.startTick
        const a1 = a.startTick + a.durationTicks
        const b0 = b.startTick
        const b1 = b.startTick + b.durationTicks
        if (!(a0 < b1 && b0 < a1)) continue
        pairs.push({ a, b })
      }
    }
    expect(pairs.length).toBeGreaterThan(0)
    for (const { a, b } of pairs) {
      const va = partVoice.get(a.partId) ?? 1
      const vb = partVoice.get(b.partId) ?? 1
      if (va === vb) continue
      const upper = va === 1 ? a : b
      const lower = va === 1 ? b : a
      expect(
        upper.degree,
        `lane ${upper.partId}/${lower.partId} t=${a.startTick}`,
      ).toBeGreaterThan(lower.degree)
      expect(
        Math.abs(a.x - b.x),
        `stack X ${a.partId}/${b.partId} t=${a.startTick} (${degreeToVexKey(a.degree)} vs ${degreeToVexKey(b.degree)})`,
      ).toBeLessThanOrEqual(1)
    }

    // Measure 2: tenor half rest must clear lead’s written C5 (escape to f/5).
    const tenorId = project.parts.find((p) => p.name === 'Tenor')?.id
    const m2TenorHalf = layout.restLaidOut.find(
      (r) => r.partId === tenorId && r.startTick === 1920 && r.durationTicks === 960,
    )
    expect(m2TenorHalf, 'tenor half rest at m2').toBeTruthy()
    expect(degreeToVexKey(m2TenorHalf!.degree)).toBe('f/5')

    host.remove()
  }, 30000)

  it('unit: staff-line helper matches treble/bass lines', () => {
    expect(isDegreeOnStaffLine('treble', vexKeyToDegree('d/5'))).toBe(true)
    expect(isDegreeOnStaffLine('treble', vexKeyToDegree('e/5'))).toBe(false)
    expect(isDegreeOnStaffLine('bass', vexKeyToDegree('f/3'))).toBe(true)
    expect(isDegreeOnStaffLine('bass', vexKeyToDegree('e/3'))).toBe(false)
  })
})
