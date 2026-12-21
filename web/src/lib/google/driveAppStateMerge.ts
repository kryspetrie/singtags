/**
 * Drive app-state content hashing, sync decisions, and favorites merge.
 */
import type { AppStateBackupFile } from '../appStateBackup'
import { mergeUserDocuments, type UserDocumentsFile } from '../userDocuments'
import type { FavoritesBackupFile } from '../favoritesBackup'
import { sha256Hex } from './driveAppData'
import type { DriveAppStateMeta, DriveSyncDecision } from './driveAppStateSync'

/** Stable order for content hashing — IDB / merge iteration order must not thrash sync. */
function byId<T extends { id: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.id.localeCompare(b.id))
}

function canonicalDocuments(docs: UserDocumentsFile | null | undefined): unknown {
  if (!docs) return null
  return {
    tagStudio: {
      projects: byId(docs.tagStudio.projects),
      checkpoints: byId(docs.tagStudio.checkpoints ?? []),
    },
    arranging: { projects: byId(docs.arranging.projects) },
    library: {
      prefs: docs.library.prefs ?? null,
      entries: byId(docs.library.entries),
      assets: byId(docs.library.assets),
      groups: byId(docs.library.groups),
      playlists: byId(docs.library.playlists),
      blobs: byId(docs.library.blobs),
    },
    recordings: {
      sessions: byId(docs.recordings.sessions),
      takes: byId(docs.recordings.takes),
      blobs: byId(docs.recordings.blobs),
      originals: byId(docs.recordings.originals),
    },
  }
}

/**
 * Hash the synced content only. `exportedAt` is stamped on every snapshot, so
 * including it made every device look locally edited and the pull never took
 * the download branch.
 */
function canonicalAppState(state: AppStateBackupFile): unknown {
  const favorites = state.favorites
  const tags = [...(favorites.starred?.tags ?? [])].sort(
    (a, b) => (a.summary?.id ?? 0) - (b.summary?.id ?? 0),
  )
  const collections = [...(favorites.collections ?? [])].sort((a, b) =>
    a.id.localeCompare(b.id),
  )
  const practiceOrder = [...(favorites.practice?.order ?? [])].sort((a, b) => a - b)
  const localStorage: Record<string, string> = {}
  for (const key of Object.keys(state.localStorage ?? {}).sort()) {
    const value = state.localStorage[key]
    if (typeof value === 'string') localStorage[key] = value
  }
  return {
    version: state.version,
    kind: state.kind,
    includeCache: false,
    favorites: {
      version: favorites.version,
      kind: favorites.kind,
      starred: {
        version: favorites.starred.version,
        kind: favorites.starred.kind,
        tags,
      },
      collections,
      practice: {
        ...(favorites.practice ?? { order: [], autoAdvance: true }),
        order: practiceOrder,
      },
    },
    localStorage,
    documents: canonicalDocuments(state.documents),
  }
}

export async function hashAppState(state: AppStateBackupFile): Promise<string> {
  return sha256Hex(JSON.stringify(canonicalAppState(state)))
}

/**
 * Decide sync action from content hashes + dirty/lastSync — not from freshly minted
 * `exportedAt` (buildAppStateBackup always stamps "now", which falsely looks locally newer).
 */
export function decideDriveAppStateSync(opts: {
  cloud: DriveAppStateMeta | null
  localHash: string
  dirty: boolean
  lastSync: DriveAppStateMeta | null
}): DriveSyncDecision {
  const { cloud, localHash, dirty, lastSync } = opts
  if (!cloud) {
    return { action: 'upload', reason: 'no-cloud-copy' }
  }
  if (cloud.contentHash === localHash) {
    return { action: 'noop', reason: 'same-hash' }
  }

  const cloudChanged = !lastSync || cloud.contentHash !== lastSync.contentHash
  const localChanged = dirty || !lastSync || localHash !== lastSync.contentHash

  // New browser / first hydrate: prefer Drive so we don't upload empty locals over cloud.
  if (!lastSync && !dirty) {
    return { action: 'download', reason: 'first-hydrate-prefer-cloud' }
  }
  if (cloudChanged && localChanged) {
    return { action: 'merge', reason: 'both-changed' }
  }
  if (cloudChanged) {
    return { action: 'download', reason: 'cloud-changed' }
  }
  if (localChanged) {
    return { action: 'upload', reason: 'local-changed' }
  }
  return { action: 'noop', reason: 'stable' }
}

/** Favorites merge: union of tag ids; last-write-wins per tag by starredAt. */
export function mergeFavoritesByUnion(
  local: FavoritesBackupFile,
  cloud: FavoritesBackupFile,
): FavoritesBackupFile {
  const byId = new Map<number, FavoritesBackupFile['starred']['tags'][number]>()
  for (const t of cloud.starred.tags) {
    const id = t.summary?.id
    if (typeof id === 'number') byId.set(id, t)
  }
  for (const t of local.starred.tags) {
    const id = t.summary?.id
    if (typeof id !== 'number') continue
    const prev = byId.get(id)
    if (!prev || (t.starredAt || '') >= (prev.starredAt || '')) byId.set(id, t)
  }

  const collectionsById = new Map<string, FavoritesBackupFile['collections'][number]>()
  for (const c of [...cloud.collections, ...local.collections]) {
    const prev = collectionsById.get(c.id)
    if (!prev || (c.updatedAt || '') >= (prev.updatedAt || '')) {
      const tagIds = [...new Set([...(prev?.tagIds ?? []), ...c.tagIds])]
      collectionsById.set(c.id, { ...c, tagIds })
    } else {
      const tagIds = [...new Set([...prev.tagIds, ...c.tagIds])]
      collectionsById.set(c.id, { ...prev, tagIds })
    }
  }

  const order = [...new Set([...cloud.practice.order, ...local.practice.order])]
  const exportedAt =
    local.exportedAt >= cloud.exportedAt ? local.exportedAt : cloud.exportedAt

  return {
    version: 1,
    kind: 'singtags.favorites-backup',
    exportedAt,
    starred: {
      version: 1,
      kind: 'singtags.starred',
      exportedAt,
      tags: [...byId.values()],
    },
    collections: [...collectionsById.values()],
    practice: {
      order,
      autoAdvance: local.practice.autoAdvance,
    },
  }
}

/** Merge two app-state blobs: favorites union; localStorage local-over-cloud. */
export function mergeAppStates(
  local: AppStateBackupFile,
  cloud: AppStateBackupFile,
): AppStateBackupFile {
  const documents = mergeUserDocuments(local.documents, cloud.documents)
  return {
    version: 1,
    kind: 'singtags.app-state',
    exportedAt: new Date().toISOString(),
    includeCache: false,
    favorites: mergeFavoritesByUnion(local.favorites, cloud.favorites),
    localStorage: {
      ...cloud.localStorage,
      ...local.localStorage,
    },
    ...(documents ? { documents } : {}),
  }
}

