/**
 * SVG paint helpers for sheet chord marks.
 */
import { sheetChordLabelFontWeight } from './sheetFonts'
import type { SheetChordMarkBox, SheetChordMarkVariant } from './sheetChordMarksTypes'

const SVG_NS = 'http://www.w3.org/2000/svg'

function chordMarkFillStroke(variant: SheetChordMarkVariant): {
  fill: string
  stroke: string
  strokeDasharray?: string
  text: string
} {
  if (variant === 'sketch') {
    return { fill: '#e8f1f8', stroke: '#5a8fb8', text: '#143d5c' }
  }
  return { fill: '#f7f2e8', stroke: '#8a7a5a', strokeDasharray: '3 2', text: '#4a4030' }
}

/**
 * Draw chord mark boxes into an engraved sheet SVG (export / print).
 * Idempotent: replaces any prior `data-sheet-chord-marks` group.
 * Backgrounds are painted first, then all labels on top so text is never
 * covered by a later span rect.
 */
export function appendSheetChordMarksToSvg(
  svg: SVGSVGElement,
  boxes: readonly SheetChordMarkBox[],
  opts?: {
    boxHeight?: number
    fontSize?: number
    /** Format → Text font CSS stack (see {@link sheetTextFontCssStack}). */
    fontFamily?: string
  },
): void {
  svg.querySelector('[data-sheet-chord-marks]')?.remove()
  if (!boxes.length) return

  const boxH = opts?.boxHeight ?? 18
  const fontSize = opts?.fontSize ?? Math.max(9, Math.round(boxH * 0.62))
  const fontFamily =
    opts?.fontFamily?.trim() ||
    'Academico, Georgia, "Times New Roman", Times, serif'
  const root = document.createElementNS(SVG_NS, 'g')
  root.setAttribute('data-sheet-chord-marks', '1')
  root.setAttribute('class', 'sheet-chord-marks')

  const bgLayer = document.createElementNS(SVG_NS, 'g')
  bgLayer.setAttribute('data-chord-bg', '1')
  const textLayer = document.createElementNS(SVG_NS, 'g')
  textLayer.setAttribute('data-chord-text', '1')

  for (const box of boxes) {
    const colors = chordMarkFillStroke(box.variant)
    const style = box.markStyle ?? 'span'

    const rectH =
      style === 'boxed'
        ? Math.max(fontSize + 8, Math.round(boxH * 0.9))
        : boxH
    const rectTop =
      style === 'boxed' ? box.top + (boxH - rectH) / 2 : box.top
    const textInsetX =
      style === 'boxed' ? Math.max(4, Math.round(fontSize * 0.35)) : 2

    if (style !== 'off') {
      const rect = document.createElementNS(SVG_NS, 'rect')
      rect.setAttribute('data-chord-id', box.id)
      rect.setAttribute('x', String(box.left))
      rect.setAttribute('y', String(rectTop))
      rect.setAttribute('width', String(box.width))
      rect.setAttribute('height', String(rectH))
      rect.setAttribute('rx', style === 'boxed' ? '2' : '3')
      rect.setAttribute('ry', style === 'boxed' ? '2' : '3')
      if (style === 'boxed') {
        // Lead-sheet convention: hollow box, solid black border.
        rect.setAttribute('fill', 'none')
        rect.setAttribute('stroke', '#000000')
        rect.setAttribute('stroke-width', '1.25')
      } else {
        rect.setAttribute('fill', colors.fill)
        rect.setAttribute('stroke', colors.stroke)
        rect.setAttribute('stroke-width', '1')
        if (colors.strokeDasharray) {
          rect.setAttribute('stroke-dasharray', colors.strokeDasharray)
        }
      }
      bgLayer.appendChild(rect)
    }

    const text = document.createElementNS(SVG_NS, 'text')
    text.setAttribute('data-chord-id', box.id)
    // Boxed / off: left-align at onset; span: center in the duration band.
    if (style === 'span') {
      text.setAttribute('x', String(box.left + box.width / 2))
      text.setAttribute('text-anchor', 'middle')
    } else {
      text.setAttribute('x', String(box.left + textInsetX))
      text.setAttribute('text-anchor', 'start')
    }
    text.setAttribute('y', String(rectTop + rectH * 0.72))
    text.setAttribute('font-family', fontFamily)
    text.setAttribute('font-size', String(fontSize))
    text.setAttribute(
      'font-weight',
      sheetChordLabelFontWeight(box.variant, style),
    )
    text.setAttribute('fill', style === 'boxed' ? '#000000' : colors.text)
    text.textContent = box.label
    textLayer.appendChild(text)
  }

  root.appendChild(bgLayer)
  root.appendChild(textLayer)
  svg.appendChild(root)
}
