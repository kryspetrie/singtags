/**
 * OS share sheet / clipboard adapter for Labs OS Share.
 * URL building stays in `lib/tagShare`.
 */
export type ShareOrCopyResult = 'shared' | 'copied' | 'cancelled' | 'failed'
export type ShareFilesResult = 'shared' | 'cancelled' | 'unsupported' | 'failed'

/**
 * Whether to prefer the Web Share sheet over clipboard.
 * Desktop browsers often expose `navigator.share` but reject URL-only payloads —
 * check `canShare` when present, otherwise only auto-open share on touch devices.
 */
export function shouldPreferWebShare(data: ShareData): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false
  if (typeof navigator.canShare === 'function') {
    try {
      return navigator.canShare(data)
    } catch {
      return false
    }
  }
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(pointer: coarse)').matches
}

/**
 * Whether this browser can open the OS share sheet with file payloads
 * (Android Chrome / installed PWAs). Probes with a tiny allowlisted audio file when
 * no concrete files are passed.
 */
export function canShareFiles(files?: File[]): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false
  if (typeof navigator.canShare !== 'function') return false
  try {
    const probe =
      files && files.length
        ? files
        : [new File([new Uint8Array([0])], 'probe.mp3', { type: 'audio/mpeg' })]
    return navigator.canShare({ files: probe })
  } catch {
    return false
  }
}

/**
 * Share one or more files via the OS share sheet. Does not fall back to download.
 */
export async function shareFiles(
  files: File[],
  opts?: { title?: string; text?: string },
): Promise<ShareFilesResult> {
  if (!files.length) return 'unsupported'
  const title = opts?.title || 'SingTags'
  const text = opts?.text || title
  const data: ShareData = { title, text, files }
  if (!canShareFiles(files)) return 'unsupported'
  try {
    await navigator.share(data)
    return 'shared'
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
    return 'failed'
  }
}

/**
 * Share via the OS sheet when reliable; otherwise copy the URL to the clipboard.
 */
export async function shareOrCopyUrl(
  url: string,
  opts?: { title?: string; text?: string },
): Promise<ShareOrCopyResult> {
  const title = opts?.title || 'SingTags'
  const text = opts?.text || title
  const data: ShareData = { title, text, url }

  if (shouldPreferWebShare(data)) {
    try {
      await navigator.share(data)
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
    }
  }

  try {
    await navigator.clipboard.writeText(url)
    return 'copied'
  } catch {
    return 'failed'
  }
}
