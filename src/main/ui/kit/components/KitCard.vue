<script setup lang="ts">
/**
 * KitCard —— 统一表面卡片容器。
 *
 * 4 种清晰层级变体：
 *   surface     — 标准内容卡片（跟随全局玻璃透明/模糊 + 精细边框）
 *   subtle      — 柔和内嵌卡片（用于卡片内的分组块）
 *   outlined    — 透明描边卡片
 *   interactive — 可点击卡片（悬停高亮边框 + 微浮起）
 */
import { useKitSurface } from '../composables/useKitSurface'

withDefaults(
  defineProps<{
    variant?: 'surface' | 'subtle' | 'outlined' | 'interactive'
    padding?: 'none' | 'sm' | 'md' | 'lg'
  }>(),
  {
    variant: 'surface',
    padding: 'md'
  }
)

useKitSurface()
</script>

<template>
  <div class="kit-card" :class="[`kit-card--${variant}`, `kit-card--pad-${padding}`]">
    <header v-if="$slots.header" class="kit-card__header">
      <slot name="header" />
    </header>
    <div class="kit-card__body">
      <slot />
    </div>
    <footer v-if="$slots.footer" class="kit-card__footer">
      <slot name="footer" />
    </footer>
  </div>
</template>

<style scoped>
.kit-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border-radius: var(--kit-radius-lg);
  color: rgb(var(--v-theme-on-surface));
  overflow: hidden;
  box-sizing: border-box;
  transition:
    border-color var(--kit-dur-fast) var(--kit-ease),
    background-color var(--kit-dur-fast) var(--kit-ease),
    transform var(--kit-dur-fast) var(--kit-ease),
    box-shadow var(--kit-dur-fast) var(--kit-ease);
}

.kit-card--surface {
  background: rgba(var(--kit-surface), var(--kit-glass-alpha));
  backdrop-filter: blur(var(--kit-glass-blur)) saturate(var(--kit-glass-saturate, 1));
  -webkit-backdrop-filter: blur(var(--kit-glass-blur)) saturate(var(--kit-glass-saturate, 1));
  border: 1px solid var(--kit-border);
  box-shadow: var(--kit-shadow-sm);
}

.kit-card--subtle {
  background: rgba(var(--v-theme-on-surface), 0.036);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.kit-card--outlined {
  background: transparent;
  border: 1px solid var(--kit-border-strong);
}

.kit-card--interactive {
  background: rgba(var(--kit-surface), var(--kit-glass-alpha));
  backdrop-filter: blur(var(--kit-glass-blur)) saturate(var(--kit-glass-saturate, 1));
  -webkit-backdrop-filter: blur(var(--kit-glass-blur)) saturate(var(--kit-glass-saturate, 1));
  border: 1px solid var(--kit-border);
  cursor: pointer;
}

.kit-card--interactive:hover {
  border-color: rgba(var(--v-theme-primary), 0.48);
  box-shadow: var(--kit-shadow-md);
  transform: translateY(-1px);
}

.kit-card--pad-none {
  padding: 0;
}

.kit-card--pad-sm {
  padding: var(--kit-space-3);
}

.kit-card--pad-md {
  padding: var(--kit-space-4);
}

.kit-card--pad-lg {
  padding: var(--kit-space-5);
}

.kit-card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 8px;
  margin-bottom: 8px;
  border-bottom: 1px solid var(--kit-divider);
}

.kit-card__body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1 1 auto;
  min-width: 0;
}

.kit-card__footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 10px;
  margin-top: 10px;
  border-top: 1px solid var(--kit-divider);
}
</style>
