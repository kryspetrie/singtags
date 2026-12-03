/**
 * IndexedDB for Labs Audio Recorder sessions + take blobs.
 */
import { idbReq } from './offlineIndexedDb'
import { markUserDataMutated } from '../lib/userDataDirty'
import { isLegacyUuidLocalId, newPrefixedShortId, newShortId } from '../lib/shortId'
import {
  normalizeRecorderSession,
  normalizeRecorderTake,
  type RecorderBlob,
  type RecorderSession,
  type RecorderTake,
} from '../types/recorder'

export const RECORDER_DB_NAME = 'singtags-recorder'
export const RECORDER_DB_VERSION = 3
export const RECORDER_SESSIONS_STORE = 'sessions'
export const RECORDER_TAKES_STORE = 'takes'
export const RECORDER_BLOBS_STORE = 'blobs'
export const RECORDER_ORIGINALS_STORE = 'originals'
export const RECORDER_CROP_BACKUPS_STORE = 'cropBackups'

/** Immutable capture snapshot for a take (restore target). */
export type RecorderOriginal = RecorderBlob & {
  durationSec: number
  sampleRate: number | null
  channels: 1 | 2
}

/** Persisted one-step crop undo payload (same shape as store cropUndo). */
export type RecorderCropBackup = {
  takeId: string
  mime: string
  data: ArrayBuffer
  durationSec: number
  sampleRate: number | null
  channels: 1 | 2
  byteLength: number
}

function copyBlobData(data: ArrayBuffer | ArrayLike<number>): ArrayBuffer {
  if (data instanceof ArrayBuffer) return data.slice(0)
  return Uint8Array.from(data as ArrayLike<number>).buffer
}

function openRecorderDbRaw(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const idb =
      typeof indexedDB !== 'undefined'
        ? indexedDB
        : (globalThis as { indexedDB?: IDBFactory }).indexedDB
    if (!idb) {
      reject(new Error('IndexedDB unavailable'))
      return
    }
    const req = idb.open(RECORDER_DB_NAME, RECORDER_DB_VERSION)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'))
    req.onsuccess = () => resolve(req.result)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(RECORDER_SESSIONS_STORE)) {
        db.createObjectStore(RECORDER_SESSIONS_STORE, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(RECORDER_TAKES_STORE)) {
        const takes = db.createObjectStore(RECORDER_TAKES_STORE, { keyPath: 'id' })
        takes.createIndex('bySession', 'sessionId', { unique: false })
      }
      if (!db.objectStoreNames.contains(RECORDER_BLOBS_STORE)) {
        db.createObjectStore(RECORDER_BLOBS_STORE, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(RECORDER_ORIGINALS_STORE)) {
        db.createObjectStore(RECORDER_ORIGINALS_STORE, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(RECORDER_CROP_BACKUPS_STORE)) {
        db.createObjectStore(RECORDER_CROP_BACKUPS_STORE, { keyPath: 'takeId' })
      }
    }
  })
}

