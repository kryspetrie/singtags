import { describe, expect, it } from 'vitest'
import {
  buildSheetRestMarkBoxes,
  clampSheetRestDegree,
  nudgeRestLayoutDegree,
  paintDyToRestDegreeDelta,
  patchRestLayoutDegree,
  restMarkKey,
  resolveRestLayoutDegree,
} from './sheetRestMarks'
import { pickRestPlacement, vexKeyToDegree } from './sheetScore/restPlacement'

describe('sheetRestMarks', () => {
  it('builds stable rest keys', () => {
    expect(restMarkKey('lead', 480, 240)).toBe('rest:lead:480:240')
  })

  it('resolves and nudges absolute degree', () => {
    const key = restMarkKey('tenor', 0, 480)
    let map = nudgeRestLayoutDegree({}, key, 35, 2)
    expect(resolveRestLayoutDegree(map, key)).toBe(37)
    map = nudgeRestLayoutDegree(map, key, 35, -1)
    expect(resolveRestLayoutDegree(map, key)).toBe(36)
    map = patchRestLayoutDegree(map, key, null)
    expect(resolveRestLayoutDegree(map, key)).toBeUndefined()
  })

  it('clamps extreme degrees', () => {
    expect(clampSheetRestDegree(999)).toBe(72)
    expect(clampSheetRestDegree(-99)).toBe(-8)
  })

  it('converts paint dy into degree steps with remainder', () => {
    const acc = { rem: 0 }
    // sizeScale 2 → step = 10 paint px per degree
    expect(paintDyToRestDegreeDelta(25, 2, acc)).toBe(-2)
    expect(acc.rem).toBe(5)
    expect(paintDyToRestDegreeDelta(5, 2, acc)).toBe(-1)
    expect(acc.rem).toBe(0)
  })

  it('scales laid-out rests into paint hit boxes', () => {
    const boxes = buildSheetRestMarkBoxes(
      [
        {
          restKey: 'rest:lead:0:480',
          partId: 'lead',
          startTick: 0,
          durationTicks: 480,
          degree: 30,
          x: 40,
          y: 50,
          halfW: 5,
          halfH: 8,
        },
      ],
      { sizeScale: 2 },
    )
    expect(boxes).toHaveLength(1)
    expect(boxes[0]!.left).toBe(70) // 80 - 10
    expect(boxes[0]!.top).toBe(84) // 100 - 16
    expect(boxes[0]!.width).toBe(20)
    expect(boxes[0]!.height).toBe(32)
  })
})

describe('pickRestPlacement forcedDegree', () => {
  it('honors user override for the staff key', () => {
    const place = pickRestPlacement({
      clef: 'treble',
      stemUp: true,
      startTick: 0,
      durationTicks: 480,
      occupants: [{ startTick: 0, durationTicks: 480, degree: 32 }],
      forcedDegree: 40,
    })
    expect(place.key).toMatch(/^[a-g]\/\d+$/i)
    expect(vexKeyToDegree(place.key)).toBe(40)
  })
})
