<script setup lang="ts">
/**
 * KitChip —— 统一胶囊标签。
 *
 * 高度走密度阶令牌（inline 24px / input 32px），绝不随内容折行变形；
 * 支持 6 种语义色 × 3 种变体（soft / outline / solid）、前置图标、可点击选中与可关闭；
 * 文字截断与揭示交由 KitTruncated 原语统一处理。
 */
import { computed, useAttrs } from 'vue'
import KitTruncated from './KitTruncated.vue'
import { useKitSurface } from '../composables/useKitSurface'
import { resolveDensity, useKitDensity } from '../layout/density'
import { GRID } from '../layout/tokens'
import type { KitAlign } from '../layout/align'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    text?: string
    size?: 'input' | 'inline'
    align?: KitAlign
    tone?: 'neutral' | 'primary' | 'success' | 'warning' | 'error' | 'info'
    variant?: 'soft' | 'outline' | 'solid'
    icon?: string
    interactive?: boolean
    active?: boolean
    closable?: boolean
  }>(),
  {
    tone: 'neutral',
    variant: 'soft',
    interactive: false,
    active: false,
    closable: false
  }
)

const emit = defineEmits<{
  click: [MouseEvent]
  close: []
}>()

const attrs = useAttrs()
useKitSurface()

const density = computed(() => resolveDensity(props.size, useKitDensity()))
const chipHeight = computed(() => (density.value === 'inline' ? GRID.unit * 6 : GRID.unit * 8))

const rootStyle = computed(() => ({
  '--kit-chip-height': `${chipHeight.value}px`,
  '--kit-field-align': props.align ?? 'center'
}))
</script>

<template>
  <span
    class="kit-chip"
    :class="[
      `kit-chip--${tone}`,
      `kit-chip--${variant}`,
      {
        'kit-chip--interactive': interactive,
        'kit-chip--active': active
      }
    ]"
    :style="rootStyle"
    v-bind="attrs"
    @click="emit('click', $event)"
  >
    <v-icon v-if="icon" class="kit-chip__icon" :size="density === 'inline' ? 13 : 15">{{
      icon
    }}</v-icon>
    <KitTruncated class="kit-chip__text" :text="text">
      <slot>{{ text }}</slot>
    </KitTruncated>
    <button
      v-if="closable"
      type="button"
      class="kit-chip__close"
      aria-label="移除"
      @click.stop="emit('close')"
    >
      <v-icon size="12">mdi-close</v-icon>
    </button>
  </span>
</template>

<style scoped>
.kit-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  height: var(--kit-chip-height);
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid transparent;
  font-size: 0.75rem;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  max-width: 100%;
  box-sizing: border-box;
  vertical-align: middle;
  transition:
    background-color var(--kit-dur-fast) var(--kit-ease),
    border-color var(--kit-dur-fast) var(--kit-ease),
    color var(--kit-dur-fast) var(--kit-ease);
}

.kit-chip--interactive {
  cursor: pointer;
  user-select: none;
}

.kit-chip--interactive:hover {
  filter: brightness(1.08);
}

.kit-chip__icon {
  flex: 0 0 auto;
  opacity: 0.88;
}

.kit-chip__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 16px;
  height: 16px;
  margin-right: -3px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  opacity: 0.7;
  cursor: pointer;
}

.kit-chip__close:hover {
  opacity: 1;
  background: rgba(var(--v-theme-on-surface), 0.14);
}

/* ── soft 变体（默认） ── */
.kit-chip--soft.kit-chip--neutral {
  background: rgba(var(--v-theme-on-surface), 0.08);
  border-color: rgba(var(--v-theme-on-surface), 0.1);
  color: rgb(var(--v-theme-on-surface));
}

.kit-chip--soft.kit-chip--primary {
  background: rgba(var(--v-theme-primary), 0.15);
  border-color: rgba(var(--v-theme-primary), 0.24);
  color: rgb(var(--v-theme-primary));
}

.kit-chip--soft.kit-chip--success {
  background: rgba(var(--v-theme-success), 0.15);
  border-color: rgba(var(--v-theme-success), 0.24);
  color: rgb(var(--v-theme-success));
}

.kit-chip--soft.kit-chip--warning {
  background: rgba(var(--v-theme-warning), 0.16);
  border-color: rgba(var(--v-theme-warning), 0.26);
  color: rgb(var(--v-theme-warning));
}

.kit-chip--soft.kit-chip--error {
  background: rgba(var(--v-theme-error), 0.15);
  border-color: rgba(var(--v-theme-error), 0.26);
  color: rgb(var(--v-theme-error));
}

.kit-chip--soft.kit-chip--info {
  background: rgba(var(--v-theme-info), 0.15);
  border-color: rgba(var(--v-theme-info), 0.24);
  color: rgb(var(--v-theme-info));
}

/* ── outline 变体 ── */
.kit-chip--outline.kit-chip--neutral {
  background: transparent;
  border-color: var(--kit-border-strong);
  color: rgb(var(--v-theme-on-surface));
}

.kit-chip--outline.kit-chip--primary {
  background: transparent;
  border-color: rgba(var(--v-theme-primary), 0.5);
  color: rgb(var(--v-theme-primary));
}

.kit-chip--outline.kit-chip--success {
  background: transparent;
  border-color: rgba(var(--v-theme-success), 0.5);
  color: rgb(var(--v-theme-success));
}

.kit-chip--outline.kit-chip--warning {
  background: transparent;
  border-color: rgba(var(--v-theme-warning), 0.5);
  color: rgb(var(--v-theme-warning));
}

.kit-chip--outline.kit-chip--error {
  background: transparent;
  border-color: rgba(var(--v-theme-error), 0.5);
  color: rgb(var(--v-theme-error));
}

.kit-chip--outline.kit-chip--info {
  background: transparent;
  border-color: rgba(var(--v-theme-info), 0.5);
  color: rgb(var(--v-theme-info));
}

/* ── solid 变体 / active ── */
.kit-chip--solid.kit-chip--neutral {
  background: rgb(var(--v-theme-surface-bright));
  color: rgb(var(--v-theme-on-surface));
}

.kit-chip--solid.kit-chip--primary,
.kit-chip--active.kit-chip--primary {
  background: rgb(var(--v-theme-primary));
  border-color: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
}

.kit-chip--solid.kit-chip--success {
  background: rgb(var(--v-theme-success));
  color: rgb(var(--v-theme-on-success));
}

.kit-chip--solid.kit-chip--warning {
  background: rgb(var(--v-theme-warning));
  color: rgb(var(--v-theme-on-warning));
}

.kit-chip--solid.kit-chip--error {
  background: rgb(var(--v-theme-error));
  color: rgb(var(--v-theme-on-error));
}

.kit-chip--solid.kit-chip--info {
  background: rgb(var(--v-theme-info));
  color: rgb(var(--v-theme-on-info));
}
</style>
