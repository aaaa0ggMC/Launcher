<script setup lang="ts">
/**
 * KitSegmented —— 统一分段控制器。
 *
 * 适用于 2–5 项互斥切换（如宽/中/窄、开/关/自动、视图切换），
 * 替代散乱的 radio group 或零散按钮组，共享同一圆角槽与焦点环规范。
 */
import { computed } from 'vue'
import { useKitSurface } from '../composables/useKitSurface'

export interface SegmentedOption {
  label: string
  value: string | number
  icon?: string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    modelValue: string | number
    options: readonly (SegmentedOption | string)[]
    size?: 'sm' | 'md'
    block?: boolean
    disabled?: boolean
  }>(),
  {
    size: 'md',
    block: false,
    disabled: false
  }
)

const emit = defineEmits<{ 'update:modelValue': [string | number] }>()

useKitSurface()

const normalized = computed<SegmentedOption[]>(() =>
  props.options.map((o) => (typeof o === 'string' ? { label: o, value: o } : o))
)

function select(opt: SegmentedOption): void {
  if (props.disabled || opt.disabled || opt.value === props.modelValue) return
  emit('update:modelValue', opt.value)
}
</script>

<template>
  <div
    role="radiogroup"
    class="kit-segmented"
    :class="[
      `kit-segmented--${size}`,
      {
        'kit-segmented--block': block,
        'kit-segmented--disabled': disabled
      }
    ]"
  >
    <button
      v-for="opt in normalized"
      :key="String(opt.value)"
      type="button"
      role="radio"
      class="kit-segmented__item"
      :class="{
        'kit-segmented__item--active': opt.value === modelValue,
        'kit-segmented__item--disabled': disabled || opt.disabled
      }"
      :aria-checked="opt.value === modelValue"
      :disabled="disabled || opt.disabled"
      @click="select(opt)"
    >
      <v-icon v-if="opt.icon" :size="size === 'sm' ? 15 : 16">{{ opt.icon }}</v-icon>
      <span class="kit-segmented__label">{{ opt.label }}</span>
    </button>
  </div>
</template>

<style scoped>
.kit-segmented {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: var(--kit-radius-md);
  background: var(--kit-control-bg);
  border: 1px solid var(--kit-control-border);
  box-sizing: border-box;
  max-width: 100%;
}

.kit-segmented--block {
  display: flex;
  width: 100%;
}

.kit-segmented--disabled {
  opacity: 0.48;
  pointer-events: none;
}

.kit-segmented__item {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  margin: 0;
  border: 0;
  border-radius: var(--kit-radius-sm);
  background: transparent;
  color: rgba(var(--v-theme-on-surface-variant), 0.92);
  font-family: inherit;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  transition:
    background-color var(--kit-dur-fast) var(--kit-ease),
    color var(--kit-dur-fast) var(--kit-ease),
    box-shadow var(--kit-dur-fast) var(--kit-ease);
}

.kit-segmented--block .kit-segmented__item {
  flex: 1 1 0;
  min-width: 0;
}

.kit-segmented--sm .kit-segmented__item {
  height: 24px;
  padding: 0 10px;
  font-size: var(--kit-text-xs);
}

.kit-segmented--md .kit-segmented__item {
  height: 30px;
  padding: 0 12px;
  font-size: var(--kit-text-sm);
}

.kit-segmented__item:hover:not(:disabled):not(.kit-segmented__item--active) {
  color: rgb(var(--v-theme-on-surface));
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.kit-segmented__item:focus-visible {
  outline: none;
  box-shadow: var(--kit-focus-ring);
}

.kit-segmented__item--active {
  background: rgba(var(--v-theme-primary), 0.18);
  color: rgb(var(--v-theme-primary));
  box-shadow: inset 0 0 0 1px rgba(var(--v-theme-primary), 0.34);
}

.kit-segmented__item--disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.kit-segmented__label {
  overflow: hidden;
}
</style>
