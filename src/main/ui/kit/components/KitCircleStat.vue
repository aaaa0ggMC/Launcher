<script setup lang="ts">
/**
 * KitCircleStat —— 统一圆形指标卡。
 *
 * 真正的 SVG 环形进度条（圆角端点、清晰轨道与语义色）、80% 安全内容区，
 * 修复了旧版 color: var(--kit-circle-color) 缺少 rgb() 导致颜色失效的问题。
 */
import { computed } from 'vue'
import KitTruncated from './KitTruncated.vue'
import { circleDiameter } from '../layout/fit'
import { estimateTextWidth } from '../layout/engine'

const props = withDefaults(
  defineProps<{
    value: string
    label?: string
    /** 可选固定直径（px）；不传则按 80% 内容率自动推导并夹在 min/max */
    size?: number
    min?: number
    max?: number
    valueSize?: number
    labelSize?: number
    color?: string
    progress?: number
  }>(),
  {
    label: '',
    size: undefined,
    min: 72,
    max: 132,
    valueSize: 1.0625,
    labelSize: 0.6875,
    color: 'primary',
    progress: undefined
  }
)

const diameter = computed(() => {
  if (props.size !== undefined) return props.size
  const valueW = estimateTextWidth(props.value, props.valueSize * 16)
  const labelW = props.label ? estimateTextWidth(props.label, props.labelSize * 16) : 0
  const textH = props.valueSize * 16 * 1.3 + (props.label ? props.labelSize * 16 * 1.3 : 0)
  return circleDiameter({ width: Math.max(valueW, labelW), height: textH }, props.min, props.max)
})

const strokeWidth = 4
const radius = computed(() => (diameter.value - strokeWidth) / 2)
const circumference = computed(() => 2 * Math.PI * radius.value)
const dashOffset = computed(() => {
  const p = Math.max(0, Math.min(1, props.progress ?? 0))
  return circumference.value * (1 - p)
})
</script>

<template>
  <div
    class="kit-circle"
    :style="{
      width: `${diameter}px`,
      height: `${diameter}px`,
      '--kit-circle-rgb': `var(--v-theme-${color})`
    }"
  >
    <svg
      v-if="progress !== undefined"
      class="kit-circle__svg"
      :width="diameter"
      :height="diameter"
      :viewBox="`0 0 ${diameter} ${diameter}`"
      aria-hidden="true"
    >
      <circle
        class="kit-circle__track"
        :cx="diameter / 2"
        :cy="diameter / 2"
        :r="radius"
        :stroke-width="strokeWidth"
      />
      <circle
        class="kit-circle__bar"
        :cx="diameter / 2"
        :cy="diameter / 2"
        :r="radius"
        :stroke-width="strokeWidth"
        :stroke-dasharray="circumference"
        :stroke-dashoffset="dashOffset"
      />
    </svg>
    <div class="kit-circle__inner">
      <span class="kit-circle__value kit-num" :style="{ fontSize: `${valueSize}rem` }">{{
        value
      }}</span>
      <KitTruncated
        v-if="label"
        class="kit-circle__label"
        :text="label"
        :style="{ fontSize: `${labelSize}rem` }"
      >
        {{ label }}
      </KitTruncated>
    </div>
  </div>
</template>

<style scoped>
.kit-circle {
  position: relative;
  aspect-ratio: 1;
  overflow: visible;
  border-radius: 50%;
  display: grid;
  place-items: center;
  flex: none;
  background: var(--kit-control-bg);
  border: 1px solid var(--kit-border);
  box-sizing: border-box;
}

.kit-circle__svg {
  position: absolute;
  inset: -1px;
  width: calc(100% + 2px);
  height: calc(100% + 2px);
  transform: rotate(-90deg);
  pointer-events: none;
}

.kit-circle__track {
  fill: none;
  stroke: rgba(var(--v-theme-on-surface), 0.12);
}

.kit-circle__bar {
  fill: none;
  stroke: rgb(var(--kit-circle-rgb));
  stroke-linecap: round;
  transition: stroke-dashoffset 0.3s var(--kit-ease);
}

.kit-circle__inner {
  width: 80%;
  height: 80%;
  display: grid;
  place-items: center;
  align-content: center;
  gap: 2px;
  text-align: center;
  min-width: 0;
}

.kit-circle__value {
  font-weight: 700;
  line-height: 1.15;
  color: rgb(var(--kit-circle-rgb));
  white-space: nowrap;
}

.kit-circle__label {
  line-height: 1.2;
  color: rgba(var(--v-theme-on-surface-variant), 0.9);
  white-space: nowrap;
  overflow: hidden;
  max-width: 100%;
}
</style>
