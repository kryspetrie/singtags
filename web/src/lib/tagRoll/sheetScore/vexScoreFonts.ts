/**
 * Lazy-load and configure VexFlow / sheet text fonts.
 */
import { VexFlow } from 'vexflow'

let fontsKey: string | null = null
let fontsReady: Promise<void> | null = null

export function ensureVexFonts(music = 'Bravura', text = 'Academico'): Promise<void> {
  const key = `${music}|${text}`
  if (fontsReady && fontsKey === key) return fontsReady
  fontsKey = key
  fontsReady = (async () => {
    const { configureSheetFontHost, ensureSheetTextCssFontFaces } = await import(
      '../sheetFontAssets'
    )
    const { sheetTextFontIdFromVexName } = await import('../sheetFonts')
    configureSheetFontHost()
    // happy-dom / some test envs lack FontFace — still set module fonts.
    if (typeof FontFace !== 'undefined') {
      await VexFlow.loadFonts(music, text)
      // HTML overlays + lyric weight need Format text faces as CSS FontFaces.
      await ensureSheetTextCssFontFaces(sheetTextFontIdFromVexName(text))
    }
    VexFlow.setFonts(music, text)
  })()
  return fontsReady
}
