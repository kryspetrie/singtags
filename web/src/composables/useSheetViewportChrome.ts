/**
 * Sheet viewport layout chrome: title band, page margins, scroller styles.
 */
import { computed, type ComputedRef, type Ref } from 'vue'
import {
  estimateSheetTitleBandPx,
  normalizeSheetPageNumberAlign,
  SHEET_PAGE_NUMBER_SIZE_DEFAULT,
  sheetPageEdgeMarginsPx,
  sheetPageNumberSizePtToPx,
} from '../lib/tagRoll/sheetFormat'
import { sheetTextFontCssStack } from '../lib/tagRoll/sheetFonts'
import { SHEET_SCREEN_RENDER_RATIO } from '../lib/tagRoll/sheetPage'
import type { TagRollProject } from '../lib/tagRoll/types'
import type { VexScoreLayoutResult } from '../lib/tagRoll/sheetScore/renderVexScore'

const RULER_H = 28

export function useSheetViewportChrome(opts: {
  project: Ref<TagRollProject> | ComputedRef<TagRollProject>
  layout: Ref<VexScoreLayoutResult | null>
  hasMetaHeader: ComputedRef<boolean>
  hasMetaFooter: ComputedRef<boolean>
  isPageLayout: ComputedRef<boolean>
  previewMode: ComputedRef<boolean>
  sheetSizeScale: ComputedRef<number>
  scrollerZoom: ComputedRef<number>
  scrollX: ComputedRef<number>
  scrollY: ComputedRef<number>
  cssW: Ref<number>
  cssH: Ref<number>
}) {
  const project = computed(() => opts.project.value)
  const layout = opts.layout
  const hasMetaHeader = opts.hasMetaHeader
  const hasMetaFooter = opts.hasMetaFooter
  const isPageLayout = opts.isPageLayout
  const previewMode = opts.previewMode
  const sheetSizeScale = opts.sheetSizeScale
  const scrollerZoom = opts.scrollerZoom
  const scrollX = opts.scrollX
  const scrollY = opts.scrollY
  const cssW = opts.cssW
  const cssH = opts.cssH

/** Title band reserved in the score (page 1 / strip). 0 when header off. */
const titleBandPx = computed(() =>
  estimateSheetTitleBandPx(project.value, hasMetaHeader.value, sheetSizeScale.value),
)

/** Format Size in paint space (supersampled; CSS zoom brings it back to screen). */
const sheetSizeStyle = computed(
  () =>
    ({
      '--sheet-size': String(sheetSizeScale.value * SHEET_SCREEN_RENDER_RATIO),
    }) as Record<string, string>,
)

/**
 * Extra scroll chrome above the SVG host (paint-space px before scrollerZoom).
 * Page mode: title sits inside page 1 (already in layout height) — don't double-count.
 * Continuous: title sits above the SVG strip.
 */
const metaHeaderH = computed(() =>
  isPageLayout.value ? 0 : titleBandPx.value * SHEET_SCREEN_RENDER_RATIO,
)
const metaFooterH = computed(() =>
  hasMetaFooter.value && !isPageLayout.value
    ? Math.round(36 * sheetSizeScale.value * SHEET_SCREEN_RENDER_RATIO)
    : 0,
)

/** Screen-space score height (paint layout × scroller zoom). */
const scoreContentH = computed(() => {
  const h = layout.value?.height ?? 0
  return (h + metaHeaderH.value + metaFooterH.value) * scrollerZoom.value
})

/** Screen-space score width. */
const scoreContentW = computed(
  () => (layout.value?.width ?? 0) * scrollerZoom.value,
)

/**
 * Page-edge margins in paint-space px (inside the supersampled scroller).
 * Score engraving uses dpi×SHEET_SCREEN_RENDER_RATIO; overlay HTML must match.
 */
const pageEdgeMarginsPx = computed(() => {
  const baseDpi = project.value.view.sheetPageDpi ?? 144
  return sheetPageEdgeMarginsPx({
    ...project.value.view,
    sheetPageDpi: baseDpi * SHEET_SCREEN_RENDER_RATIO,
  })
})

function edgeBox(w: number, extra: Record<string, string> = {}) {
  const m = pageEdgeMarginsPx.value
  return {
    left: `${m.left}px`,
    width: `${Math.max(0, w - m.left - m.right)}px`,
    boxSizing: 'border-box' as const,
    ...extra,
  }
}
const pageTitleStyle = computed(() =>
  edgeBox(layout.value?.pages[0]?.width ?? 816 * SHEET_SCREEN_RENDER_RATIO, {
    top: `${pageEdgeMarginsPx.value.top}px`,
    // Match headerBandPx reserved in renderVexSheetScore (paint space).
    height: `${titleBandPx.value * SHEET_SCREEN_RENDER_RATIO}px`,
  }),
)
const pageFooterStyle = computed(() => {
  const pages = layout.value?.pages
  if (!pages?.length) return {}
  const last = pages[pages.length - 1]!
  const bottom = Math.max(
    28 * SHEET_SCREEN_RENDER_RATIO,
    pageEdgeMarginsPx.value.bottom,
  )
  return edgeBox(last.width, {
    transform: `translate(0, ${last.y + last.height - bottom}px)`,
  })
})
const continuousMetaPadStyle = computed(() => {
  const m = pageEdgeMarginsPx.value
  return {
    paddingLeft: `${m.left}px`,
    paddingRight: `${m.right}px`,
    paddingTop: `${m.top}px`,
    boxSizing: 'border-box' as const,
  }
})

const showPageNumbers = computed(
  () => isPageLayout.value && project.value.view.sheetShowPageNumbers !== false,
)

const pageNumberAlign = computed(() =>
  normalizeSheetPageNumberAlign(project.value.view.sheetPageNumberAlign),
)

/** Paint-space font size so CSS zoom lands at the configured point size on screen. */
const pageNumberStyle = computed(() => {
  const pt =
    project.value.view.sheetPageNumberSize ?? SHEET_PAGE_NUMBER_SIZE_DEFAULT
  const screenPx = sheetPageNumberSizePtToPx(pt)
  const inset = 10 * SHEET_SCREEN_RENDER_RATIO
  const bottom = 8 * SHEET_SCREEN_RENDER_RATIO
  const align = pageNumberAlign.value
  const pos: Record<string, string> = {
    fontSize: `${screenPx * SHEET_SCREEN_RENDER_RATIO}px`,
    bottom: `${bottom}px`,
  }
  if (align === 'left') {
    pos.left = `${inset}px`
    pos.right = 'auto'
    pos.textAlign = 'left'
    pos.transform = 'none'
  } else if (align === 'center') {
    pos.left = '50%'
    pos.right = 'auto'
    pos.textAlign = 'center'
    pos.transform = 'translateX(-50%)'
  } else {
    pos.right = `${inset}px`
    pos.left = 'auto'
    pos.textAlign = 'right'
    pos.transform = 'none'
  }
  return pos
})

/** Horizontal offset so a narrow page sits centered (page layout only). */
const centerPadX = computed(() => {
  if (!isPageLayout.value) return 0
  const w = scoreContentW.value
  if (w <= 0 || w >= cssW.value) return 0
  return Math.floor((cssW.value - w) / 2)
})

/** Vertical offset so a short score sits centered in the viewport. */
const centerPadY = computed(() => {
  if (previewMode.value) return 0
  const h = scoreContentH.value
  const avail = Math.max(0, cssH.value - RULER_H)
  if (h <= 0 || h >= avail) return 0
  return Math.floor((avail - h) / 2)
})

/** Ruler strip height — hidden in print preview. */
const rulerH = computed(() => (previewMode.value ? 0 : RULER_H))

/** Content-sized wrap for overlay preview (parent scrolls the full score). */
const previewWrapStyle = computed(() => {
  if (!previewMode.value) return undefined
  const h = Math.max(1, Math.ceil(scoreContentH.value))
  // At least as wide as the parent so centerPadX can center the Letter page.
  const w = Math.max(1, Math.ceil(scoreContentW.value), cssW.value)
  return {
    height: `${h}px`,
    width: `${w}px`,
    maxWidth: '100%',
  } as Record<string, string>
})

/** Format → Text font for HTML title / chords / expr (matches SVG + print). */
const wrapStyle = computed(() => {
  const font = {
    '--sheet-text-font': sheetTextFontCssStack(project.value.view.sheetTextFont),
  } as Record<string, string>
  return previewWrapStyle.value
    ? { ...previewWrapStyle.value, ...font }
    : font
})

/**
 * Pan/center are screen px; CSS `zoom` means `translate` is pre-zoom (paint)
 * space — convert so the page actually centers instead of sitting left.
 */
const scrollerStyle = computed(() => {
  const z = scrollerZoom.value || 1
  const tx = (centerPadX.value - scrollX.value) / z
  const ty = (centerPadY.value - scrollY.value) / z
  return {
    transform: `translate(${tx}px, ${ty}px)`,
    transformOrigin: '0 0',
    zoom: String(z),
    // Preview hides the ruler; don't leave a 28px gap that clips the title band.
    ...(previewMode.value ? { top: '0px' } : {}),
  } as Record<string, string>
})


  return {
    titleBandPx,
    sheetSizeStyle,
    metaHeaderH,
    metaFooterH,
    scoreContentH,
    scoreContentW,
    pageEdgeMarginsPx,
    pageTitleStyle,
    pageFooterStyle,
    continuousMetaPadStyle,
    showPageNumbers,
    pageNumberAlign,
    pageNumberStyle,
    centerPadX,
    centerPadY,
    rulerH,
    previewWrapStyle,
    wrapStyle,
    scrollerStyle,
  }
}