/** Rewrite UUID-era `rs_` / `rt_` keys to short ids (no alias map). */
async function migrateLegacyRecorderIds(db: IDBDatabase): Promise<void> {
  const storeNames = [
    RECORDER_SESSIONS_STORE,
    RECORDER_TAKES_STORE,
    RECORDER_BLOBS_STORE,
  ] as string[]
  if (db.objectStoreNames.contains(RECORDER_ORIGINALS_STORE)) {
    storeNames.push(RECORDER_ORIGINALS_STORE)
  }
  if (db.objectStoreNames.contains(RECORDER_CROP_BACKUPS_STORE)) {
    storeNames.push(RECORDER_CROP_BACKUPS_STORE)
  }

  const readTx = db.transaction(storeNames, 'readonly')
  const sessions = (
    (await idbReq(readTx.objectStore(RECORDER_SESSIONS_STORE).getAll())) as RecorderSession[]
  ).map(normalizeRecorderSession)
  const takes = (
    (await idbReq(readTx.objectStore(RECORDER_TAKES_STORE).getAll())) as RecorderTake[]
  ).map(normalizeRecorderTake)
  const blobs = (await idbReq(readTx.objectStore(RECORDER_BLOBS_STORE).getAll())) as RecorderBlob[]
  const originals = db.objectStoreNames.contains(RECORDER_ORIGINALS_STORE)
    ? ((await idbReq(readTx.objectStore(RECORDER_ORIGINALS_STORE).getAll())) as RecorderOriginal[])
    : []
  const backups = db.objectStoreNames.contains(RECORDER_CROP_BACKUPS_STORE)
    ? ((await idbReq(
        readTx.objectStore(RECORDER_CROP_BACKUPS_STORE).getAll(),
      )) as RecorderCropBackup[])
    : []

  const used = new Set<string>([
    ...sessions.map((s) => s.id),
    ...takes.map((t) => t.id),
  ])
  const sessionMap = new Map<string, string>()
  const takeMap = new Map<string, string>()

  for (const s of sessions) {
    if (!isLegacyUuidLocalId(s.id, 'rs')) continue
    let next = newShortId()
    while (used.has(next)) next = newShortId()
    sessionMap.set(s.id, next)
    used.add(next)
    used.delete(s.id)
  }
  for (const t of takes) {
    if (!isLegacyUuidLocalId(t.id, 'rt')) continue
    let next = newPrefixedShortId('rt')
    while (used.has(next)) next = newPrefixedShortId('rt')
    takeMap.set(t.id, next)
    used.add(next)
    used.delete(t.id)
  }
  if (!sessionMap.size && !takeMap.size) return

  const mapTake = (id: string) => takeMap.get(id) ?? id
  const mapSession = (id: string) => sessionMap.get(id) ?? id

  const writeTx = db.transaction(storeNames, 'readwrite')
  const sessionStore = writeTx.objectStore(RECORDER_SESSIONS_STORE)
  const takeStore = writeTx.objectStore(RECORDER_TAKES_STORE)
  const blobStore = writeTx.objectStore(RECORDER_BLOBS_STORE)
  const originalStore = db.objectStoreNames.contains(RECORDER_ORIGINALS_STORE)
    ? writeTx.objectStore(RECORDER_ORIGINALS_STORE)
    : null
  const backupStore = db.objectStoreNames.contains(RECORDER_CROP_BACKUPS_STORE)
    ? writeTx.objectStore(RECORDER_CROP_BACKUPS_STORE)
    : null

  for (const t of takes) {
    const nextId = mapTake(t.id)
    const nextSessionId = mapSession(t.sessionId)
    if (nextId === t.id && nextSessionId === t.sessionId) continue
    const next = normalizeRecorderTake({ ...t, id: nextId, sessionId: nextSessionId })
    await idbReq(takeStore.put(next))
    if (nextId !== t.id) await idbReq(takeStore.delete(t.id))
  }

  for (const blob of blobs) {
    const nextId = mapTake(blob.id)
    if (nextId === blob.id) continue
    await idbReq(
      blobStore.put({
        id: nextId,
        mime: blob.mime,
        data: copyBlobData(blob.data),
      } satisfies RecorderBlob),
    )
    await idbReq(blobStore.delete(blob.id))
  }

  if (originalStore) {
    for (const row of originals) {
      const nextId = mapTake(row.id)
      if (nextId === row.id) continue
      await idbReq(
        originalStore.put({
          ...row,
          id: nextId,
          data: copyBlobData(row.data),
        } satisfies RecorderOriginal),
      )
      await idbReq(originalStore.delete(row.id))
    }
  }

  if (backupStore) {
    for (const row of backups) {
      const nextId = mapTake(row.takeId)
      if (nextId === row.takeId) continue
      await idbReq(
        backupStore.put({
          ...row,
          takeId: nextId,
          data: copyBlobData(row.data),
        } satisfies RecorderCropBackup),
      )
      await idbReq(backupStore.delete(row.takeId))
    }
  }

  for (const s of sessions) {
    const nextId = mapSession(s.id)
    const nextTakeIds = s.takeIds.map(mapTake)
    if (nextId === s.id && nextTakeIds.every((id, i) => id === s.takeIds[i])) continue
    const next = normalizeRecorderSession({
      ...s,
      id: nextId,
      takeIds: nextTakeIds,
    })
    await idbReq(sessionStore.put(next))
    if (nextId !== s.id) await idbReq(sessionStore.delete(s.id))
  }
}

