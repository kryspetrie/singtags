/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ref } from 'vue'
import App from './App.vue'
import { useFavoritesStore } from './stores/favorites'
import { useQueueStore } from './stores/queue'
import { useOfflineLibraryStore } from './stores/offlineLibrary'
import { useCatalogStore } from './stores/catalog'
import { usePreferencesStore } from './stores/preferences'
import { resetPwaInstallStateForTests } from './composables/usePwaInstall'

function stubMatchMedia(desktop: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('min-width: 768px') ? desktop : false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  })
}

const SHELL_ROUTES = [
  { path: '/', component: { template: '<div>home</div>' } },
  { path: '/favorites', component: { template: '<div />' } },
  { path: '/recent', component: { template: '<div />' } },
  { path: '/pitch-pipe', component: { template: '<div />' } },
  { path: '/roulette', name: 'roulette', component: { template: '<div />' } },
  { path: '/help', name: 'help', component: { template: '<div />' } },
  { path: '/settings', name: 'settings', component: { template: '<div />' } },
  { path: '/queue', name: 'queue', component: { template: '<div />' } },
  { path: '/tx', name: 'tx', component: { template: '<div />' } },
  { path: '/rx', name: 'rx', component: { template: '<div />' } },
  { path: '/labs', name: 'labs', component: { template: '<div />' } },
  { path: '/recorder', name: 'recorder', component: { template: '<div />' } },
]

