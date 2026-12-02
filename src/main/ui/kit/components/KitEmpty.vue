<script setup lang="ts">
/**
 * KitEmpty —— 统一空状态组件。
 *
 * 居中呈现柔和主色圆形图标徽章 + 标题 + 说明文字 + 操作插槽，
 * 彻底摆脱各页手写空状态与 Vuetify v-empty-state 的间距失控问题。
 */
import { computed } from 'vue'
import { useKitSurface } from '../composables/useKitSurface'

const props = withDefaults(
  defineProps<{
    icon?: string
    kind?: 'list' | 'search' | 'error' | 'network' | 'file' | 'music' | 'chat' | 'custom'
    title?: string
    text?: string
    compact?: boolean
  }>(),
  {
    kind: 'custom',
    compact: false
  }
)

useKitSurface()

const KIND_ICONS: Record<string, string> = {
  list: 'mdi-playlist-remove',
  search: 'mdi-magnify-close',
  error: 'mdi-alert-circle-outline',
  network: 'mdi-lan-disconnect',
  file: 'mdi-file-remove-outline',
  music: 'mdi-music-note-off',
  chat: 'mdi-chat-minus-outline',
  custom: 'mdi-inbox-outline'
}

const resolvedIcon = computed(() => props.icon || KIND_ICONS[props.kind] || KIND_ICONS.custom)
</script>

<template>
  <div class="kit-empty" :class="{ 'kit-empty--compact': compact }">
    <div class="kit-empty__badge">
      <v-icon :size="compact ? 22 : 28">{{ resolvedIcon }}</v-icon>
    </div>
    <div v-if="title" class="kit-empty__title">{{ title }}</div>
    <div v-if="text" class="kit-empty__text">{{ text }}</div>
    <div v-if="$slots.actions" class="kit-empty__actions">
      <slot name="actions" />
    </div>
  </div>
</template>

<style scoped>
.kit-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 8px;
  padding: 28px 20px;
  min-width: 0;
}

.kit-empty--compact {
  padding: 16px 14px;
  gap: 6px;
}

.kit-empty__badge {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: rgba(var(--v-theme-primary), 0.12);
  border: 1px solid rgba(var(--v-theme-primary), 0.2);
  color: rgb(var(--v-theme-primary));
  margin-bottom: 4px;
}

.kit-empty--compact .kit-empty__badge {
  width: 44px;
  height: 44px;
}

.kit-empty__title {
  font-size: var(--kit-text-md);
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
  line-height: 1.4;
}

.kit-empty__text {
  font-size: var(--kit-text-sm);
  color: rgba(var(--v-theme-on-surface-variant), 0.85);
  line-height: 1.55;
  max-width: 42ch;
}

.kit-empty__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 6px;
}
</style>
