/**
 * Appearance-tab navigation layout editing for Settings.
 */
import { computed } from 'vue'
import { usePreferencesStore } from '../../stores/preferences'
import { useSortableListDrag } from '../../composables/useSortableListDrag'
import {
  PRIMARY_NAV_ITEMS,
  PRIMARY_NAV_PIN_COUNT,
  canHidePrimaryNav,
  defaultPrimaryNavLayout,
  isPrimaryNavChromeToggleId,
  isPrimaryNavId,
  isPrimaryNavLab,
  isPrimaryNavSlotAvailable,
  preferredPinCountForLayout,
  resolvePrimaryNavPinCount,
  type PrimaryNavChromeMode,
  type PrimaryNavGates,
  type PrimaryNavSlotId,
} from '../../lib/primaryNav'
import { primaryNavFitCapacity } from '../../lib/primaryNavFit'

export function useSettingsNavLayout() {
  const prefs = usePreferencesStore()

  const primaryNavGates = computed(
    (): PrimaryNavGates => ({
      localLibraryEnabled: prefs.localLibraryEnabled,
      singTogetherEnabled: prefs.singTogetherEnabled,
      webrtcTransferEnabled: prefs.webrtcTransferEnabled,
      digitalTunerEnabled: prefs.digitalTunerEnabled,
    }),
  )

  const navChromeMode = computed((): PrimaryNavChromeMode =>
    prefs.primaryNavDesktopSidebar ? 'sidebar' : 'topbar',
  )

  const editingNavLayout = computed(() => prefs.primaryNavLayouts[navChromeMode.value])

  const navOrderRows = computed(() => {
    const gates = primaryNavGates.value
    const layout = editingNavLayout.value
    const mode = navChromeMode.value
    const preferred = preferredPinCountForLayout(layout, mode)
    const pinCount = resolvePrimaryNavPinCount(preferred, primaryNavFitCapacity.value, mode)
    const inMoreSet = new Set(layout.inMore)
    let pinSlotIndex = 0
    return layout.order.map((id, index) => {
      const available = isPrimaryNavSlotAvailable(id, gates, layout.hidden, mode)
      const prefersMore = mode === 'sidebar' && inMoreSet.has(id)
      let pinned = false
      if (available && !(mode === 'sidebar' && prefersMore)) {
        pinned = pinSlotIndex < pinCount
        pinSlotIndex += 1
      }
      const lab = isPrimaryNavId(id) && isPrimaryNavLab(id)
      const canHide = isPrimaryNavChromeToggleId(id)
        ? true
        : isPrimaryNavId(id) && canHidePrimaryNav(id)
      const canPlace = mode === 'sidebar'
      return {
        id,
        index,
        item: PRIMARY_NAV_ITEMS[id],
        available,
        pinned,
        prefersMore,
        overflowToMore: available && !prefersMore && !pinned && mode === 'sidebar',
        lab,
        canHide,
        canPlace,
        hideChecked: lab
          ? !available
          : layout.hidden.includes(id),
        chromeToggle: isPrimaryNavChromeToggleId(id),
      }
    })
  })

  const showingPinCount = computed(() => {
    const mode = navChromeMode.value
    const preferred = preferredPinCountForLayout(editingNavLayout.value, mode)
    return resolvePrimaryNavPinCount(preferred, primaryNavFitCapacity.value, mode)
  })

  const isSidebarNavChrome = computed(() => navChromeMode.value === 'sidebar')

  const { onHandlePointerDown, onDragEnter, rowDragClass, listDraggingClass } =
    useSortableListDrag<PrimaryNavSlotId>({
      rowSelector: 'li.nav-order-row',
      onReorder: (id, toIndex) => {
        prefs.movePrimaryNav(navChromeMode.value, id, toIndex)
      },
    })

  function onNavHideChange(id: PrimaryNavSlotId, hide: boolean): void {
    if (isPrimaryNavId(id) && isPrimaryNavLab(id)) {
      const on = !hide
      switch (id) {
        case 'library':
          prefs.setLocalLibraryEnabled(on)
          break
        case 'matcher':
          prefs.setSingTogetherEnabled(on)
          break
        case 'wireless':
          prefs.setWebrtcTransferEnabled(on)
          break
      }
      return
    }
    prefs.setPrimaryNavHidden(navChromeMode.value, id, hide)
  }

  function onNavInMoreChange(id: PrimaryNavSlotId, inMore: boolean): void {
    prefs.setPrimaryNavInMore('sidebar', id, inMore)
  }

  function navSlotLabel(row: {
    available: boolean
    pinned: boolean
    prefersMore?: boolean
    overflowToMore?: boolean
  }): string {
    if (!row.available) return 'Hidden'
    if (navChromeMode.value === 'sidebar') {
      if (row.prefersMore) return 'In More'
      if (row.overflowToMore) return 'Sidebar → More (no room)'
      return 'In Sidebar'
    }
    if (!row.pinned) return 'In More'
    return 'In menu bar'
  }

  const isNavLayoutDefault = computed(() => {
    const mode = navChromeMode.value
    const layout = prefs.primaryNavLayouts[mode]
    const def = defaultPrimaryNavLayout(mode)
    if (mode === 'sidebar') {
      return (
        layout.order.join() === def.order.join() &&
        layout.hidden.length === 0 &&
        layout.inMore.join() === def.inMore.join()
      )
    }
    return (
      layout.order.join() === def.order.join() &&
      layout.hidden.length === 0 &&
      !layout.pinOverride &&
      layout.pinCount === PRIMARY_NAV_PIN_COUNT
    )
  })

  return {
    prefs,
    navChromeMode,
    editingNavLayout,
    navOrderRows,
    showingPinCount,
    isSidebarNavChrome,
    onHandlePointerDown,
    onDragEnter,
    rowDragClass,
    listDraggingClass,
    onNavHideChange,
    onNavInMoreChange,
    navSlotLabel,
    isNavLayoutDefault,
  }
}
