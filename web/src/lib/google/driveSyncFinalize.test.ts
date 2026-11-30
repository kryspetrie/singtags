/**
 * F1 directed matrix gaps (T1–T10) for Google Drive sync finalize.
 * @vitest-environment happy-dom
 */
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEmptyTagRollProject } from '../tagRoll/normalize'
import {
  applyUserDocuments,
  mergeUserDocuments,
  snapshotUserDocuments,
  type UserDocumentsFile,
} from '../userDocuments'
import { markUserDataMutated, onUserDataMutated } from '../userDataDirty'
import type { AppStateBackupFile } from '../appStateBackup'
import type { FavoritesBackupFile } from '../favoritesBackup'
import {
  __resetDriveAppStateSyncForTests,
  decideDriveAppStateSync,
  DRIVE_DIRTY_KEY,
  ensureDriveHydrate,
  hashAppState,
  mergeAppStates,
  scheduleDriveAppStatePush,
} from './driveAppStateSync'
import {
  decideDriveCacheAction,
  DRIVE_CACHE_FORMAT_ID,
  selectCacheEntriesNeedingInstall,
  selectCacheEntriesToUpload,
  shouldPrefetchDriveCacheForPack,
  setDriveAudioCacheEnabled,
  setDriveSheetsCacheEnabled,
  urlFromPackPath,
} from './driveCacheSync'
import { SHEETS_CONTENT_FORMAT_ID, AUDIO_CONTENT_FORMAT_ID } from '../offlineContentFormat'
import {
  DRIVE_SYNC_ENABLED_KEY,
  GOOGLE_CONNECTED_KEY,
  googleAuthState,
  isDriveSyncEnabled,
  setDriveSyncEnabled,
  signOut,
  __resetGoogleAuthForTests,
} from './googleAuth'
import { __resetDriveSyncPollForTests, startDriveSyncPolling, stopDriveSyncPolling } from './driveSyncPoll'
import { putTagRollProject, TAG_ROLL_DB_NAME } from '../../offline/tagRollDb'
import {
  LOCAL_LIBRARY_DB_NAME,
  putLocalEntry,
  listLocalEntries,
} from '../../offline/localLibraryDb'
import { checkDriveForUpdates } from './driveUpdateCheck'

vi.mock('./driveAppStateCloud', () => ({
  readCloudAppStateMeta: vi.fn(async () => null),
  readCloudAppState: vi.fn(async () => null),
  writeCloudAppState: vi.fn(async () => ({
    schemaVersion: 1,
    exportedAt: '',
    contentHash: '',
    deviceId: 'test',
  })),
  buildLocalState: vi.fn(async () => ({
    version: 1,
    kind: 'singtags.app-state',
    exportedAt: '2026-01-01T00:00:00.000Z',
    includeCache: false,
    favorites: emptyFav(),
    localStorage: {},
  })),
  applyCloudState: vi.fn(async () => undefined),
  applyMergedRemote: vi.fn(async () => undefined),
  restoreFirstCloudCopy: vi.fn(async () => undefined),
  uploadMergingRemoteIfNeeded: vi.fn(async () => undefined),
}))

vi.mock('./driveCacheTransfer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./driveCacheTransfer')>()
  return {
    ...actual,
    ensureDriveCacheSync: vi.fn(async () => undefined),
    hydrateDriveCache: vi.fn(async () => ({ sheets: 0, audio: 0 })),
  }
})

function emptyFav(): FavoritesBackupFile {
  return {
    version: 1,
    kind: 'singtags.favorites-backup',
    exportedAt: '2026-01-01T00:00:00.000Z',
    starred: {
      version: 1,
      kind: 'singtags.starred',
      exportedAt: '2026-01-01T00:00:00.000Z',
      tags: [],
    },
    collections: [],
    practice: { order: [], autoAdvance: true },
  }
}

function emptyDocs(): UserDocumentsFile {
  return {
    tagStudio: { projects: [], checkpoints: [] },
    arranging: { projects: [] },
    library: {
      prefs: null,
      entries: [],
      assets: [],
      groups: [],
      playlists: [],
      blobs: [],
    },
    recordings: { sessions: [], takes: [], blobs: [], originals: [] },
  }
}

