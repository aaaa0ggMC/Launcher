<script setup lang="ts">
/**
 * KitButton —— 统一按钮原语。
 *
 * 5 种语义变体（primary / secondary / tonal / ghost / danger）× 3 档尺寸（sm / md / lg），
 * 100% 驱动自主题变量，统一圆角、焦点环、按压反馈与加载态。
 */
import { computed } from 'vue'

export type KitButtonVariant = 'primary' | 'secondary' | 'tonal' | 'ghost' | 'danger'
export type KitButtonSize = 'sm' | 'md' | 'lg'

const props = withDefaults(
  defineProps<{
    variant?: KitButtonVariant
    size?: KitButtonSize
    icon?: string
    appendIcon?: string
    iconOnly?: boolean
    loading?: boolean
    disabled?: boolean
    block?: boolean
    active?: boolean
    type?: 'button' | 'submit' | 'reset'
  }>(),
  {
    variant: 'secondary',
    size: 'md',
    type: 'button'
  }
)

const emit = defineEmits<{ click: [MouseEvent] }>()

const isDisabled = computed(() => props.disabled || props.loading)
const iconSize = computed(() => (props.size === 'sm' ? 16 : props.size === 'lg' ? 20 : 18))

function onClick(ev: MouseEvent): void {
  if (isDisabled.value) return
  emit('click', ev)
}
</script>

<template>
  <button
    :type="type"
    class="kit-btn"
    :class="[
      `kit-btn--${variant}`,
      `kit-btn--${size}`,
      {
        'kit-btn--icon-only': iconOnly,
        'kit-btn--block': block,
        'kit-btn--loading': loading,
        'kit-btn--active': active
      }
    ]"
    :disabled="isDisabled"
    :aria-busy="loading || undefined"
    @click="onClick"
  >
    <span v-if="loading" class="kit-btn__spinner" aria-hidden="true" />
    <v-icon v-else-if="icon" class="kit-btn__icon" :size="iconSize">{{ icon }}</v-icon>
    <span v-if="!iconOnly && $slots.default" class="kit-btn__label">
      <slot />
    </span>
    <v-icon v-if="!iconOnly && appendIcon && !loading" class="kit-btn__icon" :size="iconSize">{{
      appendIcon
    }}</v-icon>
  </button>
</template>

<style scoped>
.kit-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: none;
  margin: 0;
  border: 1px solid transparent;
  border-radius: var(--kit-radius-md);
  font-family: inherit;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  box-sizing: border-box;
  transition:
    background-color var(--kit-dur-fast) var(--kit-ease),
    border-color var(--kit-dur-fast) var(--kit-ease),
    color var(--kit-dur-fast) var(--kit-ease),
    box-shadow var(--kit-dur-fast) var(--kit-ease),
    transform var(--kit-dur-fast) var(--kit-ease);
}

.kit-btn:focus-visible {
  outline: none;
  box-shadow: var(--kit-focus-ring);
}

.kit-btn:active:not(:disabled) {
  transform: scale(0.98);
}

.kit-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* ── 尺寸档 ── */
.kit-btn--sm {
  height: var(--kit-h-sm);
  padding: 0 10px;
  font-size: var(--kit-text-sm);
}

.kit-btn--md {
  height: var(--kit-h-md);
  padding: 0 14px;
  font-size: var(--kit-text-base);
}

.kit-btn--lg {
  height: var(--kit-h-lg);
  padding: 0 18px;
  font-size: var(--kit-text-md);
}

.kit-btn--icon-only.kit-btn--sm {
  width: var(--kit-h-sm);
  padding: 0;
}

.kit-btn--icon-only.kit-btn--md {
  width: var(--kit-h-md);
  padding: 0;
}

.kit-btn--icon-only.kit-btn--lg {
  width: var(--kit-h-lg);
  padding: 0;
}

.kit-btn--block {
  width: 100%;
}

/* ── 变体 ── */
.kit-btn--primary {
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
  border-color: rgba(var(--v-theme-primary), 0.9);
  box-shadow: var(--kit-shadow-sm);
}

.kit-btn--primary:hover:not(:disabled) {
  filter: brightness(1.08);
}

.kit-btn--secondary {
  background: var(--kit-control-bg);
  color: rgb(var(--v-theme-on-surface));
  border-color: var(--kit-control-border);
}

.kit-btn--secondary:hover:not(:disabled),
.kit-btn--secondary.kit-btn--active {
  background: var(--kit-control-bg-hover);
  border-color: var(--kit-control-border-hover);
}

.kit-btn--tonal {
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
  border-color: rgba(var(--v-theme-primary), 0.24);
}

.kit-btn--tonal:hover:not(:disabled),
.kit-btn--tonal.kit-btn--active {
  background: rgba(var(--v-theme-primary), 0.22);
  border-color: rgba(var(--v-theme-primary), 0.4);
}

.kit-btn--ghost {
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  border-color: transparent;
}

.kit-btn--ghost:hover:not(:disabled),
.kit-btn--ghost.kit-btn--active {
  background: var(--kit-control-bg-hover);
}

.kit-btn--danger {
  background: rgba(var(--v-theme-error), 0.14);
  color: rgb(var(--v-theme-error));
  border-color: rgba(var(--v-theme-error), 0.3);
}

.kit-btn--danger:hover:not(:disabled) {
  background: rgb(var(--v-theme-error));
  color: rgb(var(--v-theme-on-error));
  border-color: rgb(var(--v-theme-error));
}

.kit-btn__label {
  min-width: 0;
  overflow: hidden;
}

.kit-btn__icon {
  flex: none;
}

.kit-btn__spinner {
  width: 14px;
  height: 14px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: kit-spin 0.65s linear infinite;
}

@keyframes kit-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
