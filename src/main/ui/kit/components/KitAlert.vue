<script setup lang="ts">
/**
 * KitAlert —— 统一语义提示横幅。
 *
 * 4 种语义态（info / success / warning / error），克制的柔色底 + 左侧语义色条 + 图标 + 可选操作与关闭。
 */
import { computed } from 'vue'

export type KitAlertTone = 'info' | 'success' | 'warning' | 'error'

const props = withDefaults(
  defineProps<{
    tone?: KitAlertTone
    title?: string
    icon?: string
    closable?: boolean
  }>(),
  {
    tone: 'info',
    closable: false
  }
)

const emit = defineEmits<{ close: [] }>()

const defaultIcons: Record<KitAlertTone, string> = {
  info: 'mdi-information-outline',
  success: 'mdi-check-circle-outline',
  warning: 'mdi-alert-outline',
  error: 'mdi-alert-circle-outline'
}

const resolvedIcon = computed(() => props.icon ?? defaultIcons[props.tone])
</script>

<template>
  <div role="status" class="kit-alert" :class="`kit-alert--${tone}`">
    <v-icon class="kit-alert__icon" size="18">{{ resolvedIcon }}</v-icon>
    <div class="kit-alert__content">
      <div v-if="title" class="kit-alert__title">{{ title }}</div>
      <div v-if="$slots.default" class="kit-alert__body">
        <slot />
      </div>
    </div>
    <div v-if="$slots.actions" class="kit-alert__actions">
      <slot name="actions" />
    </div>
    <button
      v-if="closable"
      type="button"
      class="kit-alert__close"
      aria-label="关闭"
      @click="emit('close')"
    >
      <v-icon size="16">mdi-close</v-icon>
    </button>
  </div>
</template>

<style scoped>
.kit-alert {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 14px;
  border-radius: var(--kit-radius-md);
  border: 1px solid transparent;
  font-size: var(--kit-text-sm);
  line-height: 1.5;
  min-width: 0;
}

.kit-alert--info {
  background: rgba(var(--v-theme-info), 0.1);
  border-color: rgba(var(--v-theme-info), 0.24);
  color: rgb(var(--v-theme-on-surface));
}

.kit-alert--info .kit-alert__icon {
  color: rgb(var(--v-theme-info));
}

.kit-alert--success {
  background: rgba(var(--v-theme-success), 0.1);
  border-color: rgba(var(--v-theme-success), 0.24);
  color: rgb(var(--v-theme-on-surface));
}

.kit-alert--success .kit-alert__icon {
  color: rgb(var(--v-theme-success));
}

.kit-alert--warning {
  background: rgba(var(--v-theme-warning), 0.11);
  border-color: rgba(var(--v-theme-warning), 0.28);
  color: rgb(var(--v-theme-on-surface));
}

.kit-alert--warning .kit-alert__icon {
  color: rgb(var(--v-theme-warning));
}

.kit-alert--error {
  background: rgba(var(--v-theme-error), 0.11);
  border-color: rgba(var(--v-theme-error), 0.28);
  color: rgb(var(--v-theme-on-surface));
}

.kit-alert--error .kit-alert__icon {
  color: rgb(var(--v-theme-error));
}

.kit-alert__icon {
  flex: none;
  margin-top: 1px;
}

.kit-alert__content {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1 1 auto;
  min-width: 0;
}

.kit-alert__title {
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}

.kit-alert__body {
  color: rgba(var(--v-theme-on-surface-variant), 0.95);
  overflow-wrap: anywhere;
}

.kit-alert__actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
  margin-left: auto;
}

.kit-alert__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--kit-radius-sm);
  background: transparent;
  color: rgba(var(--v-theme-on-surface-variant), 0.8);
  cursor: pointer;
}

.kit-alert__close:hover {
  background: rgba(var(--v-theme-on-surface), 0.1);
  color: rgb(var(--v-theme-on-surface));
}
</style>
