/**
 * Voicing shells per chord nature: bass | bari | lead | tenor chord-tone roles.
 * Catalog inspired by znarf94/MuseScore_Barbershop_Harmonizer; keep chord IDs / existing
 * voicing strings stable.
 *
 * Two tables:
 * - CORE — the original shells. Arranging search (Coach, Harmonize, Path Optimize) is tuned
 *   against these, so they stay exactly as they were.
 * - EXTENDED — CORE plus shells that fill (nature, lead role) gaps, so every melody tone has
 *   at least one inversion in the Chords dock / Revoice. Extras always follow the originals so
 *   defaults stay put.
 */
export const VOICINGS_CORE_BY_CHORD: Record<string, string[]> = {
  major: ['1513', '1531', '1153', '1351', '1355', '3515', '3151', '3155', '5135', '5153', '5351'],
  seventh: ['5317', '5713', '1537', '1735', '5137', '5731', '1357', '1753', '1375', '1573', '5173', '5371'],
  'half-dim': ['5317', '5713', '1537', '1735', '1357', '1753'],
  aug: ['1153', '1351'],
  /**
   * Dom9: omit-root (bass=5) first — Prietto/BAM preference; omit-5 (bass=1) also legal (Rylander).
   * Include lead-on-5 / lead-on-3 shells so melody on ^5 or ^3 of V7(9) can place without
   * corrupting chord tones (Bonnie m14 V7(9)/V with Lead on the 5th).
   */
  ninth: ['5793', '5397', '1793', '1379', '1759', '5973', '1973', '3759'],
  sixth: ['1361', '1163', '1365'],
  maj7: ['1573', '1375'],
  // Same triad shells as major / MuseScore Barbershop Harmonizer (incl. 3155, 5351).
  minor: ['1513', '1531', '1153', '1351', '1355', '3515', '3151', '3155', '5135', '5153', '5351'],
  m7: ['5317', '5713', '1537', '1735', '1357', '1753'],
  dim7: ['1375', '1735', '3715', '5713'],
  dim: ['1351'],
  add9: ['1593', '1395'],
  madd6: ['1563', '1356', '1653', '1635'],
}

const TRIAD_EXTRA = ['3513', '5513', '1135', '5531']
/** b7 as lead, plus extra lead-on-1 / lead-on-5 shells. */
const M7_EXTRA = ['1375', '1573', '5173', '5371', '3715', '3157']
/** Lead-on-1 / 3 triad shells (aug / dim have no 6th or 7th to spend). */
const TRIAD_LEADS = ['1513', '3515', '1531', '5135']

/** Extras per nature, appended after CORE. Dom9 extras keep the 9 clear of a lead root (no cluster). */
const EXTRA_SHELLS: Record<string, string[]> = {
  major: TRIAD_EXTRA,
  minor: TRIAD_EXTRA,
  seventh: ['3715', '3157'],
  'half-dim': M7_EXTRA,
  m7: M7_EXTRA,
  aug: TRIAD_LEADS,
  dim: ['1153', ...TRIAD_LEADS],
  ninth: ['3917', '7913', '1739', '5739'],
  sixth: ['5613', '3615', '1635', '5631', '1653', '3651'],
  maj7: ['5317', '3517', '1537', '5137', '1357', '3157'],
  dim7: ['1357', '1753'],
  add9: ['5913', '3915', '1539', '5139', '1359', '1953'],
  madd6: ['5613', '3615'],
}

export const VOICINGS_EXTENDED_BY_CHORD: Record<string, string[]> = Object.fromEntries(
  Object.entries(VOICINGS_CORE_BY_CHORD).map(([id, core]) => [
    id,
    [...new Set([...core, ...(EXTRA_SHELLS[id] ?? [])])],
  ]),
)
