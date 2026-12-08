/**
 * Facade types for sheet mark positioning.
 * UI should nudge/clear via store methods that accept {@link SheetMarkSel},
 * not by editing `sheetChordMarkLayout` / expression.layout directly.
 *
 * Storage (implementation detail):
 * - chord → view.sheetChordMarkLayout
 * - tempo / expr → object.layout on the musical entity
 */
export type SheetMarkSel =
  | {
      kind: 'chord'
      id: string
      spanId: string
      fallbackKey: string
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

export function sheetMarkSelFromExpr(m: {
  id: string
  source: 'tempo' | 'expr' | string
}): SheetMarkSel {
  return {
    kind: m.source === 'tempo' ? 'tempo' : 'expr',
    id: m.id,
  }
}
