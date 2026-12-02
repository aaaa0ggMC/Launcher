<script setup lang="ts">
/**
 * KitNumberStepper —— 一体化圆角数字步进器（[ − | 42 % | + ]）。
 *
 * 文本框只当草稿：打字中途不夹取，失焦 / 回车 / ± 才夹取落值，保证下发值永远合法。
 * 视觉上与 KitTextField / KitSelect / KitButton 100% 统一：同一圆角凹槽表面、边框与聚焦环。
 */
import { computed, inject, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { translateTemplate } from '../../i18n'
import { useKitSurface } from '../composables/useKitSurface'
import { resolveDensity, useKitDensity } from '../layout/density'

const props = defineProps<{
  size?: 'sm' | 'md' | 'lg' | 'inline' | 'input'
  modelValue: number
  min: number
  max: number
  step?: number
  label: string
  unit?: string
  width?: number
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [number]
}>()

useKitSurface()
const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>

const sizeClass = computed(() => {
  if (props.size === 'sm' || props.size === 'md' || props.size === 'lg') return props.size
  const d = resolveDensity(props.size, useKitDensity())
  return d === 'inline' ? 'sm' : 'md'
})

const draft = ref(String(props.modelValue))

watch(
  () => props.modelValue,
  (v) => {
    draft.value = String(v)
  }
)

function clampVal(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n)) return props.modelValue
  const step = props.step ?? 1
  const decimals = (String(step).split('.')[1] ?? '').length
  const clamped = Math.min(props.max, Math.max(props.min, n))
  return decimals > 0 ? Number(clamped.toFixed(decimals)) : Math.round(clamped)
}

function current(): number {
  const raw = draft.value.trim()
  if (raw === '') return props.modelValue
  const n = Number(raw)
  return Number.isFinite(n) ? n : props.modelValue
}

function commit(): void {
  const next = clampVal(current())
  draft.value = String(next)
  if (next !== props.modelValue) emit('update:modelValue', next)
}

function stepBy(dir: 1 | -1): void {
  if (props.disabled) return
  const next = clampVal(current() + dir * (props.step ?? 1))
  draft.value = String(next)
  if (next !== props.modelValue) emit('update:modelValue', next)
}

const decLabel = (): string =>
  translateTemplate(uiLang.value, 'kit.stepper.decrease', { label: props.label }, '减少 {label}')
const incLabel = (): string =>
  translateTemplate(uiLang.value, 'kit.stepper.increase', { label: props.label }, '增加 {label}')
</script>

<template>
  <div
    class="kit-control kit-stepper"
    :class="[
      `kit-stepper--${sizeClass}`,
      sizeClass === 'sm' ? 'kit-control--inline' : undefined,
      { 'kit-stepper--disabled': disabled }
    ]"
    :style="width ? { width: `${width}px` } : undefined"
  >
    <button
      type="button"
      class="kit-stepper__btn kit-stepper__btn--dec"
      :disabled="disabled || modelValue <= min"
      :aria-label="decLabel()"
      :title="decLabel()"
      @click="stepBy(-1)"
    >
      <v-icon :size="sizeClass === 'sm' ? 15 : 17">mdi-minus</v-icon>
    </button>

    <div class="kit-stepper__center">
      <input
        class="kit-stepper__input kit-num"
        :value="draft"
        :disabled="disabled"
        inputmode="decimal"
        :aria-label="label"
        @input="draft = ($event.target as HTMLInputElement).value"
        @blur="commit"
        @keydown.enter="commit"
        @keydown.up.prevent="stepBy(1)"
        @keydown.down.prevent="stepBy(-1)"
      />
      <span v-if="unit" class="kit-stepper__unit">{{ unit }}</span>
    </div>

    <button
      type="button"
      class="kit-stepper__btn kit-stepper__btn--inc"
      :disabled="disabled || modelValue >= max"
      :aria-label="incLabel()"
      :title="incLabel()"
      @click="stepBy(1)"
    >
      <v-icon :size="sizeClass === 'sm' ? 15 : 17">mdi-plus</v-icon>
    </button>
  </div>
</template>

<style scoped>
.kit-stepper {
  display: inline-flex;
  align-items: stretch;
  flex: none;
  border-radius: var(--kit-radius-md);
  background: var(--kit-control-bg);
  border: 1px solid var(--kit-control-border);
  overflow: hidden;
  transition:
    background-color var(--kit-dur-fast) var(--kit-ease),
    border-color var(--kit-dur-fast) var(--kit-ease),
    box-shadow var(--kit-dur-fast) var(--kit-ease);
}

.kit-stepper--sm {
  height: var(--kit-h-sm);
  min-height: var(--kit-h-sm);
  font-size: var(--kit-text-sm);
}

.kit-stepper--md {
  height: var(--kit-h-md);
  min-height: var(--kit-h-md);
  font-size: var(--kit-text-base);
}

.kit-stepper--lg {
  height: var(--kit-h-lg);
  min-height: var(--kit-h-lg);
  font-size: var(--kit-text-md);
}

.kit-stepper:hover:not(.kit-stepper--disabled) {
  border-color: var(--kit-control-border-hover);
}

.kit-stepper:focus-within:not(.kit-stepper--disabled) {
  border-color: rgb(var(--v-theme-primary));
  box-shadow: var(--kit-focus-ring);
}

.kit-stepper--disabled {
  opacity: 0.45;
  pointer-events: none;
}

.kit-stepper__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 32px;
  padding: 0;
  border: 0;
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  cursor: pointer;
  transition: background-color var(--kit-dur-fast) var(--kit-ease);
}

.kit-stepper--md .kit-stepper__btn {
  width: 36px;
}

.kit-stepper--lg .kit-stepper__btn {
  width: 40px;
}

.kit-stepper__btn--dec {
  border-right: 1px solid var(--kit-divider);
}

.kit-stepper__btn--inc {
  border-left: 1px solid var(--kit-divider);
}

.kit-stepper__btn:hover:not(:disabled) {
  background: var(--kit-control-bg-hover);
}

.kit-stepper__btn:active:not(:disabled) {
  background: var(--kit-control-bg-active);
}

.kit-stepper__btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.kit-stepper__center {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  flex: 1 1 auto;
  min-width: 54px;
  padding: 0 8px;
}

.kit-stepper__input {
  width: 3.6em;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  font: inherit;
  font-weight: 500;
  text-align: center;
  outline: none;
}

.kit-stepper__unit {
  flex: none;
  font-size: 0.85em;
  color: rgba(var(--v-theme-on-surface-variant), 0.85);
  user-select: none;
}
</style>