export async function openRecorderDb(): Promise<IDBDatabase> {
  const db = await openRecorderDbRaw()
  try {
    await migrateLegacyRecorderIds(db)
  } catch (err) {
    db.close()
    throw err
  }
  return db
}

export function newRecorderSessionId(): string {
  return newShortId()
}

export function newRecorderTakeId(): string {
  return newPrefixedShortId('rt')
}

export async function listRecorderSessions(): Promise<RecorderSession[]> {
  const db = await openRecorderDb()
  try {
    const tx = db.transaction(RECORDER_SESSIONS_STORE, 'readonly')
    const rows = await idbReq(tx.objectStore(RECORDER_SESSIONS_STORE).getAll())
    return (rows as RecorderSession[])
      .map(normalizeRecorderSession)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  } finally {
    db.close()
  }
}

export async function getRecorderSession(id: string): Promise<RecorderSession | null> {
  const db = await openRecorderDb()
  try {
    const tx = db.transaction(RECORDER_SESSIONS_STORE, 'readonly')
    const row = await idbReq(tx.objectStore(RECORDER_SESSIONS_STORE).get(id))
    return row ? normalizeRecorderSession(row as RecorderSession) : null
  } finally {
    db.close()
  }
}

export async function putRecorderSession(session: RecorderSession): Promise<void> {
  const db = await openRecorderDb()
  try {
    const tx = db.transaction(RECORDER_SESSIONS_STORE, 'readwrite')
    await idbReq(tx.objectStore(RECORDER_SESSIONS_STORE).put(normalizeRecorderSession(session)))
  } finally {
    db.close()
  }
  markUserDataMutated()
}

export async function deleteRecorderSession(id: string): Promise<void> {
  const db = await openRecorderDb()
  try {
    const stores = [RECORDER_SESSIONS_STORE, RECORDER_TAKES_STORE, RECORDER_BLOBS_STORE]
    if (db.objectStoreNames.contains(RECORDER_ORIGINALS_STORE)) stores.push(RECORDER_ORIGINALS_STORE)
    if (db.objectStoreNames.contains(RECORDER_CROP_BACKUPS_STORE)) stores.push(RECORDER_CROP_BACKUPS_STORE)
    const tx = db.transaction(stores, 'readwrite')
    const sessionStore = tx.objectStore(RECORDER_SESSIONS_STORE)
    const takesStore = tx.objectStore(RECORDER_TAKES_STORE)
    const blobsStore = tx.objectStore(RECORDER_BLOBS_STORE)
    const originalsStore = db.objectStoreNames.contains(RECORDER_ORIGINALS_STORE)
      ? tx.objectStore(RECORDER_ORIGINALS_STORE)
      : null
    const backupStore = db.objectStoreNames.contains(RECORDER_CROP_BACKUPS_STORE)
      ? tx.objectStore(RECORDER_CROP_BACKUPS_STORE)
      : null
    const session = (await idbReq(sessionStore.get(id))) as RecorderSession | undefined
    const takeIds = session?.takeIds ?? []
    for (const takeId of takeIds) {
      await idbReq(takesStore.delete(takeId))
      await idbReq(blobsStore.delete(takeId))
      if (originalsStore) await idbReq(originalsStore.delete(takeId))
      if (backupStore) await idbReq(backupStore.delete(takeId))
    }
    const bySession = takesStore.index('bySession')
    const orphans = (await idbReq(bySession.getAll(id))) as RecorderTake[]
    for (const t of orphans) {
      await idbReq(takesStore.delete(t.id))
      await idbReq(blobsStore.delete(t.id))
      if (originalsStore) await idbReq(originalsStore.delete(t.id))
      if (backupStore) await idbReq(backupStore.delete(t.id))
    }
    await idbReq(sessionStore.delete(id))
  } finally {
    db.close()
  }
  markUserDataMutated()
}

