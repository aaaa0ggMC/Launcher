<script setup lang="ts">
/**
 * KitSection —— 统一功能分区容器：标题 + 说明 + 操作插槽 + 内容区。
 *
 * variant="plain"（默认）：直接嵌入设置页等已有卡片外壳时避免双层套卡；
 * variant="card"：独立页面 / 能力页使用，自带统一表面卡片边框、圆角与阴影。
 */
import { useKitSurface } from '../composables/useKitSurface'

withDefaults(
  defineProps<{
    title?: string
    icon?: string
    hint?: string
    scroll?: boolean
    flush?: boolean
    bare?: boolean
    variant?: 'plain' | 'card'
  }>(),
  {
    variant: 'plain'
  }
)

useKitSurface()
</script>

<template>
  <section
    class="kit-section"
    :class="{
      'kit-section--card': variant === 'card',
      'kit-section--scroll': scroll,
      'kit-section--flush': flush,
      'kit-section--bare': bare
    }"
  >
    <header v-if="!bare && (title || icon || $slots.actions)" class="kit-section__head">
      <div class="kit-section__title-group">
        <div class="kit-section__title">
          <v-icon v-if="icon" class="kit-section__icon" :size="18">{{ icon }}</v-icon>
          <span v-if="title" class="kit-section__heading">{{ title }}</span>
        </div>
        <span v-if="hint" class="kit-section__hint">{{ hint }}</span>
      </div>
      <div v-if="$slots.actions" class="kit-section__actions">
        <slot name="actions" />
      </div>
    </header>
    <div class="kit-section__body">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.kit-section {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding-block: 12px;
  padding-inline: 16px;
}

.kit-section--card {
  padding: 16px;
  border-radius: var(--kit-radius-lg);
  background: rgba(var(--kit-surface), var(--kit-glass-alpha));
  backdrop-filter: blur(var(--kit-glass-blur)) saturate(var(--kit-glass-saturate, 1));
  -webkit-backdrop-filter: blur(var(--kit-glass-blur)) saturate(var(--kit-glass-saturate, 1));
  border: 1px solid var(--kit-border);
  box-shadow: var(--kit-shadow-sm);
}

.kit-section--flush {
  padding: 0;
}

.kit-section--bare .kit-section__head {
  display: none;
}

.kit-section__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding-bottom: 10px;
}

.kit-section__title-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.kit-section__title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.kit-section__heading {
  font-size: var(--kit-text-md);
  font-weight: 600;
  line-height: 1.35;
  color: rgb(var(--v-theme-on-surface));
}

.kit-section__icon {
  color: rgb(var(--v-theme-primary));
  opacity: 0.92;
  flex: none;
}

.kit-section__hint {
  font-size: var(--kit-text-xs);
  line-height: 1.45;
  color: rgba(var(--v-theme-on-surface-variant), 0.82);
  min-width: 0;
}

.kit-section__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.kit-section__body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

/* ── 内部滚动区：随 KitPage 的模式切换 ── */
.kit-section--scroll {
  overflow: visible;
}

.kit-page--app .kit-section--scroll {
  flex: 1 1 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.kit-page--canvas .kit-section,
.kit-page--canvas .kit-section--scroll {
  flex: 0 0 auto;
  max-height: 50%;
  overflow-y: auto;
  overscroll-behavior: contain;
}
</style>
