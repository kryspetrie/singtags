export interface NoteEntrySlotRect {
  /** Left edge of the slot (screen px). */
  x0: number
  /** Right edge of the slot (screen px). */
  x1: number
  top: number
  bottom: number
  /** Viewport width — the slot is skipped when fully off-screen. */
  viewWidth: number
  color: string
}

/** Shade the slot the next typed note fills, with a dashed end line. */
export function drawNoteEntrySlot(ctx: CanvasRenderingContext2D, r: NoteEntrySlotRect): void {
  if (r.x1 < 0 || r.x0 > r.viewWidth) return
  ctx.save()
  ctx.fillStyle = r.color
  ctx.globalAlpha = 0.14
  ctx.fillRect(r.x0, r.top, Math.max(2, r.x1 - r.x0), r.bottom - r.top)
  ctx.globalAlpha = 0.6
  ctx.strokeStyle = r.color
  ctx.lineWidth = 1
  ctx.setLineDash([4, 3])
  ctx.beginPath()
  ctx.moveTo(r.x1 + 0.5, r.top)
  ctx.lineTo(r.x1 + 0.5, r.bottom)
  ctx.stroke()
  ctx.restore()
}