describe('App shell', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPwaInstallStateForTests()
    stubMatchMedia(false)
    setActivePinia(createPinia())
  })

  it('renders brand and nav links', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const favorites = useFavoritesStore()
    vi.spyOn(favorites, 'ensureLoaded').mockResolvedValue()
    vi.spyOn(useOfflineLibraryStore(), 'loadManifests').mockResolvedValue()
    favorites.$patch({ records: [{ tagId: 1 } as never], loaded: true })
    useQueueStore().add({ tagId: 1, title: 'T', part: 'lead', path: 'x' })

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<div>home</div>' } },
        { path: '/tag/:id', name: 'tag', component: { template: '<div>tag</div>' }, props: true },
        { path: '/favorites', component: { template: '<div />' } },
        { path: '/recent', component: { template: '<div />' } },
        { path: '/pitch-pipe', component: { template: '<div />' } },
        { path: '/queue', name: 'queue', component: { template: '<div />' } },
        { path: '/settings', name: 'settings', component: { template: '<div />' } },
        { path: '/tx', name: 'tx', component: { template: '<div />' } },
        { path: '/rx', name: 'rx', component: { template: '<div />' } },
        { path: '/labs', name: 'labs', component: { template: '<div />' } },
      ],
    })
    await router.push('/')
    const w = mount(App, { global: { plugins: [pinia, router] } })
    await flushPromises()
    expect(w.text()).toContain('SingTags')
    expect(w.find('.brand-tagline').exists()).toBe(true)
    expect(w.text()).toMatch(/Browse|Recent|Favorites|More/)
    expect(w.find('.top-back').exists()).toBe(false)
    await router.push('/tag/1')
    await flushPromises()
    expect(w.find('.top-back').exists()).toBe(true)
    expect(w.find('.top-back').text()).toMatch(/Browse|Back|Favorites|Practice/)
    w.unmount()
  })

  it('shows Roulette in primary nav by default', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    vi.spyOn(useFavoritesStore(), 'ensureLoaded').mockResolvedValue()
    vi.spyOn(useOfflineLibraryStore(), 'loadManifests').mockResolvedValue()

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<div />' } },
        { path: '/roulette', name: 'roulette', component: { template: '<div />' } },
      ],
    })
    await router.push('/')
    const w = mount(App, { global: { plugins: [pinia, router] } })
    await flushPromises()

    expect(w.find('.topnav a[href="/roulette"]').exists()).toBe(true)
    expect(w.find('.bottom a[href="/roulette"]').exists()).toBe(true)
    expect(w.find('.bottom').exists()).toBe(true)
    expect(w.find('.bottom a[href="/roulette"]').exists()).toBe(true)
    w.unmount()
  })

  it('captures beforeinstallprompt without showing an install toast', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    usePreferencesStore().dismissBrowseWelcome()
    vi.spyOn(useFavoritesStore(), 'ensureLoaded').mockResolvedValue()
    vi.spyOn(useCatalogStore(), 'hydrateFromIndexedDb').mockResolvedValue(false)
    vi.spyOn(useCatalogStore(), 'load').mockResolvedValue()
    vi.spyOn(useOfflineLibraryStore(), 'loadManifests').mockResolvedValue()
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { template: '<div />' } }],
    })
    await router.push('/')
    const w = mount(App, { global: { plugins: [pinia, router] } })
    await flushPromises()
    const prompt = vi.fn(async () => {})
    const ev = new Event('beforeinstallprompt')
    Object.assign(ev, {
      prompt,
      userChoice: Promise.resolve({ outcome: 'dismissed' }),
      preventDefault: () => {},
    })
    window.dispatchEvent(ev)
    await flushPromises()
    // Install is offered via welcome / More / About — not an auto toast.
    expect(w.text()).not.toMatch(/Install SingTags/)
    w.unmount()
  })

  it('clears stale pwaInstalled when browser re-offers beforeinstallprompt', async () => {
    localStorage.setItem('singtags.pwaInstalled', '1')
    resetPwaInstallStateForTests()
    const pinia = createPinia()
    setActivePinia(pinia)
    usePreferencesStore().dismissBrowseWelcome()
    vi.spyOn(useFavoritesStore(), 'ensureLoaded').mockResolvedValue()
    vi.spyOn(useCatalogStore(), 'hydrateFromIndexedDb').mockResolvedValue(false)
    vi.spyOn(useCatalogStore(), 'load').mockResolvedValue()
    vi.spyOn(useOfflineLibraryStore(), 'loadManifests').mockResolvedValue()
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { template: '<div />' } }],
    })
    await router.push('/')
    const w = mount(App, { global: { plugins: [pinia, router] } })
    await flushPromises()
    const ev = new Event('beforeinstallprompt')
    Object.assign(ev, {
      prompt: vi.fn(async () => {}),
      userChoice: Promise.resolve({ outcome: 'dismissed' }),
      preventDefault: () => {},
    })
    window.dispatchEvent(ev)
    await flushPromises()
    expect(localStorage.getItem('singtags.pwaInstalled')).toBeNull()
    expect(w.text()).not.toMatch(/Install SingTags/)
    w.unmount()
  })

  it('marks installed when appinstalled fires after Chrome title-bar install', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    usePreferencesStore().dismissBrowseWelcome()
    vi.spyOn(useFavoritesStore(), 'ensureLoaded').mockResolvedValue()
    vi.spyOn(useCatalogStore(), 'hydrateFromIndexedDb').mockResolvedValue(false)
    vi.spyOn(useCatalogStore(), 'load').mockResolvedValue()
    vi.spyOn(useOfflineLibraryStore(), 'loadManifests').mockResolvedValue()
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { template: '<div />' } }],
    })
    await router.push('/')
    const w = mount(App, { global: { plugins: [pinia, router] } })
    await flushPromises()
    window.dispatchEvent(new Event('appinstalled'))
    await flushPromises()
    expect(localStorage.getItem('singtags.pwaInstalled')).toBe('1')
    w.unmount()
  })

  it('shows global offline banner when offline with cached catalog', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    const pinia = createPinia()
    setActivePinia(pinia)
    vi.spyOn(useFavoritesStore(), 'ensureLoaded').mockResolvedValue()
    vi.spyOn(useCatalogStore(), 'hydrateFromIndexedDb').mockResolvedValue(false)
    vi.spyOn(useCatalogStore(), 'load').mockResolvedValue()
    const offlineLib = useOfflineLibraryStore()
    offlineLib.catalogCachedAt = '2026-01-01T00:00:00.000Z'
    offlineLib.sheetsStatus = 'done'
    vi.spyOn(offlineLib, 'loadManifests').mockResolvedValue()

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { template: '<div />' } }],
    })
    await router.push('/')
    const w = mount(App, { global: { plugins: [pinia, router] } })
    await flushPromises()
    const banner = w.find('.offline-banner')
    expect(banner.exists()).toBe(true)
    expect(banner.text()).toMatch(/Offline/)
    expect(banner.text()).toContain('Offline settings')
    w.unmount()
  })

  it('shows dismissible pack download progress snack while sheets download runs', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    vi.spyOn(useFavoritesStore(), 'ensureLoaded').mockResolvedValue()
    vi.spyOn(useCatalogStore(), 'hydrateFromIndexedDb').mockResolvedValue(false)
    vi.spyOn(useCatalogStore(), 'load').mockResolvedValue()
    const offlineLib = useOfflineLibraryStore()
    vi.spyOn(offlineLib, 'loadManifests').mockResolvedValue()

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<div />' } },
        { path: '/settings', component: { template: '<div />' } },
        { path: '/tx', name: 'tx', component: { template: '<div />' } },
        { path: '/rx', name: 'rx', component: { template: '<div />' } },
        { path: '/labs', name: 'labs', component: { template: '<div />' } },
        { path: '/queue', name: 'queue', component: { template: '<div />' } },
      ],
    })
    await router.push('/')
    const w = mount(App, { global: { plugins: [pinia, router] } })
    await flushPromises()

    expect(w.find('.toast-progress').exists()).toBe(false)

    offlineLib.sheetsStatus = 'running'
    offlineLib.sheetsProgress = {
      done: 2,
      total: 10,
      ratio: 0.2,
      label: 'Sheets 2/10',
      doneBytes: 0,
      totalBytes: 0,
    }
    await flushPromises()

    const progress = w.find('.toast-progress')
    expect(progress.exists()).toBe(true)
    expect(progress.text()).toContain('Sheets 2/10')
    expect(progress.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('20')
    expect(progress.find('a[href="/settings?tab=offline"]').exists()).toBe(false)

    const details = progress.findAll('button').find((b) => b.text() === 'Details')!
    await details.trigger('click')
    await flushPromises()
    expect(document.body.textContent).toMatch(/Downloading from SingTags/)
    expect(document.body.textContent).toMatch(/Sheets 2\/10/)

    const close = [...document.body.querySelectorAll('button')].find((b) => b.textContent === 'Close')
    close?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()
    expect(document.body.textContent).not.toMatch(/Song cache settings/)

    await progress.findAll('button').find((b) => b.text() === 'Dismiss')!.trigger('click')
    await flushPromises()
    expect(w.find('.toast-progress').exists()).toBe(false)

    // Download still running after dismiss — snack stays hidden.
    offlineLib.sheetsProgress = {
      done: 5,
      total: 10,
      ratio: 0.5,
      label: 'Sheets 5/10',
      doneBytes: 0,
      totalBytes: 0,
    }
    await flushPromises()
    expect(w.find('.toast-progress').exists()).toBe(false)

    offlineLib.sheetsStatus = 'done'
    offlineLib.sheetsProgress = null
    await flushPromises()
    expect(w.text()).toMatch(/Offline library updated/)
    w.unmount()
  })

  it('uses a desktop sidebar instead of topnav when enabled', async () => {
    stubMatchMedia(true)
    const pinia = createPinia()
    setActivePinia(pinia)
    vi.spyOn(useFavoritesStore(), 'ensureLoaded').mockResolvedValue()
    vi.spyOn(useOfflineLibraryStore(), 'loadManifests').mockResolvedValue()
    const prefs = usePreferencesStore()
    prefs.setPrimaryNavDesktopSidebar(true)

    const router = createRouter({
      history: createMemoryHistory(),
      routes: SHELL_ROUTES,
    })
    await router.push('/')
    const w = mount(App, { global: { plugins: [pinia, router] }, attachTo: document.body })
    await flushPromises()

    expect(w.find('.app.desktop-sidebar').exists()).toBe(true)
    expect(w.find('.topnav').exists()).toBe(false)
    expect(w.find('.side-nav').exists()).toBe(true)
    expect(w.find('.side-nav a[href="/"]').exists()).toBe(true)
    expect(w.find('.side-collapse').exists()).toBe(true)
    expect(document.documentElement.style.getPropertyValue('--sidebar-nav-w')).toBe('208px')
    expect(w.find('.side-nav.collapsed').exists()).toBe(false)
    expect(w.find('.side-nav a[href="/"] .side-ico').exists()).toBe(true)
    expect(w.find('.side-nav a[href="/"] .side-label').text()).toBe('Browse')

    w.unmount()
  })

  it('collapses the desktop sidebar to icons with hover tips and persists state', async () => {
    stubMatchMedia(true)
    const pinia = createPinia()
    setActivePinia(pinia)
    vi.spyOn(useFavoritesStore(), 'ensureLoaded').mockResolvedValue()
    vi.spyOn(useOfflineLibraryStore(), 'loadManifests').mockResolvedValue()
    const prefs = usePreferencesStore()
    prefs.setPrimaryNavDesktopSidebar(true)

    const router = createRouter({
      history: createMemoryHistory(),
      routes: SHELL_ROUTES,
    })
    await router.push('/')
    const w = mount(App, { global: { plugins: [pinia, router] }, attachTo: document.body })
    await flushPromises()

    await w.find('.side-collapse').trigger('click')
    await flushPromises()

    expect(prefs.primaryNavDesktopSidebarCollapsed).toBe(true)
    expect(localStorage.getItem('singtags.primaryNav.desktopSidebar.collapsed.v1')).toBe('1')
    expect(w.find('.side-nav.collapsed').exists()).toBe(true)
    expect(w.find('.side-nav a[href="/"] .side-label').exists()).toBe(false)
    expect(w.find('.side-nav a[href="/"] .side-tip').text()).toBe('Browse')
    expect(document.documentElement.style.getPropertyValue('--sidebar-nav-w')).toBe('56px')

    w.unmount()
  })

  it('pins Sing mode into the desktop sidebar when configured', async () => {
    stubMatchMedia(true)
    const pinia = createPinia()
    setActivePinia(pinia)
    vi.spyOn(useFavoritesStore(), 'ensureLoaded').mockResolvedValue()
    vi.spyOn(useOfflineLibraryStore(), 'loadManifests').mockResolvedValue()
    const prefs = usePreferencesStore()
    prefs.setPrimaryNavDesktopSidebar(true)
    prefs.setPrimaryNavInMore('sidebar', 'sing-mode', false)
    prefs.movePrimaryNav('sidebar', 'sing-mode', 0)

    const router = createRouter({
      history: createMemoryHistory(),
      routes: SHELL_ROUTES,
    })
    await router.push('/')
    const w = mount(App, { global: { plugins: [pinia, router] }, attachTo: document.body })
    await flushPromises()

    expect(w.find('.side-nav input[aria-label="Sing mode"]').exists()).toBe(true)
    expect(w.find('.side-nav .side-label').text()).toMatch(/Sing mode|Browse/)

    w.unmount()
  })

  it('restores a collapsed desktop sidebar from localStorage', async () => {
    stubMatchMedia(true)
    localStorage.setItem('singtags.primaryNav.desktopSidebar.v1', '1')
    localStorage.setItem('singtags.primaryNav.desktopSidebar.collapsed.v1', '1')
    const pinia = createPinia()
    setActivePinia(pinia)
    vi.spyOn(useFavoritesStore(), 'ensureLoaded').mockResolvedValue()
    vi.spyOn(useOfflineLibraryStore(), 'loadManifests').mockResolvedValue()

    const router = createRouter({
      history: createMemoryHistory(),
      routes: SHELL_ROUTES,
    })
    await router.push('/')
    const w = mount(App, { global: { plugins: [pinia, router] }, attachTo: document.body })
    await flushPromises()

    expect(w.find('.side-nav.collapsed').exists()).toBe(true)
    expect(w.find('.side-nav a[href="/"] .side-label').exists()).toBe(false)
    expect(document.documentElement.style.getPropertyValue('--sidebar-nav-w')).toBe('56px')

    w.unmount()
  })

  it('uses a title-bar-less desktop sidebar with brand chrome in the rail', async () => {
    stubMatchMedia(true)
    const pinia = createPinia()
    setActivePinia(pinia)
    vi.spyOn(useFavoritesStore(), 'ensureLoaded').mockResolvedValue()
    vi.spyOn(useOfflineLibraryStore(), 'loadManifests').mockResolvedValue()
    const prefs = usePreferencesStore()
    prefs.setPrimaryNavDesktopSidebar(true)

    const router = createRouter({
      history: createMemoryHistory(),
      routes: SHELL_ROUTES,
    })
    await router.push('/')
    const w = mount(App, { global: { plugins: [pinia, router] }, attachTo: document.body })
    await flushPromises()

    expect(w.find('.app.desktop-sidebar').exists()).toBe(true)
    expect(w.find('header.top').exists()).toBe(false)
    expect(w.find('.side-brand-name').text()).toBe('SingTags')
    expect(w.find('.side-brand-mark').exists()).toBe(false)
    expect(w.find('.side-account').exists()).toBe(false)
    expect(w.find('.chrome-overlay').exists()).toBe(true)
    expect(w.find('.chrome-overlay .app-notes').exists()).toBe(true)

    w.unmount()
  })

  it('does not toast success when a pack download is only paused', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    vi.spyOn(useFavoritesStore(), 'ensureLoaded').mockResolvedValue()
    vi.spyOn(useCatalogStore(), 'hydrateFromIndexedDb').mockResolvedValue(false)
    vi.spyOn(useCatalogStore(), 'load').mockResolvedValue()
    const offlineLib = useOfflineLibraryStore()
    offlineLib.audioStatus = 'done'
    vi.spyOn(offlineLib, 'loadManifests').mockResolvedValue()

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<div />' } },
        { path: '/tx', name: 'tx', component: { template: '<div />' } },
        { path: '/rx', name: 'rx', component: { template: '<div />' } },
        { path: '/labs', name: 'labs', component: { template: '<div />' } },
        { path: '/queue', name: 'queue', component: { template: '<div />' } },
        { path: '/settings', name: 'settings', component: { template: '<div />' } },
      ],
    })
    await router.push('/')
    const w = mount(App, { global: { plugins: [pinia, router] } })
    await flushPromises()

    offlineLib.sheetsStatus = 'running'
    await flushPromises()
    expect(w.find('.toast-progress').exists()).toBe(true)

    offlineLib.sheetsStatus = 'paused'
    await flushPromises()
    expect(w.find('.toast-progress').exists()).toBe(false)
    expect(w.text()).not.toMatch(/Offline library updated/)
    w.unmount()
  })
})

// silence unused in stub-heavy file
void ref
