<script setup lang="ts">
/**
 * KitWidthStage —— 统一风格的宽度模拟器。
 *
 * 使用 KitSegmented + KitSlider + 右缘拖拽手柄，实时调节容器宽度观察智能行退化。
 * 修复旧版拖拽手柄错位压在左侧文字上的布局问题。
 */
import { computed, inject, ref } from 'vue'
import type { Ref } from 'vue'
import { translate } from '@ui/i18n'
import { KitCaption, KitSegmented, KitSlider } from '@ui/kit'

const props = withDefaults(
  defineProps<{
    initial?: number
    min?: number
    max?: number
    height?: number
    caption?: string
  }>(),
  { initial: 640, min: 260, max: 960, height: 0, caption: '' }
)

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)

const PRESETS = [
  { label: '宽 · 720', value: 720 },
  { label: '中 · 480', value: 480 },
  { label: '窄 · 320', value: 320 }
]

const width = ref(Math.min(Math.max(props.initial, props.min), props.max))
const trackEl = ref<HTMLElement | null>(null)
const dragging = ref(false)

const maxWidth = computed(() => {
  const track = trackEl.value?.clientWidth
  return track && track > props.min ? Math.min(props.max, track - 18) : props.max
})

function clampWidth(w: number): number {
  return Math.round(Math.min(Math.max(w, props.min), maxWidth.value))
}

function setWidth(w: number): void {
  width.value = clampWidth(w)
}

function applyPreset(p: string | number): void {
  setWidth(Number(p))
}

function onSliderInput(v: number): void {
  setWidth(v)
}

function onHandleDown(e: PointerEvent): void {
  const handle = e.currentTarget as HTMLElement | null
  if (!handle?.setPointerCapture) return
  dragging.value = true
  handle.setPointerCapture(e.pointerId)
}

function onHandleMove(e: PointerEvent): void {
  if (!dragging.value || !trackEl.value) return
  const rect = trackEl.value.getBoundingClientRect()
  setWidth(e.clientX - rect.left - 12)
}

function onHandleUp(e: PointerEvent): void {
  dragging.value = false
  const handle = e.currentTarget as HTMLElement | null
  handle?.releasePointerCapture?.(e.pointerId)
}

function onHandleKey(e: KeyboardEvent): void {
  const step = e.shiftKey ? 40 : 12
  if (e.key === 'ArrowLeft') setWidth(width.value - step)
  else if (e.key === 'ArrowRight') setWidth(width.value + step)
  else if (e.key === 'Home') setWidth(props.min)
  else if (e.key === 'End') setWidth(maxWidth.value)
  else return
  e.preventDefault()
}

const handleLabel = computed(() => t('kit.gallery.dragWidth', '拖动改变宽度（左右方向键也可）'))
const boxStyle = computed(() => ({
  width: `${width.value}px`,
  ...(props.height ? { height: `${props.height}px` } : {})
}))
</script>

<template>
  <div class="kit-stage">
    <div class="kit-stage__bar">
      <KitSegmented
        :model-value="width"
        :options="PRESETS"
        size="sm"
        @update:model-value="applyPreset"
      />
      <KitSlider
        class="kit-stage__slider"
        size="sm"
        :model-value="width"
        :min="min"
        :max="maxWidth"
        :step="8"
        :aria-label="t('kit.gallery.width', '容器宽度')"
        @update:model-value="onSliderInput"
      />
      <span class="kit-stage__num kit-num">{{ width }}px</span>
    </div>

    <div ref="trackEl" class="kit-stage__track">
      <div class="kit-stage__box" :style="boxStyle">
        <KitCaption v-if="caption" class="kit-stage__caption">{{ caption }}</KitCaption>
        <slot />
      </div>
      <div
        class="kit-stage__handle"
        :class="{ 'kit-stage__handle--drag': dragging }"
        role="separator"
        tabindex="0"
        aria-orientation="vertical"
        :aria-label="handleLabel"
        :title="handleLabel"
        @pointerdown="onHandleDown"
        @pointermove="onHandleMove"
        @pointerup="onHandleUp"
        @pointercancel="onHandleUp"
        @keydown="onHandleKey"
      >
        <span class="kit-stage__grip" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.kit-stage {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.kit-stage__bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 12px;
}

.kit-stage__slider {
  flex: 1 1 160px;
  min-width: 120px;
}

.kit-stage__num {
  flex: none;
  min-width: 52px;
  text-align: right;
  font-size: var(--kit-text-sm);
  font-weight: 600;
  color: rgb(var(--v-theme-primary));
}

.kit-stage__track {
  display: flex;
  align-items: stretch;
  min-width: 0;
  padding: 12px;
  border-radius: var(--kit-radius-md);
  border: 1px dashed var(--kit-border-strong);
  background: rgba(var(--v-theme-on-surface), 0.025);
  overflow-x: auto;
}

.kit-stage__box {
  flex: 0 0 auto;
  max-width: calc(100% - 16px);
  min-width: 0;
  padding: 12px;
  border-radius: var(--kit-radius-md);
  background: rgba(var(--kit-surface), 0.86);
  border: 1px solid var(--kit-border);
  display: flex;
  flex-direction: column;
  gap: 8px;
  box-sizing: border-box;
}

.kit-stage__caption {
  padding-bottom: 4px;
  border-bottom: 1px solid var(--kit-divider);
}

.kit-stage__handle {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 14px;
  margin-left: 4px;
  border-radius: var(--kit-radius-sm);
  cursor: ew-resize;
  outline: none;
  transition: background-color var(--kit-dur-fast) var(--kit-ease);
}

.kit-stage__handle:hover,
.kit-stage__handle:focus-visible,
.kit-stage__handle--drag {
  background: rgba(var(--v-theme-primary), 0.16);
}

.kit-stage__grip {
  width: 4px;
  height: 36px;
  border-radius: var(--kit-radius-pill);
  background: rgba(var(--v-theme-on-surface-variant), 0.45);
  transition: background-color var(--kit-dur-fast) var(--kit-ease);
}

.kit-stage__handle:hover .kit-stage__grip,
.kit-stage__handle--drag .kit-stage__grip {
  background: rgb(var(--v-theme-primary));
}
</style>