export async function listTakesForSession(sessionId: string): Promise<RecorderTake[]> {
  const db = await openRecorderDb()
  try {
    const tx = db.transaction([RECORDER_SESSIONS_STORE, RECORDER_TAKES_STORE], 'readonly')
    const session = (await idbReq(tx.objectStore(RECORDER_SESSIONS_STORE).get(sessionId))) as
      | RecorderSession
      | undefined
    const takesStore = tx.objectStore(RECORDER_TAKES_STORE)
    if (session?.takeIds?.length) {
      const out: RecorderTake[] = []
      for (const id of session.takeIds) {
        const row = await idbReq(takesStore.get(id))
        if (row) out.push(normalizeRecorderTake(row as RecorderTake))
      }
      return out
    }
    const bySession = takesStore.index('bySession')
    const rows = (await idbReq(bySession.getAll(sessionId))) as RecorderTake[]
    return rows.map(normalizeRecorderTake).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  } finally {
    db.close()
  }
}

export async function getRecorderTake(id: string): Promise<RecorderTake | null> {
  const db = await openRecorderDb()
  try {
    const tx = db.transaction(RECORDER_TAKES_STORE, 'readonly')
    const row = await idbReq(tx.objectStore(RECORDER_TAKES_STORE).get(id))
    return row ? normalizeRecorderTake(row as RecorderTake) : null
  } finally {
    db.close()
  }
}

export async function putRecorderTake(take: RecorderTake, blob: RecorderBlob): Promise<void> {
  if (take.id !== blob.id) throw new Error('Take and blob ids must match')
  const db = await openRecorderDb()
  try {
    const tx = db.transaction([RECORDER_TAKES_STORE, RECORDER_BLOBS_STORE], 'readwrite')
    await idbReq(tx.objectStore(RECORDER_TAKES_STORE).put(normalizeRecorderTake(take)))
    await idbReq(
      tx.objectStore(RECORDER_BLOBS_STORE).put({
        id: blob.id,
        mime: blob.mime,
        data: copyBlobData(blob.data),
      } satisfies RecorderBlob),
    )
  } finally {
    db.close()
  }
  markUserDataMutated()
}

/**
 * Atomically write take + blob and append takeId onto the session in one transaction.
 */
export async function appendRecorderTake(
  sessionId: string,
  take: RecorderTake,
  blob: RecorderBlob,
): Promise<void> {
  if (take.id !== blob.id) throw new Error('Take and blob ids must match')
  if (take.sessionId !== sessionId) throw new Error('Take sessionId mismatch')
  const db = await openRecorderDb()
  try {
    const stores = [RECORDER_SESSIONS_STORE, RECORDER_TAKES_STORE, RECORDER_BLOBS_STORE]
    if (db.objectStoreNames.contains(RECORDER_ORIGINALS_STORE)) stores.push(RECORDER_ORIGINALS_STORE)
    const tx = db.transaction(stores, 'readwrite')
    const sessionStore = tx.objectStore(RECORDER_SESSIONS_STORE)
    const session = (await idbReq(sessionStore.get(sessionId))) as RecorderSession | undefined
    if (!session) throw new Error('Session not found')
    const next = normalizeRecorderSession({
      ...session,
      takeIds: session.takeIds.includes(take.id) ? session.takeIds : [...session.takeIds, take.id],
      updatedAt: new Date().toISOString(),
    })
    const payload = {
      id: blob.id,
      mime: blob.mime,
      data: copyBlobData(blob.data),
    } satisfies RecorderBlob
    await idbReq(tx.objectStore(RECORDER_TAKES_STORE).put(normalizeRecorderTake(take)))
    await idbReq(tx.objectStore(RECORDER_BLOBS_STORE).put(payload))
    if (db.objectStoreNames.contains(RECORDER_ORIGINALS_STORE)) {
      await idbReq(
        tx.objectStore(RECORDER_ORIGINALS_STORE).put({
          id: blob.id,
          mime: blob.mime,
          data: copyBlobData(blob.data),
          durationSec: take.durationSec,
          sampleRate: take.sampleRate,
          channels: take.channels,
        } satisfies RecorderOriginal),
      )
    }
    await idbReq(sessionStore.put(next))
  } finally {
    db.close()
  }
  markUserDataMutated()
}

