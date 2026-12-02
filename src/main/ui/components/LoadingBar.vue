<script setup lang="ts">
/**
 * Shared loading UI for every ability: an indeterminate top bar while loading,
 * an optional skeleton block, and an error alert. Usage:
 *   <LoadingBar :loading="loading" :error="error" skeleton />
 */
import { KitAlert, KitProgress } from '@ui/kit'

defineProps<{
  loading?: boolean
  error?: string
  /** show v-skeleton-loader while loading (for first-load placeholders) */
  skeleton?: boolean
  skeletonType?: string
}>()
</script>

<template>
  <div class="kit-loading-bar">
    <KitProgress v-if="loading" indeterminate class="mb-2" />
    <v-skeleton-loader
      v-if="skeleton && loading"
      :type="skeletonType ?? 'list-item-two-line,article'"
      class="mb-2"
    />
    <KitAlert v-if="error" tone="error" class="mb-3">
      {{ error }}
    </KitAlert>
  </div>
</template>
