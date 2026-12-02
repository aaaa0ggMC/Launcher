<script setup lang="ts">
/**
 * KitToolbar —— 统一页面/分区顶栏工具条。
 *
 * 左侧：标题 + 副标题 / 统计芯片；右侧：操作按钮组；
 * 支持底部分隔线与窄屏自然换行，避免按钮挤压或裁切。
 */
defineProps<{
  title?: string
  subtitle?: string
  icon?: string
  divider?: boolean
}>()
</script>

<template>
  <header class="kit-toolbar" :class="{ 'kit-toolbar--divider': divider }">
    <div class="kit-toolbar__left">
      <div v-if="title || icon || $slots.title" class="kit-toolbar__heading">
        <v-icon v-if="icon" class="kit-toolbar__icon" size="20">{{ icon }}</v-icon>
        <slot name="title">
          <h1 v-if="title" class="kit-toolbar__title">{{ title }}</h1>
        </slot>
        <slot name="meta" />
      </div>
      <p v-if="subtitle" class="kit-toolbar__sub">{{ subtitle }}</p>
      <slot name="left" />
    </div>
    <div v-if="$slots.actions || $slots.default" class="kit-toolbar__right">
      <slot name="actions" />
      <slot />
    </div>
  </header>
</template>

<style scoped>
.kit-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 16px;
  min-width: 0;
  width: 100%;
}

.kit-toolbar--divider {
  padding-bottom: 12px;
  border-bottom: 1px solid var(--kit-divider);
}

.kit-toolbar__left {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1 1 200px;
}

.kit-toolbar__heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

.kit-toolbar__icon {
  color: rgb(var(--v-theme-primary));
  flex: none;
}

.kit-toolbar__title {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 600;
  line-height: 1.3;
  color: rgb(var(--v-theme-on-surface));
}

.kit-toolbar__sub {
  margin: 0;
  font-size: var(--kit-text-caption);
  line-height: 1.45;
  color: rgba(var(--v-theme-on-surface-variant), 0.85);
}

.kit-toolbar__right {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  flex: none;
}
</style>
