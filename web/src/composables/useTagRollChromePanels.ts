/**
 * Tag Studio side / floating chrome: Parts, Marks, Sound Settings, Stack window.
 */
import { ref } from 'vue'

export function useTagRollChromePanels(closeCompetingDocks?: () => void) {
  const partsOpen = ref(false)
  const marksOpen = ref(false)
  const mixerOpen = ref(false)
  const chordPreviewOpen = ref(false)

  function closeSideRails(): void {
    partsOpen.value = false
    marksOpen.value = false
    mixerOpen.value = false
  }

  function toggleMarks(): void {
    if (marksOpen.value) {
      marksOpen.value = false
      return
    }
    marksOpen.value = true
    partsOpen.value = false
    mixerOpen.value = false
  }

  function toggleParts(): void {
    if (partsOpen.value) {
      partsOpen.value = false
      return
    }
    partsOpen.value = true
    marksOpen.value = false
    mixerOpen.value = false
  }

  function openMixDock(): void {
    mixerOpen.value = true
    partsOpen.value = false
    marksOpen.value = false
    closeCompetingDocks?.()
  }

  /** Media-bar Sound Settings chip: open/close the dock. */
  function onToggleMixer(): void {
    if (mixerOpen.value) {
      mixerOpen.value = false
      return
    }
    openMixDock()
  }

  function onToggleChordPreview(): void {
    chordPreviewOpen.value = !chordPreviewOpen.value
  }

  return {
    partsOpen,
    marksOpen,
    mixerOpen,
    chordPreviewOpen,
    closeSideRails,
    toggleMarks,
    toggleParts,
    openMixDock,
    onToggleMixer,
    onToggleChordPreview,
  }
}
