/** Convert screen-pixel pointer deltas into sheet overlay layout pixels. */
export function screenDeltaToLayoutDelta(
  screenDx: number,
  screenDy: number,
  scrollerZoom: number,
): { dx: number; dy: number } {
  const z = scrollerZoom > 0 ? scrollerZoom : 1
  return { dx: screenDx / z, dy: screenDy / z }
}
