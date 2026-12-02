<script setup lang="ts">
/**
 * KitTabs —— 统一标签页切换栏。
 *
 * 支持 pill（胶囊式）与 underline（底线式）两种变体，支持图标与计数角标，
 * 横向空间不足时自然平滑滚动不换行坍塌。
 */
import { useKitSurface } from '../composables/useKitSurface'

export interface KitTabItem {
  key: string
  label: string
  icon?: string
  badge?: string | number
  disabled?: boolean
}

withDefaults(
  defineProps<{
    modelValue: string
    items: readonly KitTabItem[]
    variant?: 'pill' | 'underline'
  }>(),
  {
    variant: 'pill'
  }
)

const emit = defineEmits<{ 'update:modelValue': [string] }>()
useKitSurface()

function select(item: KitTabItem): void {
  if (item.disabled) return
  emit('update:modelValue', item.key)
}
</script>

<template>
  <div role="tablist" class="kit-tabs" :class="`kit-tabs--${variant}`">
    <button
      v-for="item in items"
      :key="item.key"
      type="button"
      role="tab"
      class="kit-tab"
      :class="{
        'kit-tab--active': item.key === modelValue,
        'kit-tab--disabled': item.disabled
      }"
      :aria-selected="item.key === modelValue"
      :disabled="item.disabled"
      @click="select(item)"
    >
      <v-icon v-if="item.icon" size="16">{{ item.icon }}</v-icon>
      <span class="kit-tab__label">{{ item.label }}</span>
      <span v-if="item.badge !== undefined" class="kit-tab__badge kit-num">{{ item.badge }}</span>
    </button>
  </div>
</template>

<style scoped>
.kit-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}

.kit-tabs::-webkit-scrollbar {
  display: none;
}

.kit-tabs--underline {
  gap: 2px;
  border-bottom: 1px solid var(--kit-divider);
}

.kit-tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
  height: 34px;
  padding: 0 12px;
  margin: 0;
  border: 0;
  background: transparent;
  color: rgba(var(--v-theme-on-surface-variant), 0.88);
  font-family: inherit;
  font-size: var(--kit-text-sm);
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  transition:
    background-color var(--kit-dur-fast) var(--kit-ease),
    color var(--kit-dur-fast) var(--kit-ease);
}

.kit-tabs--pill .kit-tab {
  border-radius: var(--kit-radius-md);
}

.kit-tabs--pill .kit-tab:hover:not(:disabled):not(.kit-tab--active) {
  background: var(--kit-control-bg-hover);
  color: rgb(var(--v-theme-on-surface));
}

.kit-tabs--pill .kit-tab--active {
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
}

.kit-tabs--underline .kit-tab {
  height: 38px;
  border-radius: var(--kit-radius-sm) var(--kit-radius-sm) 0 0;
}

.kit-tabs--underline .kit-tab:hover:not(:disabled):not(.kit-tab--active) {
  color: rgb(var(--v-theme-on-surface));
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.kit-tabs--underline .kit-tab--active {
  color: rgb(var(--v-theme-primary));
}

.kit-tabs--underline .kit-tab--active::after {
  content: '';
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: 0;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: rgb(var(--v-theme-primary));
}

.kit-tab:focus-visible {
  outline: none;
  box-shadow: var(--kit-focus-ring);
}

.kit-tab--disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.kit-tab__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: var(--kit-radius-pill);
  background: rgba(var(--v-theme-on-surface), 0.1);
  font-size: 0.6875rem;
  font-weight: 600;
  line-height: 1;
}

.kit-tab--active .kit-tab__badge {
  background: rgba(var(--v-theme-primary), 0.22);
  color: rgb(var(--v-theme-primary));
}
</style>
