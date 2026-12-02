<script setup lang="ts">
defineOptions({ name: 'cockpit-yarj-controls' })

import { inject, ref } from 'vue'
import type { Ref } from 'vue'
import { translate } from '@ui/i18n'
import { KitButton, useKitSurface } from '@ui/kit'
import { useYarjCompact } from '../composables/useYarjCompact'

defineProps<{
  explorationActive: boolean
  routePlaybackActive: boolean
  isGlobe: boolean
}>()

const emit = defineEmits<{
  (e: 'toggle-exploration'): void
  (e: 'zoom-in'): void
  (e: 'zoom-out'): void
  (e: 'toggle-projection'): void
  (e: 'reset-view'): void
}>()

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)
const compact = useYarjCompact()
useKitSurface()
</script>

<template>
  <!-- 窄屏下探索 / 回放面板铺满底部，按钮列会压在面板上；此时靠双指缩放，面板里有退出按钮 -->
  <div
    v-show="!(compact && (explorationActive || routePlaybackActive))"
    class="yarj-controls"
    :class="{ 'is-compact': compact }"
  >
    <KitButton
      icon-only
      size="sm"
      :variant="explorationActive ? 'tonal' : 'ghost'"
      icon="mdi-compass"
      class="yarj-ctrl-btn kit-popover"
      :class="{ active: explorationActive }"
      :disabled="routePlaybackActive"
      :title="
        routePlaybackActive
          ? '行程播放中，无法开启探索'
          : explorationActive
            ? '退出探索'
            : t('yarj.exploration.title', '我的探索')
      "
      @click="emit('toggle-exploration')"
    />
    <KitButton
      icon-only
      size="sm"
      variant="ghost"
      icon="mdi-plus"
      class="yarj-ctrl-btn kit-popover"
      :title="t('yarj.map.zoomIn', '放大')"
      @click="emit('zoom-in')"
    />
    <KitButton
      icon-only
      size="sm"
      variant="ghost"
      icon="mdi-minus"
      class="yarj-ctrl-btn kit-popover"
      :title="t('yarj.map.zoomOut', '缩小')"
      @click="emit('zoom-out')"
    />
    <KitButton
      icon-only
      size="sm"
      variant="ghost"
      :icon="isGlobe ? 'mdi-earth' : 'mdi-map-outline'"
      class="yarj-ctrl-btn kit-popover"
      :title="t('yarj.map.projection', '切换地球/平面')"
      @click="emit('toggle-projection')"
    />
    <KitButton
      icon-only
      size="sm"
      variant="ghost"
      icon="mdi-crosshairs-gps"
      class="yarj-ctrl-btn kit-popover"
      :title="t('yarj.map.reset', '复位视图')"
      @click="emit('reset-view')"
    />
  </div>
</template>

<style scoped>
.yarj-controls {
  position: absolute;
  right: 16px;
  bottom: 16px;
  z-index: 25;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.yarj-controls.is-compact {
  right: 12px;
  bottom: 12px;
}

.yarj-ctrl-btn {
  width: 42px !important;
  height: 42px !important;
  border-radius: 12px !important;
  border: 1px solid rgba(var(--v-theme-surface-bright), 0.28);
  color: rgb(var(--v-theme-on-surface)) !important;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
  transition:
    transform 0.15s ease,
    background-color 0.15s ease,
    color 0.15s ease;
}

.yarj-ctrl-btn.active {
  color: rgb(var(--v-theme-primary)) !important;
  border-color: rgba(var(--v-theme-primary), 0.45);
}

.yarj-ctrl-btn:hover {
  color: rgb(var(--v-theme-primary)) !important;
  transform: translateY(-2px);
}
</style>
