/**
 * @vitest-environment happy-dom
 */
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { isLegacyUuidLocalId } from '../lib/shortId'
import {
  getLocalEntry,
  getLocalPlaylist,
  listLocalEntries,
  listLocalPlaylists,
  LOCAL_ASSETS_STORE,
  LOCAL_ENTRIES_STORE,
  LOCAL_GROUPS_STORE,
  LOCAL_LIBRARY_DB_NAME,
  LOCAL_LIBRARY_DB_VERSION,
  LOCAL_META_STORE,
  LOCAL_PLAYLISTS_STORE,
  newLocalDocumentId,
  openLocalLibraryDb,
} from './localLibraryDb'

async function deleteDb(): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(LOCAL_LIBRARY_DB_NAME)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error ?? new Error('deleteDatabase failed'))
    req.onblocked = () => resolve()
  })
}

describe('localLibraryDb document id migration', () => {
  beforeEach(async () => {
    await deleteDb()
  })

  it('migrates legacy UUID entry/playlist ids to bare short ids', async () => {
    const legacyEntryId = 'le_550e8400-e29b-41d4-a716-446655440000'
    const legacyPlaylistId = 'lp_550e8400-e29b-41d4-a716-446655440001'
    expect(isLegacyUuidLocalId(legacyEntryId, 'le')).toBe(true)
    expect(isLegacyUuidLocalId(legacyPlaylistId, 'lp')).toBe(true)

    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(LOCAL_LIBRARY_DB_NAME, LOCAL_LIBRARY_DB_VERSION)
      req.onerror = () => reject(req.error ?? new Error('open failed'))
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(LOCAL_ENTRIES_STORE)) {
          db.createObjectStore(LOCAL_ENTRIES_STORE, { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains(LOCAL_ASSETS_STORE)) {
          const assets = db.createObjectStore(LOCAL_ASSETS_STORE, { keyPath: 'id' })
          assets.createIndex('byEntry', 'entryId', { unique: false })
        }
        if (!db.objectStoreNames.contains(LOCAL_GROUPS_STORE)) {
          db.createObjectStore(LOCAL_GROUPS_STORE, { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains(LOCAL_META_STORE)) {
          db.createObjectStore(LOCAL_META_STORE, { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains(LOCAL_PLAYLISTS_STORE)) {
          db.createObjectStore(LOCAL_PLAYLISTS_STORE, { keyPath: 'id' })
        }
      }
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction(
          [
            LOCAL_ENTRIES_STORE,
            LOCAL_ASSETS_STORE,
            LOCAL_GROUPS_STORE,
            LOCAL_META_STORE,
            LOCAL_PLAYLISTS_STORE,
          ],
          'readwrite',
        )
        tx.objectStore(LOCAL_ENTRIES_STORE).put({
          id: legacyEntryId,
          title: 'Chart',
          arranger: '',
          notes: '',
          lyricsHint: '',
          key: null,
          detuneCents: 0,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          groupIds: [],
        })
        tx.objectStore(LOCAL_ASSETS_STORE).put({
          id: 'la_keep',
          entryId: legacyEntryId,
          role: 'sheet',
          label: 'PDF',
          mime: 'application/pdf',
          filename: 'a.pdf',
          byteLength: 1,
          sortIndex: 0,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        })
        tx.objectStore(LOCAL_GROUPS_STORE).put({
          id: 'lg_1',
          name: 'Folder',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          entryIds: [legacyEntryId],
        })
        tx.objectStore(LOCAL_META_STORE).put({
          id: 'prefs',
          entryOrder: [legacyEntryId],
        })
        tx.objectStore(LOCAL_PLAYLISTS_STORE).put({
          id: legacyPlaylistId,
          name: 'Set',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          openFullscreen: true,
          showPitchButtons: true,
          cardLayout: 'comfortable',
          sungItemIds: [],
          items: [{ id: 'lpi_1', entryId: legacyEntryId }],
        })
        tx.oncomplete = () => {
          db.close()
          resolve()
        }
        tx.onerror = () => reject(tx.error ?? new Error('seed failed'))
      }
    })

    const db = await openLocalLibraryDb()
    db.close()

    const entries = await listLocalEntries()
    expect(entries).toHaveLength(1)
    expect(entries[0]!.title).toBe('Chart')
    expect(isLegacyUuidLocalId(entries[0]!.id, 'le')).toBe(false)
    expect(entries[0]!.id).toMatch(/^[0-9A-Za-z]{10}$/)
    expect(await getLocalEntry(legacyEntryId)).toBeNull()

    const playlists = await listLocalPlaylists()
    expect(playlists).toHaveLength(1)
    expect(isLegacyUuidLocalId(playlists[0]!.id, 'lp')).toBe(false)
    expect(playlists[0]!.id).toMatch(/^[0-9A-Za-z]{10}$/)
    expect(playlists[0]!.items[0]!.entryId).toBe(entries[0]!.id)
    expect(await getLocalPlaylist(legacyPlaylistId)).toBeNull()
  })

  it('creates new library documents with bare short ids', () => {
    expect(newLocalDocumentId()).toMatch(/^[0-9A-Za-z]{10}$/)
  })
})
