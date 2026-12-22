import { ref } from 'vue'

/**
 * Whether the Chords catalog “More / Chromatic” section is expanded.
 * Keyboard cycling reads this so hidden chromatic chords stay out of the walk.
 */
export const chordPickMoreOpen = ref(false)
