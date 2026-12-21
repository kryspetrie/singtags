/**
 * Tag Studio side / floating chrome: Parts, Marks, Mixer, Chord preview.
 */
import { ref } from 'vue'

export function useTagRollChromePanels() {
  const partsOpen = ref(false)
  const marksOpen = ref(false)
  const mixerOpen = ref(false)
  const chordPreviewOpen = ref(false)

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

  function onToggleMixer(): void {
    mixerOpen.value = !mixerOpen.value
    if (mixerOpen.value) {
      partsOpen.value = false
      marksOpen.value = false
    }
  }

  function onToggleChordPreview(): void {
    chordPreviewOpen.value = !chordPreviewOpen.value
  }

  return {
    partsOpen,
    marksOpen,
    mixerOpen,
    chordPreviewOpen,
    toggleMarks,
    toggleParts,
    onToggleMixer,
    onToggleChordPreview,
  }
}
