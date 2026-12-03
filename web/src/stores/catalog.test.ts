import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest'
import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { useCatalogStore } from './catalog'
import { putLyricsSnapshotIdb, clearIndexSnapshotsIdb } from '../offline/indexSnapshotDb'
import { downloadFilename } from '../download/transform'
import { buildZip, MAX_QUEUE_TRACKS } from '../download/zip'
import { transformFilenameSuffix } from '../types/audio'

describe('catalog store', () => {
  beforeEach(async () => {
    setActivePinia(createPinia())
    vi.restoreAllMocks()
    await clearIndexSnapshotsIdb()
  })

  it('loads core index and searches', async () => {
    const core = {
      version: 1,
      tags: [
        {
          id: 1,
          title: 'Merry Christmas',
          arranger: 'A',
          key: 'C',
          rating: 4,
          type: 'Barbershop',
          collection: null,
          hasSheet: true,
          audioParts: ['lead'],
          sheet: null,
        },
      ],
    }
    const gz = await new Response(
      new Blob([JSON.stringify(core)]).stream().pipeThrough(new CompressionStream('gzip')),
    ).arrayBuffer()

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('core.json.gz')) {
          return new Response(gz, { status: 200 })
        }
        if (String(url).includes('expansions.json')) {
          return new Response(JSON.stringify({ map: {} }), { status: 200 })
        }
        if (String(url).includes('lyrics.json.gz')) {
          return new Response(null, { status: 404 })
        }
        return new Response(null, { status: 404 })
      }),
    )

    const catalog = useCatalogStore()
    await catalog.load()
    expect(catalog.loaded).toBe(true)
    expect(catalog.tags).toHaveLength(1)
    // Results must be available immediately after load (engine assigned before tags).
    expect(catalog.results.map((t) => t.id)).toEqual([1])
    catalog.syncFromRoute({ q: 'christmas' }, 'title')
    expect(catalog.results.map((t) => t.id)).toEqual([1])
  })

  it('refreshes lyric search when the lyrics index loads', async () => {
    const core = {
      version: 1,
      tags: [
        {
          id: 1540,
          title: 'Be Thou My Vision',
          arranger: 'Paul Paddock',
          key: 'D Major',
          rating: 3.4,
          type: 'Other male',
          collection: null,
          hasSheet: true,
          audioParts: ['lead'],
          sheet: null,
        },
      ],
    }
    const coreGz = await new Response(
      new Blob([JSON.stringify(core)]).stream().pipeThrough(new CompressionStream('gzip')),
    ).arrayBuffer()

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('core.json.gz')) {
          return new Response(coreGz, { status: 200 })
        }
        if (String(url).includes('expansions.json')) {
          return new Response(JSON.stringify({ map: {} }), { status: 200 })
        }
        if (String(url).includes('lyrics.json.gz')) {
          return new Response(null, { status: 404 })
        }
        return new Response(null, { status: 404 })
      }),
    )

    await putLyricsSnapshotIdb([{ id: 1540, lyrics: "O Lord o' my soul, my soul" }])

    const catalog = useCatalogStore()
    await catalog.load()
    catalog.patchFilters({ fullText: true })
    catalog.queryText = 'my soul'
    catalog.debouncedQuery = 'my soul'
    expect(catalog.results.map((t) => t.id)).toEqual([])

    expect(await catalog.hydrateLyricsFromIndexedDb()).toBe(true)
    expect(catalog.lyricsLoaded).toBe(true)
    expect(catalog.results.map((t) => t.id)).toEqual([1540])
  })

  it('keeps lyric search after a catalog refresh rebuilds the engine', async () => {
    const core = {
      version: 1,
      tags: [
        {
          id: 125,
          title: 'Thanks Again',
          arranger: 'Someone',
          key: 'C',
          rating: 4,
          type: 'Barbershop',
          collection: null,
          hasSheet: true,
          audioParts: ['lead'],
          sheet: null,
        },
      ],
    }
    const coreGz = await new Response(
      new Blob([JSON.stringify(core)]).stream().pipeThrough(new CompressionStream('gzip')),
    ).arrayBuffer()

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('core.json.gz')) {
          return new Response(coreGz, { status: 200 })
        }
        if (String(url).includes('expansions.json')) {
          return new Response(JSON.stringify({ map: {} }), { status: 200 })
        }
        if (String(url).includes('lyrics.json.gz')) {
          return new Response(null, { status: 404 })
        }
        return new Response(null, { status: 404 })
      }),
    )

    await putLyricsSnapshotIdb([
      { id: 125, lyrics: 'To my beautiful life-long friends - hey mom and daddy - thanks again' },
    ])

    const catalog = useCatalogStore()
    await catalog.load()
    expect(await catalog.hydrateLyricsFromIndexedDb()).toBe(true)
    catalog.patchFilters({ fullText: true })
    catalog.queryText = 'hey mom and daddy'
    catalog.debouncedQuery = 'hey mom and daddy'
    expect(catalog.results.map((t) => t.id)).toEqual([125])

    // Background catalog refresh (bootstrap) rebuilds SearchEngine without lyrics opts.
    const refresh = catalog.load({ refresh: true })
    expect(catalog.loading).toBe(false)
    expect(catalog.loaded).toBe(true)
    await refresh
    expect(catalog.loading).toBe(false)
    expect(catalog.lyricsLoaded).toBe(true)
    expect(catalog.results.map((t) => t.id)).toEqual([125])
  })

  it('migrates Posted dates on refresh when the snapshot lacks postedAt', async () => {
    const stale = {
      version: 1,
      tags: [
        {
          id: 1,
          title: 'Old Snapshot',
          arranger: 'A',
          key: 'C',
          rating: 4,
          type: 'Barbershop',
          collection: null,
          hasSheet: true,
          audioParts: ['lead'],
          sheet: null,
        },
      ],
    }
    const fresh = {
      version: 1,
      tags: [
        {
          ...stale.tags[0],
          postedAt: '2026-11-02',
        },
      ],
    }
    const staleGz = await new Response(
      new Blob([JSON.stringify(stale)]).stream().pipeThrough(new CompressionStream('gzip')),
    ).arrayBuffer()
    const freshGz = await new Response(
      new Blob([JSON.stringify(fresh)]).stream().pipeThrough(new CompressionStream('gzip')),
    ).arrayBuffer()

    const fetchMock = vi.fn(async (url: string) => {
      const u = String(url)
      if (u.includes('core.json.gz')) {
        const body = u.includes('migrate=postedAt') ? freshGz : staleGz
        return new Response(body, { status: 200 })
      }
      if (u.includes('expansions.json')) {
        return new Response(JSON.stringify({ map: {} }), { status: 200 })
      }
      return new Response(null, { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const catalog = useCatalogStore()
    await catalog.load()
    expect(catalog.tags[0]?.postedAt ?? null).toBeNull()

    await catalog.load({ refresh: true, bypassIndexCache: true })
    expect(catalog.tags[0]?.postedAt).toBe('2026-11-02')
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('migrate=postedAt'))).toBe(
      true,
    )

    catalog.sortMode = 'posted'
    expect(catalog.results.map((t) => t.id)).toEqual([1])
    catalog.patchFilters({ requirePostedAt: true })
    expect(catalog.results.map((t) => t.id)).toEqual([1])
  })

  it('applies chip filters immediately', async () => {
    const core = {
      version: 1,
      tags: [
        {
          id: 1,
          title: 'A',
          arranger: 'Paul',
          key: 'Bb',
          rating: 4.5,
          type: 'Barbershop',
          collection: null,
          hasSheet: true,
          audioParts: ['lead'],
          sheet: null,
        },
        {
          id: 2,
          title: 'B',
          arranger: 'Other',
          key: 'C',
          rating: 2,
          type: 'Barbershop',
          collection: null,
          hasSheet: false,
          audioParts: [],
          sheet: null,
        },
      ],
    }
    const gz = await new Response(
      new Blob([JSON.stringify(core)]).stream().pipeThrough(new CompressionStream('gzip')),
    ).arrayBuffer()

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('core.json.gz')) {
          return new Response(gz, { status: 200 })
        }
        if (String(url).includes('expansions.json')) {
          return new Response(JSON.stringify({ map: {} }), { status: 200 })
        }
        return new Response(null, { status: 404 })
      }),
    )

    const catalog = useCatalogStore()
    await catalog.load()
    catalog.patchFilters({ hasSheet: true, arrangers: ['Paul'] })
    expect(catalog.results.map((t) => t.id)).toEqual([1])
    catalog.syncFromRoute({ q: '', sheet: '1', arr: 'Paul' }, 'title')
    expect(catalog.filters.hasSheet).toBe(true)
    expect(catalog.filters.arrangers).toEqual(['Paul'])
    catalog.clearFilters()
    catalog.setCacheReadyIndex(new Map([[2, { sheets: false, audio: true }]]))
    catalog.patchFilters({ cached: 'audio' })
    expect(catalog.results.map((t) => t.id)).toEqual([2])
    catalog.patchFilters({ cached: 'none' })
    expect(catalog.results.map((t) => t.id)).toEqual([1])
    catalog.setCacheReadyIndex(
      new Map([
        [1, { sheets: true, audio: false }],
        [2, { sheets: false, audio: true }],
      ]),
    )
    catalog.patchFilters({ cached: 'any', hasSheet: true, hasAudio: null })
    expect(catalog.results.map((t) => t.id)).toEqual([1])
    catalog.patchFilters({ cached: 'any', hasSheet: null, hasAudio: true })
    expect(catalog.results.map((t) => t.id)).toEqual([2])
  })

  it('supports pagination, selection, neighbors, and route patch', async () => {
    const tags = Array.from({ length: 500 }, (_, i) => ({
      id: i + 1,
      title: `Tag ${i + 1}`,
      arranger: 'A',
      key: 'C',
      rating: 3,
      type: 'Barbershop',
      collection: 'X',
      hasSheet: true,
      audioParts: ['lead'] as const,
      sheet: null,
    }))
    const gz = await new Response(
      new Blob([JSON.stringify({ version: 1, tags })]).stream().pipeThrough(new CompressionStream('gzip')),
    ).arrayBuffer()
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('core.json.gz')) return new Response(gz, { status: 200 })
        if (String(url).includes('expansions.json')) {
          return new Response(JSON.stringify({ map: {} }), { status: 200 })
        }
        return new Response(null, { status: 404 })
      }),
    )
    const catalog = useCatalogStore()
    await catalog.load()
    expect(catalog.results).toHaveLength(500)
    expect(catalog.hasMoreResults).toBe(false)
    expect(catalog.browseWindow.rows.length).toBeGreaterThan(0)
    // Same route re-sync still exposes the full list to the virtualizer.
    catalog.syncFromRoute({}, 'title')
    expect(catalog.results).toHaveLength(500)
    catalog.toggleSelect(1)
    catalog.toggleSelect(2)
    expect(catalog.selectedIds.size).toBe(2)
    catalog.clearSelection()
    expect(catalog.selectedIds.size).toBe(0)
    catalog.sortMode = 'id'
    expect(catalog.neighbors(1).next).toBe(2)
    expect(catalog.getById(1)?.title).toBe('Tag 1')
    catalog.clearFilters()
    expect(catalog.filterCount).toBe(0)
    catalog.sortMode = 'collection'
    expect(catalog.routeQueryPatch().sort).toBeUndefined()
    catalog.debouncedQuery = 'hello'
    catalog.sortMode = 'rating'
    expect(catalog.routeQueryPatch().sort).toBe('rating')
    catalog.syncFromRoute({}, 'rating')
    expect(catalog.sortMode).toBe('collection')
    expect(catalog.routeQueryPatch().sort).toBeUndefined()
    // Missing sort in route uses caller-provided default (HomeView → DEFAULT_BROWSE_SORT).
    catalog.syncFromRoute({}, 'collection')
    expect(catalog.sortMode).toBe('collection')
    catalog.syncFromRoute({ sort: 'title' }, 'title')
    expect(catalog.sortMode).toBe('title')
  })

  it('round-trips Browse URL state for copy/paste (q, sort, rev, filters)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 404 })),
    )
    const catalog = useCatalogStore()
    catalog.tags = [
      {
        id: 1,
        title: 'Hello',
        arranger: 'Paul',
        key: 'C',
        rating: 3,
        type: 'Barbershop',
        collection: 'Classic',
        hasSheet: true,
        audioParts: ['lead'],
        sheet: null,
      },
    ] as never
    catalog.loaded = true

    catalog.syncFromRoute(
      {
        q: 'hello',
        sort: 'year',
        rev: '1',
        sheet: '1',
        arr: 'Paul',
        col: 'Classic',
        ymin: '2000',
      },
      'year',
    )
    expect(catalog.queryText).toBe('hello')
    expect(catalog.sortMode).toBe('year')
    expect(catalog.sortReverse).toBe(true)
    expect(catalog.filters.hasSheet).toBe(true)
    expect(catalog.filters.arrangers).toEqual(['Paul'])
    expect(catalog.filters.collections).toEqual(['Classic'])
    expect(catalog.filters.yearMin).toBe(2000)

    const patch = catalog.routeQueryPatch()
    expect(patch).toMatchObject({
      q: 'hello',
      sort: 'year',
      rev: '1',
      sheet: '1',
      arr: 'Paul',
      col: 'Classic',
      ymin: '2000',
    })

    catalog.syncFromRoute({}, 'collection')
    expect(catalog.sortMode).toBe('collection')
    expect(catalog.sortReverse).toBe(false)
    expect(catalog.filters.hasSheet).toBeNull()

    catalog.syncFromRoute(patch, (patch.sort as 'year') || 'collection')
    expect(catalog.queryText).toBe('hello')
    expect(catalog.sortMode).toBe('year')
    expect(catalog.sortReverse).toBe(true)
    expect(catalog.filters.hasSheet).toBe(true)
  })

  it('falls back to sample manifest when indexes fail', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('manifest.json')) {
          return new Response(
            JSON.stringify({
              tags: [
                {
                  id: 99,
                  title: 'Fallback',
                  arranger: null,
                  key: null,
                  rating: null,
                  type: null,
                  collection: null,
                  hasSheet: false,
                  audioParts: [],
                  sheet: null,
                },
              ],
            }),
            { status: 200 },
          )
        }
        return new Response(null, { status: 500 })
      }),
    )
    const catalog = useCatalogStore()
    await catalog.load()
    expect(catalog.loaded).toBe(true)
    expect(catalog.tags[0]?.id).toBe(99)
  })

  it('restores catalog from persistent snapshot when fetch fails', async () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v)
      },
      removeItem: (k: string) => {
        store.delete(k)
      },
    }
    vi.stubGlobal('sessionStorage', storage)
    vi.stubGlobal('localStorage', storage)
    store.set(
      'singtags.catalogSnapshot.v1',
      JSON.stringify({
        tags: [
          {
            id: 42,
            title: 'Snapshot Tag',
            arranger: null,
            key: null,
            rating: null,
            type: null,
            collection: null,
            hasSheet: false,
            audioParts: [],
            sheet: null,
          },
        ],
        expansions: {},
      }),
    )
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Offline mode — not cached')
      }),
    )
    const catalog = useCatalogStore()
    await catalog.load()
    expect(catalog.loaded).toBe(true)
    expect(catalog.tags.map((t) => t.id)).toEqual([42])
    expect(catalog.error).toBeNull()
  })

  it('hydrates catalog synchronously from snapshot', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    }
    vi.stubGlobal('localStorage', storage)
    vi.stubGlobal('sessionStorage', storage)
    store.set(
      'singtags.catalogSnapshot.v1',
      JSON.stringify({
        tags: [
          {
            id: 7,
            title: 'Hydrated',
            arranger: null,
            key: null,
            rating: null,
            type: null,
            collection: null,
            hasSheet: false,
            audioParts: [],
            sheet: null,
          },
        ],
        expansions: {},
      }),
    )
    const catalog = useCatalogStore()
    expect(catalog.hydrateFromSnapshot()).toBe(true)
    expect(catalog.loaded).toBe(true)
    expect(catalog.tags[0]?.title).toBe('Hydrated')
  })

  it('hydrates lyrics from IndexedDB on startup', async () => {
    await clearIndexSnapshotsIdb()
    await putLyricsSnapshotIdb([
      { id: 5, lyrics: 'Hello lyrics line' },
    ])
    const catalog = useCatalogStore()
    expect(await catalog.hydrateLyricsFromIndexedDb()).toBe(true)
    expect(catalog.lyricsLoaded).toBe(true)
    expect(catalog.lyricsSnippet(5)).toMatch(/Hello lyrics/)
  })

  it('returns full collapsed lyrics for card snippets (CSS clamps visually)', async () => {
    await clearIndexSnapshotsIdb()
    const lyrics =
      "I love to sing'em I love to ring'em I love those barbershop, barbershop chords give me those barbershop chords!"
    expect(lyrics.length).toBeGreaterThan(110)
    await putLyricsSnapshotIdb([{ id: 2, lyrics }])
    const catalog = useCatalogStore()
    expect(await catalog.hydrateLyricsFromIndexedDb()).toBe(true)
    expect(catalog.lyricsSnippet(2)).toBe(lyrics)
    expect(catalog.lyricsSnippet(2)).not.toMatch(/…|\.\.\./)
  })

  it('revalidates lyrics from the network when online after IDB hydrate', async () => {
    await clearIndexSnapshotsIdb()
    await putLyricsSnapshotIdb([{ id: 26, lyrics: 'stale idb lyrics' }])

    const { useOfflineModeStore } = await import('./offlineMode')
    const offline = useOfflineModeStore()
    offline.setManualOffline(false)
    // Force browser-online for this unit test (jsdom/happy-dom can disagree).
    offline.browserOffline = false

    const fetchSpy = vi.fn(async (url: string) => {
      if (String(url).includes('lyrics.json.gz')) {
        return new Response(
          JSON.stringify({
            version: 1,
            docs: [{ id: 26, lyrics: 'Please dont give my daddy no more wine' }],
          }),
          { status: 200 },
        )
      }
      return new Response(null, { status: 404 })
    })
    vi.stubGlobal('fetch', fetchSpy)

    const catalog = useCatalogStore()
    expect(await catalog.hydrateLyricsFromIndexedDb()).toBe(true)
    expect(catalog.lyricsSnippet(26)).toMatch(/stale idb/)
    expect(offline.offline).toBe(false)
    await catalog.prefetchLyrics()
    expect(fetchSpy).toHaveBeenCalled()
    expect(catalog.lyricsSnippet(26)).toMatch(/no more wine/)
  })
})

describe('download helpers', () => {
  it('names transformed files', () => {
    expect(downloadFilename('lead', 'mp3', { pitchSemitones: 2, speed: 0.95 })).toBe(
      'lead_+2st_95pct.mp3',
    )
    expect(downloadFilename('lead', 'm4a', { pitchSemitones: 2, speed: 1 })).toBe('lead_+2st.m4a')
    expect(downloadFilename('lead', 'm4a', { pitchSemitones: 0, speed: 1 })).toBe('lead.m4a')
    expect(transformFilenameSuffix({ pitchSemitones: 0, speed: 1 })).toBe('')
  })

  it('builds zip bytes', () => {
    const data = buildZip([{ name: 'a/lead.m4a', data: new Uint8Array([1, 2, 3]) }])
    expect(data.byteLength).toBeGreaterThan(10)
    expect(MAX_QUEUE_TRACKS).toBe(100)
  })
})
