<script setup lang="ts">
/**
 * KitCheckbox —— 统一复选框原语（支持勾选 / 半选 indeterminate / 标签 / 禁用）。
 */
import { computed } from 'vue'
import { useKitSurface } from '../composables/useKitSurface'

const props = withDefaults(
  defineProps<{
    modelValue?: boolean
    indeterminate?: boolean
    label?: string
    disabled?: boolean
  }>(),
  {
    modelValue: false,
    indeterminate: false,
    disabled: false
  }
)

const emit = defineEmits<{ 'update:modelValue': [boolean] }>()
useKitSurface()

const checked = computed(() => Boolean(props.modelValue))

function toggle(): void {
  if (props.disabled) return
  emit('update:modelValue', !checked.value)
}
</script>

<template>
  <label class="kit-checkbox" :class="{ 'kit-checkbox--disabled': disabled }">
    <button
      type="button"
      role="checkbox"
      class="kit-checkbox__box"
      :class="{ 'kit-checkbox__box--checked': checked || indeterminate }"
      :aria-checked="indeterminate ? 'mixed' : checked"
      :aria-label="label"
      :disabled="disabled"
      @click="toggle"
    >
      <v-icon v-if="indeterminate" size="14">mdi-minus</v-icon>
      <v-icon v-else-if="checked" size="14">mdi-check</v-icon>
    </button>
    <span v-if="label || $slots.default" class="kit-checkbox__label" @click="toggle">
      <slot>{{ label }}</slot>
    </span>
  </label>
</template>

<style scoped>
.kit-checkbox {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  user-select: none;
  min-height: 28px;
}

.kit-checkbox--disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.kit-checkbox__box {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 18px;
  height: 18px;
  padding: 0;
  border-radius: 5px;
  border: 1.5px solid var(--kit-control-border-hover);
  background: var(--kit-control-bg);
  color: rgb(var(--v-theme-on-primary));
  cursor: pointer;
  transition:
    background-color var(--kit-dur-fast) var(--kit-ease),
    border-color var(--kit-dur-fast) var(--kit-ease),
    box-shadow var(--kit-dur-fast) var(--kit-ease);
}

.kit-checkbox__box:hover:not(:disabled) {
  border-color: rgb(var(--v-theme-primary));
}

.kit-checkbox__box:focus-visible {
  outline: none;
  box-shadow: var(--kit-focus-ring);
}

.kit-checkbox__box--checked {
  background: rgb(var(--v-theme-primary));
  border-color: rgb(var(--v-theme-primary));
}

.kit-checkbox__label {
  font-size: var(--kit-text-base);
  color: rgb(var(--v-theme-on-surface));
  line-height: 1.4;
}
</style>