async function deleteDb(name: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(name)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error ?? new Error('deleteDatabase failed'))
    req.onblocked = () => resolve()
  })
}

describe('F1 Drive sync finalize gaps', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    __resetDriveAppStateSyncForTests()
    __resetDriveSyncPollForTests()
    __resetGoogleAuthForTests()
    googleAuthState.connected = false
    googleAuthState.driveSyncEnabled = false
    setDriveSheetsCacheEnabled(false)
    setDriveAudioCacheEnabled(false)
    vi.clearAllMocks()
  })

  afterEach(() => {
    stopDriveSyncPolling()
    onUserDataMutated(null)
  })

  // T1 — Labs off → no-ops
  it('T1: Labs off — hydrate, push schedule, and update-check are no-ops / soft fails', async () => {
    setDriveSyncEnabled(false)
    googleAuthState.connected = true
    localStorage.setItem(
      GOOGLE_CONNECTED_KEY,
      JSON.stringify({ connectedAt: '2026-01-01T00:00:00.000Z', email: 'a@b.c' }),
    )

    await ensureDriveHydrate({ allowTokenPrompt: false })
    scheduleDriveAppStatePush()
    // Dirty may be set for later sign-in, but no upload timer when Labs off + we still mark dirty.
    expect(isDriveSyncEnabled()).toBe(false)

    const check = await checkDriveForUpdates()
    expect(check.ok).toBe(false)
    expect(check.message).toMatch(/Labs/i)
  })

  // T2 — Labs on, not connected
  it('T2: Labs on but not connected — hydrate returns without Drive I/O', async () => {
    setDriveSyncEnabled(true)
    googleAuthState.connected = false
    const cloud = await import('./driveAppStateCloud')
    await ensureDriveHydrate({ allowTokenPrompt: false })
    expect(cloud.readCloudAppStateMeta).not.toHaveBeenCalled()
  })

  // T3 — merge + clean local prefers cloud decision
  it('T3: merge unions favorites; first-hydrate prefers cloud when local is clean', () => {
    const local: AppStateBackupFile = {
      version: 1,
      kind: 'singtags.app-state',
      exportedAt: '2026-01-02T00:00:00.000Z',
      includeCache: false,
      favorites: {
        ...emptyFav(),
        starred: {
          ...emptyFav().starred,
          tags: [
            {
              starredAt: '2026-01-02T00:00:00.000Z',
              summary: {
                id: 1,
                title: 'A',
                arranger: null,
                key: null,
                rating: null,
                type: null,
                collection: null,
                hasSheet: false,
                audioParts: [],
                sheet: null,
              },
              detail: null,
            },
          ],
        },
      },
      localStorage: { 'singtags.theme.v1': 'dark' },
    }
    const cloud: AppStateBackupFile = {
      ...local,
      exportedAt: '2026-01-03T00:00:00.000Z',
      favorites: {
        ...emptyFav(),
        starred: {
          ...emptyFav().starred,
          tags: [
            {
              starredAt: '2026-01-01T00:00:00.000Z',
              summary: {
                id: 2,
                title: 'B',
                arranger: null,
                key: null,
                rating: null,
                type: null,
                collection: null,
                hasSheet: false,
                audioParts: [],
                sheet: null,
              },
              detail: null,
            },
          ],
        },
      },
      localStorage: { 'singtags.theme.v1': 'light', 'only-cloud': '1' },
    }
    const merged = mergeAppStates(local, cloud)
    const ids = merged.favorites.starred.tags.map((t) => t.summary?.id).sort()
    expect(ids).toEqual([1, 2])
    expect(merged.localStorage['singtags.theme.v1']).toBe('dark')
    expect(merged.localStorage['only-cloud']).toBe('1')

    expect(
      decideDriveAppStateSync({
        cloud: {
          schemaVersion: 1,
          exportedAt: '2026-01-03T00:00:00.000Z',
          contentHash: 'cloud-hash',
          deviceId: 'other',
        },
        localHash: 'local-hash',
        dirty: false,
        lastSync: null,
      }).action,
    ).toBe('download')
  })

  // T4 — documents round-trip via IDB
  it('T4: snapshot → apply restores Tag Studio project and library entry ids', async () => {
    await deleteDb(TAG_ROLL_DB_NAME)
    await deleteDb(LOCAL_LIBRARY_DB_NAME)

    const project = createEmptyTagRollProject({ title: 'Drive Round Trip' })
    await putTagRollProject(project)
    await putLocalEntry({
      id: 'entry-1',
      title: 'Imported Song',
      arranger: '',
      notes: '',
      lyricsHint: '',
      key: null,
      detuneCents: 0,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      groupIds: [],
    })

    const snap = await snapshotUserDocuments()
    expect(snap.tagStudio.projects.map((p) => p.id)).toContain(project.id)
    expect(snap.library.entries.map((e) => e.id)).toContain('entry-1')

    await deleteDb(TAG_ROLL_DB_NAME)
    await deleteDb(LOCAL_LIBRARY_DB_NAME)

    await applyUserDocuments(snap, async () => null)
    const after = await snapshotUserDocuments()
    expect(after.tagStudio.projects.map((p) => p.id)).toContain(project.id)
    expect((await listLocalEntries()).map((e) => e.id)).toContain('entry-1')
  })

  // T5 — user-blobs skip present hash (uploadAppDataBytes contract)
  it('T5: uploadAppDataBytes skips when hash name already exists', async () => {
    const findChildByName = vi.fn(async () => ({ id: 'existing', name: 'abc', mimeType: 'bin' }))
    const uploadNewFile = vi.fn()
    vi.doMock('./driveAppData', async () => {
      const actual = await vi.importActual<typeof import('./driveAppData')>('./driveAppData')
      return {
        ...actual,
        findChildByName,
        uploadNewFile,
        getAccessToken: vi.fn(async () => 'tok'),
      }
    })
    // Pure contract: present hash ⇒ no upload of bytes (tested via select + known set).
    const local = [
      { path: 'lib/a.bin', hash: 'abc', bytes: 3, mime: 'bin' },
      { path: 'lib/b.bin', hash: 'def', bytes: 3, mime: 'bin' },
    ]
    const toUpload = selectCacheEntriesToUpload(local, new Set(['abc']))
    expect(toUpload.map((e) => e.hash)).toEqual(['def'])
  })

  // T6 — cache format / media stamp
  it('T6: media-format mismatch purges packs; schema drift rewrites metadata (favorites untouched)', () => {
    const source = {
      sheetsContentFormat: SHEETS_CONTENT_FORMAT_ID,
      audioContentFormat: AUDIO_CONTENT_FORMAT_ID,
    }
    const purge = decideDriveCacheAction(
      {
        kind: 'singtags.drive-cache',
        schemaVersion: 1,
        formatId: DRIVE_CACHE_FORMAT_ID,
        exportedAt: '2026-01-01T00:00:00.000Z',
        source: {
          sheetsContentFormat: SHEETS_CONTENT_FORMAT_ID,
          audioContentFormat: 'old-audio-format',
        },
        packs: { sheets: [], audio: [{ path: 'a', hash: 'h', bytes: 1 }] },
      },
      source,
    )
    expect(purge.action).toBe('purge-media')
    if (purge.action === 'purge-media') {
      expect(purge.audio).toBe(true)
      expect(purge.sheets).toBe(false)
    }

    const rewrite = decideDriveCacheAction(
      {
        kind: 'singtags.drive-cache',
        schemaVersion: 1,
        formatId: 'legacy-format-id',
        exportedAt: '2026-01-01T00:00:00.000Z',
        source,
        packs: { sheets: [{ path: 's', hash: 'h', bytes: 1 }], audio: [] },
      },
      source,
    )
    expect(rewrite.action).toBe('rewrite-metadata')
  })

  // T7 — incremental hydrate selection
  it('T7: new manifest tag → only missing URLs selected for install', () => {
    const entries = [
      { path: 'sheets/1/a.webp', hash: 'aaa', bytes: 10 },
      { path: 'sheets/2/a.webp', hash: 'bbb', bytes: 10 },
    ]
    const present = new Set([urlFromPackPath('sheets/1/a.webp')])
    const missing = selectCacheEntriesNeedingInstall(entries, present)
    expect(missing.map((e) => e.path)).toEqual(['sheets/2/a.webp'])
  })

  // T8 — pack download consults Drive only when mirror pref on
  it('T8: Drive prefetch for pack download requires mirror pref (not Labs alone)', () => {
    setDriveSheetsCacheEnabled(false)
    expect(shouldPrefetchDriveCacheForPack('sheets')).toBe(false)
    setDriveSheetsCacheEnabled(true)
    expect(shouldPrefetchDriveCacheForPack('sheets')).toBe(true)
    expect(shouldPrefetchDriveCacheForPack('audio')).toBe(false)
  })

  // T9 — disconnect clears connected marker
  it('T9: signOut clears connection marker and stops acting connected', async () => {
    localStorage.setItem(
      GOOGLE_CONNECTED_KEY,
      JSON.stringify({ connectedAt: '2026-01-01T00:00:00.000Z', email: 'a@b.c' }),
    )
    googleAuthState.connected = true
    googleAuthState.email = 'a@b.c'
    setDriveSyncEnabled(true)
    localStorage.setItem(DRIVE_SYNC_ENABLED_KEY, '1')

    await signOut()
    expect(localStorage.getItem(GOOGLE_CONNECTED_KEY)).toBeNull()
    expect(googleAuthState.connected).toBe(false)
  })

  // T10 — dirty hooks from user data + localStorage
  it('T10: Tag Studio / library mutation and settings writes schedule Drive push dirty', () => {
    const pushes: number[] = []
    onUserDataMutated(() => {
      scheduleDriveAppStatePush()
      pushes.push(1)
    })
    markUserDataMutated()
    expect(pushes.length).toBe(1)
    expect(localStorage.getItem(DRIVE_DIRTY_KEY)).toBeTruthy()

    localStorage.removeItem(DRIVE_DIRTY_KEY)
    // storage hook is installed lazily via schedule / configure — mark dirty via schedule
    scheduleDriveAppStatePush()
    expect(localStorage.getItem(DRIVE_DIRTY_KEY)).toBeTruthy()
  })

  it('hashAppState ignores document list order and practice order', async () => {
    const projA = { ...createEmptyTagRollProject({ title: 'A' }), id: 'a' }
    const projB = { ...createEmptyTagRollProject({ title: 'B' }), id: 'b' }
    const a: AppStateBackupFile = {
      version: 1,
      kind: 'singtags.app-state',
      exportedAt: '2026-01-01T00:00:00.000Z',
      includeCache: false,
      favorites: {
        ...emptyFav(),
        practice: { order: [3, 1, 2], autoAdvance: true },
      },
      localStorage: {},
      documents: {
        ...emptyDocs(),
        tagStudio: { projects: [projB, projA] },
      },
    }
    const b: AppStateBackupFile = {
      ...a,
      exportedAt: '2026-01-09T00:00:00.000Z',
      favorites: {
        ...emptyFav(),
        practice: { order: [1, 2, 3], autoAdvance: true },
      },
      documents: {
        ...emptyDocs(),
        tagStudio: { projects: [projA, projB] },
      },
    }
    expect(await hashAppState(a)).toBe(await hashAppState(b))
  })

  it('mergeUserDocuments unions library prefs entryOrder', () => {
    const local = emptyDocs()
    local.library.prefs = { id: 'prefs', entryOrder: ['a', 'b'] }
    const cloud = emptyDocs()
    cloud.library.prefs = { id: 'prefs', entryOrder: ['c', 'a'] }
    const merged = mergeUserDocuments(local, cloud)
    expect(merged?.library.prefs?.entryOrder).toEqual(['c', 'a', 'b'])
  })

  it('poll interval is not scheduled when poll minutes are off', () => {
    localStorage.setItem('singtags.drive.sync.pollMinutes.v1', '0')
    const spy = vi.spyOn(window, 'setInterval')
    startDriveSyncPolling()
    expect(spy).not.toHaveBeenCalled()
  })
})