/** Sum of take.byteLength metadata (no blob materialization). */
export async function sumRecorderTakeBytesFromMeta(): Promise<number> {
  const db = await openRecorderDb()
  try {
    const tx = db.transaction(RECORDER_TAKES_STORE, 'readonly')
    const rows = (await idbReq(tx.objectStore(RECORDER_TAKES_STORE).getAll())) as RecorderTake[]
    let total = 0
    for (const row of rows) {
      const n = Number(row.byteLength)
      if (Number.isFinite(n) && n > 0) total += Math.trunc(n)
    }
    return total
  } finally {
    db.close()
  }
}

export async function getRecorderBlob(id: string): Promise<RecorderBlob | null> {
  const db = await openRecorderDb()
  try {
    const tx = db.transaction(RECORDER_BLOBS_STORE, 'readonly')
    const row = (await idbReq(tx.objectStore(RECORDER_BLOBS_STORE).get(id))) as RecorderBlob | undefined
    if (!row) return null
    return { id: row.id, mime: row.mime, data: copyBlobData(row.data) }
  } finally {
    db.close()
  }
}

export async function deleteRecorderTake(takeId: string): Promise<void> {
  const db = await openRecorderDb()
  try {
    const stores = [RECORDER_SESSIONS_STORE, RECORDER_TAKES_STORE, RECORDER_BLOBS_STORE]
    if (db.objectStoreNames.contains(RECORDER_ORIGINALS_STORE)) stores.push(RECORDER_ORIGINALS_STORE)
    if (db.objectStoreNames.contains(RECORDER_CROP_BACKUPS_STORE)) stores.push(RECORDER_CROP_BACKUPS_STORE)
    const tx = db.transaction(stores, 'readwrite')
    const take = (await idbReq(tx.objectStore(RECORDER_TAKES_STORE).get(takeId))) as
      | RecorderTake
      | undefined
    if (take) {
      const session = (await idbReq(tx.objectStore(RECORDER_SESSIONS_STORE).get(take.sessionId))) as
        | RecorderSession
        | undefined
      if (session) {
        const next = normalizeRecorderSession({
          ...session,
          takeIds: session.takeIds.filter((id) => id !== takeId),
          updatedAt: new Date().toISOString(),
        })
        await idbReq(tx.objectStore(RECORDER_SESSIONS_STORE).put(next))
      }
    }
    await idbReq(tx.objectStore(RECORDER_TAKES_STORE).delete(takeId))
    await idbReq(tx.objectStore(RECORDER_BLOBS_STORE).delete(takeId))
    if (db.objectStoreNames.contains(RECORDER_ORIGINALS_STORE)) {
      await idbReq(tx.objectStore(RECORDER_ORIGINALS_STORE).delete(takeId))
    }
    if (db.objectStoreNames.contains(RECORDER_CROP_BACKUPS_STORE)) {
      await idbReq(tx.objectStore(RECORDER_CROP_BACKUPS_STORE).delete(takeId))
    }
  } finally {
    db.close()
  }
  markUserDataMutated()
}

export async function getRecorderOriginal(id: string): Promise<RecorderOriginal | null> {
  const db = await openRecorderDb()
  try {
    if (!db.objectStoreNames.contains(RECORDER_ORIGINALS_STORE)) return null
    const tx = db.transaction(RECORDER_ORIGINALS_STORE, 'readonly')
    const row = (await idbReq(tx.objectStore(RECORDER_ORIGINALS_STORE).get(id))) as
      | RecorderOriginal
      | undefined
    if (!row) return null
    return {
      id: row.id,
      mime: row.mime,
      data: copyBlobData(row.data),
      durationSec: Number.isFinite(row.durationSec) ? row.durationSec : 0,
      sampleRate:
        typeof row.sampleRate === 'number' && Number.isFinite(row.sampleRate) ? row.sampleRate : null,
      channels: row.channels === 2 ? 2 : 1,
    }
  } finally {
    db.close()
  }
}

