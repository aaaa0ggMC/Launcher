<script setup lang="ts">
/**
 * KitDivider —— 统一分割线（水平 / 垂直，可选居中文字标签）。
 */
withDefaults(
  defineProps<{
    label?: string
    vertical?: boolean
  }>(),
  {
    vertical: false
  }
)
</script>

<template>
  <div v-if="vertical" role="separator" aria-orientation="vertical" class="kit-divider--vertical" />
  <div v-else role="separator" aria-orientation="horizontal" class="kit-divider">
    <span class="kit-divider__line" />
    <span v-if="label" class="kit-divider__label">{{ label }}</span>
    <span v-if="label" class="kit-divider__line" />
  </div>
</template>

<style scoped>
.kit-divider {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  margin: 4px 0;
}

.kit-divider__line {
  flex: 1 1 auto;
  height: 1px;
  background: var(--kit-divider);
}

.kit-divider__label {
  flex: none;
  font-size: var(--kit-text-xs);
  font-weight: 500;
  color: rgba(var(--v-theme-on-surface-variant), 0.72);
  letter-spacing: 0.02em;
}

.kit-divider--vertical {
  align-self: stretch;
  width: 1px;
  min-height: 16px;
  background: var(--kit-divider);
  margin: 0 4px;
}
</style>
