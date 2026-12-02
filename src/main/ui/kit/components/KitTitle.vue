<script setup lang="ts">
/** KitTitle —— 统一标题原语（page / h / sub 三级）。 */
defineProps<{
  level?: 'page' | 'h' | 'sub'
  icon?: string
}>()
</script>

<template>
  <div
    class="kit-title"
    :class="{
      'kit-title--page': level === 'page',
      'kit-title--sub': level === 'sub'
    }"
  >
    <v-icon v-if="icon" class="kit-title__icon" :size="level === 'page' ? 20 : 17">{{
      icon
    }}</v-icon>
    <span class="kit-title__text"><slot /></span>
  </div>
</template>

<style scoped>
.kit-title__text {
  min-width: 0;
}
</style>
