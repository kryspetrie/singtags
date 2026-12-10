/**
 * Facade types for sheet mark positioning.
 * UI should nudge/clear via store methods that accept {@link SheetMarkSel},
 * not by editing layout maps / object.layout directly.
 *
 * Storage (implementation detail):
 * - chord → view.sheetChordMarkLayout
 * - lyric → view.sheetLyricMarkLayout
 * - rest → view.sheetRestLayout (staff degree)
 * - tempo / expr → object.layout on the musical entity
 */
export type SheetMarkSel =
  | {
      kind: 'chord'
      id: string
      spanId: string
      fallbackKey: string
    }
  | {
      kind: 'lyric'
      id: string
      noteId: string
      fallbackKey: string
    }
  | {
      kind: 'rest'
      id: string
      restKey: string
      /** Degree at selection time — base for first nudge if unset. */
      degree: number
    }
  | { kind: 'expr' | 'tempo'; id: string }

export function sheetMarkSelFromChord(box: {
  id: string
  spanId?: string
  fallbackKey?: string
}): SheetMarkSel {
  return {
    kind: 'chord',
    id: box.id,
    spanId: box.spanId ?? box.id,
    fallbackKey: box.fallbackKey ?? box.id,
  }
}

export function sheetMarkSelFromLyric(box: {
  id: string
  noteId: string
  fallbackKey: string
}): SheetMarkSel {
  return {
    kind: 'lyric',
    id: box.id,
    noteId: box.noteId,
    fallbackKey: box.fallbackKey,
  }
}

export function sheetMarkSelFromRest(box: {
  id: string
  restKey: string
  degree: number
}): SheetMarkSel {
  return {
    kind: 'rest',
    id: box.id,
    restKey: box.restKey,
    degree: box.degree,
  }
}

export function sheetMarkSelFromExpr(m: {
  id: string
  source: 'tempo' | 'expr' | string
}): SheetMarkSel {
  return {
    kind: m.source === 'tempo' ? 'tempo' : 'expr',
    id: m.id,
  }
}