/** Ensure an original exists (seed from current blob for older takes). */
export async function ensureRecorderOriginal(take: RecorderTake): Promise<RecorderOriginal | null> {
  const existing = await getRecorderOriginal(take.id)
  if (existing) return existing
  const current = await getRecorderBlob(take.id)
  if (!current) return null
  const seeded: RecorderOriginal = {
    id: take.id,
    mime: current.mime,
    data: copyBlobData(current.data),
    durationSec: take.durationSec,
    sampleRate: take.sampleRate,
    channels: take.channels,
  }
  const db = await openRecorderDb()
  try {
    if (!db.objectStoreNames.contains(RECORDER_ORIGINALS_STORE)) return seeded
    const tx = db.transaction(RECORDER_ORIGINALS_STORE, 'readwrite')
    await idbReq(tx.objectStore(RECORDER_ORIGINALS_STORE).put(seeded))
    return seeded
  } finally {
    db.close()
  }
}

export async function hasRecorderOriginalDiff(takeId: string): Promise<boolean> {
  const [orig, cur] = await Promise.all([getRecorderOriginal(takeId), getRecorderBlob(takeId)])
  if (!orig || !cur) return false
  return orig.mime !== cur.mime || orig.data.byteLength !== cur.data.byteLength
}

export async function putRecorderCropBackup(backup: RecorderCropBackup): Promise<void> {
  const db = await openRecorderDb()
  try {
    const tx = db.transaction(RECORDER_CROP_BACKUPS_STORE, 'readwrite')
    await idbReq(
      tx.objectStore(RECORDER_CROP_BACKUPS_STORE).put({
        ...backup,
        data: copyBlobData(backup.data),
      }),
    )
  } finally {
    db.close()
  }
}

export async function getRecorderCropBackup(takeId: string): Promise<RecorderCropBackup | null> {
  const db = await openRecorderDb()
  try {
    const tx = db.transaction(RECORDER_CROP_BACKUPS_STORE, 'readonly')
    const row = (await idbReq(tx.objectStore(RECORDER_CROP_BACKUPS_STORE).get(takeId))) as
      | RecorderCropBackup
      | undefined
    if (!row) return null
    return { ...row, data: copyBlobData(row.data) }
  } finally {
    db.close()
  }
}

/** Load any single crop backup (at most one is kept). */
export async function getAnyRecorderCropBackup(): Promise<RecorderCropBackup | null> {
  const db = await openRecorderDb()
  try {
    if (!db.objectStoreNames.contains(RECORDER_CROP_BACKUPS_STORE)) return null
    const tx = db.transaction(RECORDER_CROP_BACKUPS_STORE, 'readonly')
    const rows = (await idbReq(tx.objectStore(RECORDER_CROP_BACKUPS_STORE).getAll())) as RecorderCropBackup[]
    const row = rows[0]
    if (!row) return null
    return { ...row, data: copyBlobData(row.data) }
  } finally {
    db.close()
  }
}

export async function deleteRecorderCropBackup(takeId: string): Promise<void> {
  const db = await openRecorderDb()
  try {
    if (!db.objectStoreNames.contains(RECORDER_CROP_BACKUPS_STORE)) return
    const tx = db.transaction(RECORDER_CROP_BACKUPS_STORE, 'readwrite')
    await idbReq(tx.objectStore(RECORDER_CROP_BACKUPS_STORE).delete(takeId))
  } finally {
    db.close()
  }
}

export async function clearAllRecorderCropBackups(): Promise<void> {
  const db = await openRecorderDb()
  try {
    if (!db.objectStoreNames.contains(RECORDER_CROP_BACKUPS_STORE)) return
    const tx = db.transaction(RECORDER_CROP_BACKUPS_STORE, 'readwrite')
    await idbReq(tx.objectStore(RECORDER_CROP_BACKUPS_STORE).clear())
  } finally {
    db.close()
  }
}

/** Sum of stored take blob sizes (bytes). */
export async function sumRecorderBlobBytes(): Promise<number> {
  const db = await openRecorderDb()
  try {
    const tx = db.transaction(RECORDER_BLOBS_STORE, 'readonly')
    const rows = (await idbReq(tx.objectStore(RECORDER_BLOBS_STORE).getAll())) as RecorderBlob[]
    let total = 0
    for (const row of rows) {
      total += row.data?.byteLength ?? 0
    }
    return total
  } finally {
    db.close()
  }
}
