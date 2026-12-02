<script setup lang="ts">
/**
 * KitListItem —— 统一列表行卡片（服务、自启动项、开机服务、能力开关、设备条目通用）。
 *
 * 左侧：可选图标 + 标题（带 KitTruncated 截断揭示）+ 副标题/说明 + 元数据插槽；
 * 右侧：状态标签 / 开关 / 操作按钮组，窄屏自然折行不挤压。
 */
import KitTruncated from './KitTruncated.vue'

withDefaults(
  defineProps<{
    title: string
    subtitle?: string
    icon?: string
    iconTone?: 'neutral' | 'primary' | 'success' | 'warning' | 'error'
    muted?: boolean
    interactive?: boolean
    active?: boolean
  }>(),
  {
    iconTone: 'neutral',
    muted: false,
    interactive: false,
    active: false
  }
)

const emit = defineEmits<{ click: [MouseEvent] }>()
</script>

<template>
  <div
    role="listitem"
    class="kit-list-item"
    :class="{
      'kit-list-item--muted': muted,
      'kit-list-item--interactive': interactive,
      'kit-list-item--active': active
    }"
    @click="interactive ? emit('click', $event) : undefined"
  >
    <div
      v-if="icon || $slots.prepend"
      class="kit-list-item__lead"
      :class="`kit-list-item__lead--${iconTone}`"
    >
      <slot name="prepend">
        <v-icon size="18">{{ icon }}</v-icon>
      </slot>
    </div>

    <div class="kit-list-item__main">
      <div class="kit-list-item__title-row">
        <KitTruncated class="kit-list-item__title" :text="title">{{ title }}</KitTruncated>
        <slot name="badges" />
      </div>
      <KitTruncated v-if="subtitle" class="kit-list-item__sub" :text="subtitle">
        {{ subtitle }}
      </KitTruncated>
      <slot name="meta" />
    </div>

    <div v-if="$slots.actions || $slots.default" class="kit-list-item__actions">
      <slot name="actions" />
      <slot />
    </div>
  </div>
</template>

<style scoped>
.kit-list-item {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 14px;
  padding: 11px 14px;
  border-radius: var(--kit-radius-md);
  background: var(--kit-control-bg);
  border: 1px solid var(--kit-divider);
  min-width: 0;
  transition:
    background-color var(--kit-dur-fast) var(--kit-ease),
    border-color var(--kit-dur-fast) var(--kit-ease);
}

.kit-list-item--interactive {
  cursor: pointer;
}

.kit-list-item--interactive:hover {
  background: var(--kit-control-bg-hover);
  border-color: var(--kit-control-border-hover);
}

.kit-list-item--active {
  background: rgba(var(--v-theme-primary), 0.1);
  border-color: rgba(var(--v-theme-primary), 0.34);
}

.kit-list-item--muted {
  opacity: 0.68;
}

.kit-list-item__lead {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: var(--kit-radius-md);
  background: rgba(var(--v-theme-on-surface), 0.06);
  color: rgba(var(--v-theme-on-surface-variant), 0.9);
}

.kit-list-item__lead--primary {
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
}

.kit-list-item__lead--success {
  background: rgba(var(--v-theme-success), 0.14);
  color: rgb(var(--v-theme-success));
}

.kit-list-item__lead--warning {
  background: rgba(var(--v-theme-warning), 0.15);
  color: rgb(var(--v-theme-warning));
}

.kit-list-item__lead--error {
  background: rgba(var(--v-theme-error), 0.14);
  color: rgb(var(--v-theme-error));
}

.kit-list-item__main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1 1 200px;
  min-width: 0;
}

.kit-list-item__title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}

.kit-list-item__title {
  font-size: var(--kit-text-body);
  font-weight: 500;
  color: rgb(var(--v-theme-on-surface));
  line-height: 1.4;
}

.kit-list-item__sub {
  font-size: var(--kit-text-caption);
  color: rgba(var(--v-theme-on-surface-variant), 0.85);
  line-height: 1.45;
}

.kit-list-item__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-left: auto;
  flex: none;
}
</style>
