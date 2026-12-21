/** Collapsed repertoire-row meta labels for Sing Together. */

import { keyToTonicNote } from '../../audio/pitchPlayer'
import {
  LOCAL_LIBRARY_KEY_OPTIONS,
  localLibraryKeyLabel,
} from '../../types/localLibrary'
import { partLabel, type RepertoireSong } from './types'

export function keyOptionsFor(currentKey?: string): string[] {
  const current = currentKey?.trim() ?? ''
  if (current && !(LOCAL_LIBRARY_KEY_OPTIONS as readonly string[]).includes(current)) {
    return [current, ...LOCAL_LIBRARY_KEY_OPTIONS]
  }
  return [...LOCAL_LIBRARY_KEY_OPTIONS]
}

export function songVoicingLabel(song: Pick<RepertoireSong, 'voicing'>): string {
  return song.voicing || ''
}

export function songKeyLabel(song: Pick<RepertoireSong, 'key'>): string {
  const key = song.key?.trim()
  return key ? localLibraryKeyLabel(key) || key : ''
}

export function songCanPitch(song: Pick<RepertoireSong, 'key'>): boolean {
  return !!keyToTonicNote(song.key)
}

export function songAkaLabel(song: RepertoireSong): string {
  return song.altTitles?.length ? song.altTitles.join(', ') : ''
}

export function songNeedsDetails(song: RepertoireSong): boolean {
  /** Bare title (+ AKAs) only — any arranger/key/voicing/parts means not “title only”. */
  return (
    !song.arranger?.trim() &&
    !song.key?.trim() &&
    !song.voicing &&
    Object.keys(song.parts).length === 0
  )
}

export function songPartMetaItems(song: RepertoireSong): string[] {
  const ids = Object.keys(song.parts)
  if (!ids.length) {
    return songNeedsDetails(song) ? [] : ['Parts later']
  }
  return ids.map((p) => {
    const conf = song.parts[p] ?? 0
    const label = partLabel(p)
    return conf > 0 ? `${label} ${conf}★` : label
  })
}
