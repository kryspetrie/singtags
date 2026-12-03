/**
 * @vitest-environment happy-dom
 */
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { isLegacyUuidLocalId } from '../lib/shortId'
import {
  getRecorderSession,
  getRecorderTake,
  listRecorderSessions,
  newRecorderSessionId,
  newRecorderTakeId,
  openRecorderDb,
  putRecorderSession,
  putRecorderTake,
  RECORDER_DB_NAME,
  RECORDER_SESSIONS_STORE,
  RECORDER_TAKES_STORE,
  RECORDER_BLOBS_STORE,
} from './recorderDb'
import { DEFAULT_RECORDER_CAPTURE } from '../types/recorder'

async function deleteDb(): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(RECORDER_DB_NAME)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error ?? new Error('deleteDatabase failed'))
    req.onblocked = () => resolve()
  })
}

describe('recorderDb id migration', () => {
  beforeEach(async () => {
    await deleteDb()
  })

  it('migrates legacy UUID session/take ids to short ids', async () => {
    const legacySessionId = 'rs_550e8400-e29b-41d4-a716-446655440000'
    const legacyTakeId = 'rt_550e8400-e29b-41d4-a716-446655440001'
    expect(isLegacyUuidLocalId(legacySessionId, 'rs')).toBe(true)
    expect(isLegacyUuidLocalId(legacyTakeId, 'rt')).toBe(true)

    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(RECORDER_DB_NAME, 3)
      req.onerror = () => reject(req.error ?? new Error('open failed'))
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
      }
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction(
          [RECORDER_SESSIONS_STORE, RECORDER_TAKES_STORE, RECORDER_BLOBS_STORE],
          'readwrite',
        )
        tx.objectStore(RECORDER_SESSIONS_STORE).put({
          id: legacySessionId,
          name: 'Warmups',
          notes: '',
          labels: [],
          linkedTag: null,
          linkedLibrary: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          takeIds: [legacyTakeId],
          capture: DEFAULT_RECORDER_CAPTURE,
        })
        tx.objectStore(RECORDER_TAKES_STORE).put({
          id: legacyTakeId,
          sessionId: legacySessionId,
          label: 'Take 1',
          createdAt: '2026-01-01T00:00:00.000Z',
          durationSec: 1,
          mime: 'audio/webm',
          byteLength: 4,
          sampleRate: 48000,
          channels: 1,
          peak: null,
          edits: null,
        })
        tx.objectStore(RECORDER_BLOBS_STORE).put({
          id: legacyTakeId,
          mime: 'audio/webm',
          data: new Uint8Array([1, 2, 3, 4]).buffer,
        })
        tx.oncomplete = () => {
          db.close()
          resolve()
        }
        tx.onerror = () => reject(tx.error ?? new Error('seed failed'))
      }
    })

    // Trigger migration via public open path.
    const db = await openRecorderDb()
    db.close()

    const listed = await listRecorderSessions()
    expect(listed).toHaveLength(1)
    expect(listed[0]!.name).toBe('Warmups')
    expect(isLegacyUuidLocalId(listed[0]!.id, 'rs')).toBe(false)
    expect(listed[0]!.id).toMatch(/^[0-9A-Za-z]{10}$/)
    expect(listed[0]!.takeIds).toHaveLength(1)
    expect(listed[0]!.takeIds[0]!.startsWith('rt_')).toBe(true)
    expect(isLegacyUuidLocalId(listed[0]!.takeIds[0]!, 'rt')).toBe(false)

    expect(await getRecorderSession(legacySessionId)).toBeNull()
    expect(await getRecorderTake(legacyTakeId)).toBeNull()
    const take = await getRecorderTake(listed[0]!.takeIds[0]!)
    expect(take?.sessionId).toBe(listed[0]!.id)
    expect(take?.label).toBe('Take 1')
  })

  it('creates new sessions/takes with short ids', async () => {
    const sessionId = newRecorderSessionId()
    const takeId = newRecorderTakeId()
    expect(sessionId).toMatch(/^[0-9A-Za-z]{10}$/)
    expect(takeId.startsWith('rt_')).toBe(true)

    await putRecorderSession({
      id: sessionId,
      name: 'Fresh',
      notes: '',
      labels: [],
      linkedTag: null,
      linkedLibrary: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      takeIds: [takeId],
      capture: DEFAULT_RECORDER_CAPTURE,
    })
    await putRecorderTake(
      {
        id: takeId,
        sessionId,
        label: 'A',
        createdAt: '2026-01-01T00:00:00.000Z',
        durationSec: 0.5,
        mime: 'audio/webm',
        byteLength: 2,
        sampleRate: 48000,
        channels: 1,
        peak: null,
        edits: null,
      },
      { id: takeId, mime: 'audio/webm', data: new Uint8Array([9, 9]).buffer },
    )
    expect((await getRecorderSession(sessionId))?.name).toBe('Fresh')
  })
})
