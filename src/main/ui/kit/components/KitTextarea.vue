<script setup lang="ts">
/**
 * KitTextarea —— 统一多行文本输入框。
 * 与 KitTextField 100% 共享同一凹槽表面、圆角、边框与焦点环规范。
 */
import { computed, ref, useAttrs, type StyleValue } from 'vue'
import { useKitSurface } from '../composables/useKitSurface'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    modelValue?: string | null
    label?: string
    placeholder?: string
    rows?: number
    size?: 'sm' | 'md'
    mono?: boolean
    disabled?: boolean
    readonly?: boolean
    error?: string | boolean
    resize?: 'none' | 'vertical' | 'both'
  }>(),
  {
    rows: 3,
    size: 'md',
    mono: false,
    resize: 'vertical'
  }
)

const emit = defineEmits<{ 'update:modelValue': [string] }>()
const attrs = useAttrs()
useKitSurface()

const el = ref<HTMLTextAreaElement | null>(null)
const errorText = computed(() => (typeof props.error === 'string' ? props.error : ''))
const textareaAttrs = computed(() =>
  Object.fromEntries(Object.entries(attrs).filter(([k]) => k !== 'class' && k !== 'style'))
)

function onInput(ev: Event): void {
  emit('update:modelValue', (ev.target as HTMLTextAreaElement).value)
}

defineExpose({
  focus: () => el.value?.focus(),
  blur: () => el.value?.blur()
})
</script>

<template>
  <div class="kit-ta-wrap" :class="attrs.class" :style="attrs.style as StyleValue">
    <label v-if="label" class="kit-ta__label">{{ label }}</label>
    <textarea
      ref="el"
      class="kit-ta"
      :class="{
        'kit-ta--sm': size === 'sm',
        'kit-ta--mono': mono,
        'kit-ta--error': Boolean(error),
        'kit-ta--disabled': disabled
      }"
      :style="{ resize }"
      :rows="rows"
      :value="modelValue ?? ''"
      :placeholder="placeholder"
      :disabled="disabled"
      :readonly="readonly"
      :aria-invalid="Boolean(error) || undefined"
      v-bind="textareaAttrs"
      @input="onInput"
    />
    <span v-if="errorText" class="kit-ta__error">{{ errorText }}</span>
  </div>
</template>

<style scoped>
.kit-ta-wrap {
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 100%;
  min-width: 0;
}

.kit-ta__label {
  font-size: var(--kit-text-xs);
  font-weight: 500;
  color: rgba(var(--v-theme-on-surface-variant), 0.92);
  line-height: 1.3;
}

.kit-ta {
  width: 100%;
  min-width: 0;
  padding: 9px 12px;
  border-radius: var(--kit-radius-md);
  background: var(--kit-control-bg);
  border: 1px solid var(--kit-control-border);
  color: rgb(var(--v-theme-on-surface));
  font-family: inherit;
  font-size: var(--kit-text-base);
  line-height: 1.55;
  box-sizing: border-box;
  outline: none;
  transition:
    background-color var(--kit-dur-fast) var(--kit-ease),
    border-color var(--kit-dur-fast) var(--kit-ease),
    box-shadow var(--kit-dur-fast) var(--kit-ease);
}

.kit-ta--sm {
  padding: 5px 10px;
  min-height: var(--kit-h-sm);
  font-size: var(--kit-text-sm);
  line-height: 1.4;
}

.kit-ta--mono {
  font-family: 'Noto Sans Mono CJK SC', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--kit-text-sm);
}

.kit-ta::placeholder {
  color: rgba(var(--v-theme-on-surface-variant), 0.58);
}

.kit-ta:hover:not(:disabled) {
  background: var(--kit-control-bg-hover);
  border-color: var(--kit-control-border-hover);
}

.kit-ta:focus:not(:disabled) {
  background: rgba(var(--kit-surface), 0.72);
  border-color: rgb(var(--v-theme-primary));
  box-shadow: var(--kit-focus-ring);
}

.kit-ta--error {
  border-color: rgb(var(--v-theme-error)) !important;
}

.kit-ta--error:focus {
  box-shadow: 0 0 0 3px rgba(var(--v-theme-error), 0.2) !important;
}

.kit-ta--disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.kit-ta__error {
  font-size: var(--kit-text-xs);
  color: rgb(var(--v-theme-error));
}
</style>
