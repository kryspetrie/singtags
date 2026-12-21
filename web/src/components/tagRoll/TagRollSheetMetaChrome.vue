<script setup lang="ts">
import type { TagRollProject } from '../../lib/tagRoll/types'

defineProps<{
  project: TagRollProject
  hasMetaHeader: boolean
  hasMetaFooter: boolean
  isPageLayout: boolean
  sheetSizeStyle: Record<string, string>
  continuousMetaPadStyle: Record<string, string>
  pageTitleStyle: Record<string, string>
  pageFooterStyle: Record<string, string>
  variant: 'continuous-header' | 'page-header' | 'continuous-footer' | 'page-footer'
}>()
</script>

<template>
  <header
    v-if="variant === 'continuous-header' && hasMetaHeader"
    class="sheet-meta-header"
    :style="{ ...continuousMetaPadStyle, ...sheetSizeStyle }"
  >
    <p v-if="project.title?.trim()" class="meta-title">{{ project.title }}</p>
    <p v-if="project.subtitle?.trim()" class="meta-subtitle">{{ project.subtitle }}</p>
    <div
      v-if="project.composer?.trim() || project.arranger?.trim()"
      class="meta-credits"
    >
      <span class="meta-composer">{{ project.composer }}</span>
      <span class="meta-arranger">{{ project.arranger }}</span>
    </div>
  </header>
  <header
    v-else-if="variant === 'page-header' && hasMetaHeader"
    class="sheet-meta-header on-page"
    :style="{ ...pageTitleStyle, ...sheetSizeStyle }"
  >
    <p v-if="project.title?.trim()" class="meta-title">{{ project.title }}</p>
    <p v-if="project.subtitle?.trim()" class="meta-subtitle">{{ project.subtitle }}</p>
    <div
      v-if="project.composer?.trim() || project.arranger?.trim()"
      class="meta-credits"
    >
      <span class="meta-composer">{{ project.composer }}</span>
      <span class="meta-arranger">{{ project.arranger }}</span>
    </div>
  </header>
  <footer
    v-else-if="variant === 'page-footer' && hasMetaFooter"
    class="sheet-meta-footer on-page"
    :style="pageFooterStyle"
  >
    <p class="meta-note">{{ project.sheetNote }}</p>
  </footer>
  <footer
    v-else-if="variant === 'continuous-footer' && hasMetaFooter"
    class="sheet-meta-footer"
    :style="{ ...continuousMetaPadStyle, ...sheetSizeStyle }"
  >
    <p class="meta-note">{{ project.sheetNote }}</p>
  </footer>
</template>

<style scoped>
.sheet-meta-header {
  box-sizing: border-box;
  min-width: 100%;
  padding: 10px 28px 6px;
  text-align: center;
  color: #1a1a1a;
}
.sheet-meta-header.on-page {
  position: absolute;
  /* left / top / width from pageEdgeMarginsPx inline styles */
  z-index: 2;
  min-width: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  pointer-events: none;
}
/* Lyric ink matches noteheads; weight from Format (Academico Bold + Bold stroke). */
.meta-title {
  margin: 0;
  font-family: var(--sheet-text-font, serif);
  font-size: calc(1.35rem * var(--sheet-size, 1));
  font-weight: 700;
  letter-spacing: 0.01em;
  line-height: 1.2;
}
.meta-subtitle {
  margin: calc(4px * var(--sheet-size, 1)) 0 0;
  font-family: var(--sheet-text-font, serif);
  font-size: calc(0.95rem * var(--sheet-size, 1));
  font-style: italic;
  color: #3d3a34;
}
.meta-credits {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  margin-top: calc(10px * var(--sheet-size, 1));
  font-family: var(--sheet-text-font, serif);
  font-size: calc(0.82rem * var(--sheet-size, 1));
  color: #3d3a34;
}
.meta-composer {
  text-align: left;
}
.meta-arranger {
  text-align: right;
  margin-left: auto;
}
.sheet-meta-footer {
  box-sizing: border-box;
  min-width: 100%;
  padding: 8px 28px 12px;
  text-align: center;
}
.sheet-meta-footer.on-page {
  position: absolute;
  top: 0;
  z-index: 2;
  min-width: 0;
  padding: 0;
  pointer-events: none;
}
.meta-note {
  margin: 0;
  font-family: var(--sheet-text-font, serif);
  font-size: calc(0.78rem * var(--sheet-size, 1));
  color: #5a564e;
  font-style: italic;
}
</style>
