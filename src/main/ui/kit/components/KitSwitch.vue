<script setup lang="ts">
/**
 * KitSwitch —— 统一自研拨动开关。
 *
 * 干净的胶囊轨道 + 平滑滑块 + 焦点环，彻底脱离 Vuetify 内部布局与多余底线。
 */
import { computed, useAttrs, type StyleValue } from 'vue'
import { useKitSurface } from '../composables/useKitSurface'
import { resolveDensity, useKitDensity } from '../layout/density'
import type { KitAlign } from '../layout/align'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  size?: 'sm' | 'md' | 'lg' | 'inline' | 'input'
  modelValue?: boolean | null
  label?: string
  disabled?: boolean
  align?: KitAlign
}>()

const emit = defineEmits<{ 'update:modelValue': [boolean] }>()
const attrs = useAttrs()
useKitSurface()

const sizeClass = computed(() => {
  if (props.size === 'sm' || props.size === 'md' || props.size === 'lg') return props.size
  const d = resolveDensity(props.size, useKitDensity())
  return d === 'inline' ? 'sm' : 'md'
})

const checked = computed(() => Boolean(props.modelValue))

const rootStyle = computed(() => ({
  '--kit-field-align': props.align ?? 'center'
}))

const switchAttrs = computed(() =>
  Object.fromEntries(Object.entries(attrs).filter(([k]) => k !== 'class' && k !== 'style'))
)

function toggle(): void {
  if (props.disabled) return
  emit('update:modelValue', !checked.value)
}
</script>

<template>
  <div
    class="kit-control kit-switch-wrap"
    :class="[
      `kit-switch-wrap--${sizeClass}`,
      sizeClass === 'sm' ? 'kit-control--inline' : undefined,
      attrs.class
    ]"
    :style="[rootStyle, attrs.style as StyleValue]"
  >
    <button
      type="button"
      role="switch"
      class="kit-switch"
      :class="[
        `kit-switch--${sizeClass}`,
        {
          'kit-switch--on': checked,
          'kit-switch--disabled': disabled
        }
      ]"
      :aria-checked="checked"
      :aria-label="(attrs['aria-label'] as string) ?? label ?? undefined"
      :disabled="disabled"
      v-bind="switchAttrs"
      @click="toggle"
    >
      <span class="kit-switch__thumb" />
    </button>
    <span
      v-if="label"
      class="kit-switch__label"
      :class="{ 'kit-switch__label--disabled': disabled }"
      @click="toggle"
    >
      {{ label }}
    </span>
  </div>
</template>

<style scoped>
.kit-switch-wrap {
  display: inline-flex;
  align-items: var(--kit-field-align, center);
  gap: 8px;
}

.kit-switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex: none;
  padding: 2px;
  border-radius: var(--kit-radius-pill);
  border: 1px solid var(--kit-control-border);
  background: rgba(var(--v-theme-on-surface), 0.14);
  cursor: pointer;
  box-sizing: border-box;
  transition:
    background-color var(--kit-dur) var(--kit-ease),
    border-color var(--kit-dur) var(--kit-ease),
    box-shadow var(--kit-dur-fast) var(--kit-ease);
}

.kit-switch--sm {
  width: 38px;
  height: 22px;
}

.kit-switch--md {
  width: 44px;
  height: 24px;
}

.kit-switch--lg {
  width: 50px;
  height: 28px;
}

.kit-switch:hover:not(:disabled) {
  border-color: var(--kit-control-border-hover);
  background: rgba(var(--v-theme-on-surface), 0.2);
}

.kit-switch:focus-visible {
  outline: none;
  box-shadow: var(--kit-focus-ring);
}

.kit-switch--on {
  background: rgb(var(--v-theme-primary));
  border-color: rgb(var(--v-theme-primary));
}

.kit-switch--on:hover:not(:disabled) {
  background: rgb(var(--v-theme-primary));
  border-color: rgb(var(--v-theme-primary));
  filter: brightness(1.07);
}

.kit-switch--disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.kit-switch__thumb {
  display: block;
  border-radius: 50%;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
  transition: transform var(--kit-dur) var(--kit-ease);
}

.kit-switch--sm .kit-switch__thumb {
  width: 16px;
  height: 16px;
}

.kit-switch--md .kit-switch__thumb {
  width: 18px;
  height: 18px;
}

.kit-switch--lg .kit-switch__thumb {
  width: 22px;
  height: 22px;
}

.kit-switch--on .kit-switch__thumb {
  background: rgb(var(--v-theme-on-primary));
}

.kit-switch--sm.kit-switch--on .kit-switch__thumb {
  transform: translateX(16px);
}

.kit-switch--md.kit-switch--on .kit-switch__thumb {
  transform: translateX(20px);
}

.kit-switch--lg.kit-switch--on .kit-switch__thumb {
  transform: translateX(22px);
}

.kit-switch__label {
  font-size: var(--kit-text-base);
  color: rgb(var(--v-theme-on-surface));
  cursor: pointer;
  user-select: none;
}

.kit-switch__label--disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
