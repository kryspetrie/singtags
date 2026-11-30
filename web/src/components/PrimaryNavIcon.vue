/**
 * Primary-nav glyph — Font Awesome when configured, unicode fallback otherwise.
 * Offline uses wifi + slash layers (free FA has no wifi-slash).
 */
<script setup lang="ts">
import type { PrimaryNavItem } from '../lib/primaryNav'

defineProps<{
  item: PrimaryNavItem
  iconClass?: string
}>()
</script>

<template>
  <font-awesome-layers
    v-if="item.faIcon?.[1] === 'wifi-slash'"
    :class="iconClass"
    aria-hidden="true"
  >
    <font-awesome-icon :icon="['fas', 'wifi']" />
    <font-awesome-icon :icon="['fas', 'slash']" transform="left-1 down-1" />
  </font-awesome-layers>
  <font-awesome-icon
    v-else-if="item.faIcon"
    :icon="item.faIcon"
    :class="iconClass"
    aria-hidden="true"
  />
  <span v-else :class="iconClass" aria-hidden="true">{{ item.icon }}</span>
</template>
