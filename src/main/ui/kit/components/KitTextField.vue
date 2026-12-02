<script setup lang="ts">
/**
 * KitTextField —— 统一文本 / 数值输入框。
 *
 * 彻底统一视觉：sm / inline (32px)、md / input (38px)、lg (44px) 共用同一套圆角凹槽表面、
 * 边框、聚焦环与字体，不再出现 inline 裸下划线与 input Vuetify 大框的割裂。
 */
import { computed, ref, useAttrs, type StyleValue } from 'vue'
import { useKitSurface } from '../composables/useKitSurface'
import { resolveDensity, useKitDensity } from '../layout/density'
import type { KitAlign } from '../layout/align'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  /** 尺寸档：sm / inline = 32px，md / input = 38px，lg = 44px */
  size?: 'sm' | 'md' | 'lg' | 'inline' | 'input'
  modelValue?: string | number | null
  label?: string
  placeholder?: string
  prefixIcon?: string
  /** 单位或后缀文本（紧贴输入内容，不漂移） */
  suffix?: string
  clearable?: boolean
  numeric?: boolean
  disabled?: boolean
  readonly?: boolean
  error?: string | boolean
  align?: KitAlign
}>()

const emit = defineEmits<{
  'update:modelValue': [string]
  clear: []
}>()

const attrs = useAttrs()
useKitSurface()

const inputEl = ref<HTMLInputElement | null>(null)

const sizeClass = computed(() => {
  if (props.size === 'sm' || props.size === 'md' || props.size === 'lg') return props.size
  const d = resolveDensity(props.size, useKitDensity())
  return d === 'inline' ? 'sm' : 'md'
})

const hasValue = computed(() => {
  const v = props.modelValue
  return v !== null && v !== undefined && String(v).length > 0
})

const rootStyle = computed(() => ({
  '--kit-field-align': props.align ?? 'center'
}))

const inputAttrs = computed(() =>
  Object.fromEntries(Object.entries(attrs).filter(([k]) => k !== 'class' && k !== 'style'))
)

const errorText = computed(() => (typeof props.error === 'string' ? props.error : ''))

function onInput(ev: Event): void {
  emit('update:modelValue', (ev.target as HTMLInputElement).value)
}

function clear(): void {
  emit('update:modelValue', '')
  emit('clear')
  inputEl.value?.focus()
}

defineExpose({
  focus: () => inputEl.value?.focus(),
  blur: () => inputEl.value?.blur(),
  select: () => inputEl.value?.select()
})
</script>

<template>
  <div class="kit-field-wrap" :class="attrs.class" :style="[rootStyle, attrs.style as StyleValue]">
    <label v-if="label" class="kit-field__label">{{ label }}</label>
    <div
      class="kit-control kit-field"
      :class="[
        `kit-field--${sizeClass}`,
        sizeClass === 'sm' ? 'kit-control--inline' : undefined,
        {
          'kit-field--disabled': disabled,
          'kit-field--error': Boolean(error),
          'kit-field--numeric': numeric
        }
      ]"
      @click="inputEl?.focus()"
    >
      <v-icon v-if="prefixIcon" class="kit-field__prefix" :size="sizeClass === 'sm' ? 16 : 18">
        {{ prefixIcon }}
      </v-icon>
      <slot name="prepend" />
      <input
        ref="inputEl"
        class="kit-field__input"
        :class="{ 'kit-field__input--num': numeric }"
        :value="modelValue ?? ''"
        :placeholder="placeholder"
        :disabled="disabled"
        :readonly="readonly"
        :aria-invalid="Boolean(error) || undefined"
        v-bind="inputAttrs"
        @input="onInput"
      />
      <span v-if="suffix" class="kit-field__suffix">{{ suffix }}</span>
      <button
        v-if="clearable && hasValue && !disabled && !readonly"
        type="button"
        class="kit-field__clear"
        aria-label="清空"
        tabindex="-1"
        @click.stop="clear"
      >
        <v-icon size="14">mdi-close</v-icon>
      </button>
      <slot name="append" />
    </div>
    <span v-if="errorText" class="kit-field__error">{{ errorText }}</span>
  </div>
</template>

<style scoped>
.kit-field-wrap {
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 100%;
  min-width: 0;
}

.kit-field__label {
  font-size: var(--kit-text-xs);
  font-weight: 500;
  color: rgba(var(--v-theme-on-surface-variant), 0.92);
  line-height: 1.3;
}

.kit-field {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-width: 0;
  padding: 0 10px;
  border-radius: var(--kit-radius-md);
  background: var(--kit-control-bg);
  border: 1px solid var(--kit-control-border);
  color: rgb(var(--v-theme-on-surface));
  cursor: text;
  transition:
    background-color var(--kit-dur-fast) var(--kit-ease),
    border-color var(--kit-dur-fast) var(--kit-ease),
    box-shadow var(--kit-dur-fast) var(--kit-ease);
}

.kit-field--sm {
  height: var(--kit-h-sm);
  min-height: var(--kit-h-sm);
  padding: 0 9px;
  font-size: var(--kit-text-sm);
}

.kit-field--md {
  height: var(--kit-h-md);
  min-height: var(--kit-h-md);
  padding: 0 12px;
  font-size: var(--kit-text-base);
}

.kit-field--lg {
  height: var(--kit-h-lg);
  min-height: var(--kit-h-lg);
  padding: 0 14px;
  font-size: var(--kit-text-md);
}

.kit-field:hover:not(.kit-field--disabled) {
  background: var(--kit-control-bg-hover);
  border-color: var(--kit-control-border-hover);
}

.kit-field:focus-within:not(.kit-field--disabled) {
  background: rgba(var(--kit-surface), 0.72);
  border-color: rgb(var(--v-theme-primary));
  box-shadow: var(--kit-focus-ring);
}

.kit-field--error {
  border-color: rgb(var(--v-theme-error)) !important;
}

.kit-field--error:focus-within {
  box-shadow: 0 0 0 3px rgba(var(--v-theme-error), 0.2) !important;
}

.kit-field--disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.kit-field__prefix {
  flex: none;
  color: rgba(var(--v-theme-on-surface-variant), 0.8);
}

.kit-field__input {
  flex: 1 1 auto;
  width: 100%;
  min-width: 0;
  height: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  line-height: 1.4;
  outline: none;
}

.kit-field__input::placeholder {
  color: rgba(var(--v-theme-on-surface-variant), 0.58);
}

.kit-field__input:disabled {
  cursor: not-allowed;
}

.kit-field__input--num {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.kit-field__suffix {
  flex: none;
  font-size: 0.85em;
  color: rgba(var(--v-theme-on-surface-variant), 0.82);
  white-space: nowrap;
  user-select: none;
}

.kit-field__clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: rgba(var(--v-theme-on-surface), 0.1);
  color: rgba(var(--v-theme-on-surface-variant), 0.9);
  cursor: pointer;
  transition: background-color var(--kit-dur-fast) var(--kit-ease);
}

.kit-field__clear:hover {
  background: rgba(var(--v-theme-on-surface), 0.2);
}

.kit-field__error {
  font-size: var(--kit-text-xs);
  color: rgb(var(--v-theme-error));
  line-height: 1.35;
}
</style>
