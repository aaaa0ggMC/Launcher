<script setup lang="ts">
/**
 * KitSlider —— 统一自研滑块控件。
 *
 * 精准 4px 轨道 + primary 进度填充 + 16px 可拖拽圆点 + hover/active 光环，
 * 支持指针拖拽、点击跳转、键盘方向键、可选 thumbLabel 实时气泡与刻度，
 * 完整支持 v-model 与 @end（拖拽松手 / 键盘调节后触发），绝无多余底线。
 */
import { computed, ref, useAttrs, type StyleValue } from 'vue'
import { useKitSurface } from '../composables/useKitSurface'
import { resolveDensity, useKitDensity } from '../layout/density'
import type { KitAlign } from '../layout/align'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    size?: 'sm' | 'md' | 'lg' | 'inline' | 'input'
    fill?: boolean
    modelValue?: number | null
    min?: number
    max?: number
    step?: number
    disabled?: boolean
    thumbLabel?: boolean | 'always'
    showTicks?: boolean
    align?: KitAlign
  }>(),
  {
    fill: true,
    min: 0,
    max: 100,
    step: 1
  }
)

const emit = defineEmits<{
  'update:modelValue': [number]
  end: [number]
}>()

const attrs = useAttrs()
useKitSurface()

const trackEl = ref<HTMLElement | null>(null)
const dragging = ref(false)

const sizeClass = computed(() => {
  if (props.size === 'sm' || props.size === 'md' || props.size === 'lg') return props.size
  const d = resolveDensity(props.size, useKitDensity())
  return d === 'inline' ? 'sm' : 'md'
})

const currentVal = computed(() => {
  const n = Number(props.modelValue)
  if (!Number.isFinite(n)) return props.min
  return Math.min(props.max, Math.max(props.min, n))
})

const ratio = computed(() => {
  const span = props.max - props.min
  if (span <= 0) return 0
  return Math.min(1, Math.max(0, (currentVal.value - props.min) / span))
})

const percent = computed(() => `${ratio.value * 100}%`)

const tickPositions = computed<number[]>(() => {
  if (!props.showTicks || props.step <= 0) return []
  const count = Math.round((props.max - props.min) / props.step)
  if (count <= 0 || count > 30) return []
  const out: number[] = []
  for (let i = 0; i <= count; i++) out.push((i / count) * 100)
  return out
})

const showBubble = computed(
  () => props.thumbLabel === 'always' || (props.thumbLabel === true && dragging.value)
)

const rootStyle = computed(() => ({
  '--kit-field-align': props.align ?? 'center'
}))

function snap(raw: number): number {
  const clamped = Math.min(props.max, Math.max(props.min, raw))
  if (props.step <= 0) return clamped
  const steps = Math.round((clamped - props.min) / props.step)
  const val = props.min + steps * props.step
  // 消除浮点尾差（如 0.05 步长）
  const decimals = (String(props.step).split('.')[1] ?? '').length
  return Math.min(props.max, Math.max(props.min, Number(val.toFixed(decimals))))
}

function valueFromClientX(clientX: number): number {
  const el = trackEl.value
  if (!el) return currentVal.value
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0) return currentVal.value
  const r = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
  return snap(props.min + r * (props.max - props.min))
}

function onPointerDown(ev: PointerEvent): void {
  if (props.disabled) return
  ev.preventDefault()
  const target = ev.currentTarget as HTMLElement
  target.setPointerCapture?.(ev.pointerId)
  target.focus({ preventScroll: true })
  dragging.value = true
  const v = valueFromClientX(ev.clientX)
  if (v !== currentVal.value) emit('update:modelValue', v)
}

function onPointerMove(ev: PointerEvent): void {
  if (!dragging.value || props.disabled) return
  const v = valueFromClientX(ev.clientX)
  if (v !== currentVal.value) emit('update:modelValue', v)
}

function onPointerUp(ev: PointerEvent): void {
  if (!dragging.value) return
  dragging.value = false
  const v = valueFromClientX(ev.clientX)
  if (v !== currentVal.value) emit('update:modelValue', v)
  emit('end', v)
}

function onKeydown(ev: KeyboardEvent): void {
  if (props.disabled) return
  let next: number | null = null
  const bigStep = props.step * 5
  if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') next = snap(currentVal.value + props.step)
  else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown')
    next = snap(currentVal.value - props.step)
  else if (ev.key === 'PageUp') next = snap(currentVal.value + bigStep)
  else if (ev.key === 'PageDown') next = snap(currentVal.value - bigStep)
  else if (ev.key === 'Home') next = props.min
  else if (ev.key === 'End') next = props.max

  if (next !== null) {
    ev.preventDefault()
    if (next !== currentVal.value) {
      emit('update:modelValue', next)
      emit('end', next)
    }
  }
}
</script>

<template>
  <div
    class="kit-control kit-slider"
    :class="[
      `kit-slider--${sizeClass}`,
      sizeClass === 'sm' ? 'kit-control--inline' : undefined,
      {
        'kit-control--fill': fill,
        'kit-slider--dragging': dragging,
        'kit-slider--disabled': disabled
      },
      attrs.class
    ]"
    :style="[rootStyle, attrs.style as StyleValue]"
  >
    <div
      ref="trackEl"
      role="slider"
      class="kit-slider__hit"
      :tabindex="disabled ? -1 : 0"
      :aria-valuemin="min"
      :aria-valuemax="max"
      :aria-valuenow="currentVal"
      :aria-disabled="disabled || undefined"
      :aria-label="(attrs['aria-label'] as string) ?? undefined"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @keydown="onKeydown"
    >
      <div class="kit-slider__track">
        <div class="kit-slider__fill" :style="{ width: percent }" />
        <span
          v-for="(pos, idx) in tickPositions"
          :key="idx"
          class="kit-slider__tick"
          :style="{ left: `${pos}%` }"
        />
      </div>
      <div class="kit-slider__thumb" :style="{ left: percent }">
        <span v-if="showBubble" class="kit-slider__bubble kit-num">{{ currentVal }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.kit-slider {
  display: flex;
  align-items: center;
  min-width: 96px;
  padding-inline: 8px;
}

.kit-slider--sm {
  height: var(--kit-h-sm);
  min-height: var(--kit-h-sm);
}

.kit-slider--md {
  height: var(--kit-h-md);
  min-height: var(--kit-h-md);
}

.kit-slider--lg {
  height: var(--kit-h-lg);
  min-height: var(--kit-h-lg);
}

.kit-slider--disabled {
  opacity: 0.45;
  pointer-events: none;
}

.kit-slider__hit {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  height: 100%;
  cursor: pointer;
  touch-action: none;
  outline: none;
}

.kit-slider__track {
  position: relative;
  width: 100%;
  height: 4px;
  border-radius: var(--kit-radius-pill);
  background: rgba(var(--v-theme-on-surface), 0.16);
}

.kit-slider__fill {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  border-radius: var(--kit-radius-pill);
  background: rgb(var(--v-theme-primary));
}

.kit-slider__tick {
  position: absolute;
  top: 50%;
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: rgba(var(--v-theme-on-surface), 0.35);
  transform: translate(-50%, -50%);
  pointer-events: none;
}

.kit-slider__thumb {
  position: absolute;
  top: 50%;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: rgb(var(--v-theme-primary));
  border: 2px solid rgb(var(--v-theme-surface));
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.32);
  transform: translate(-50%, -50%);
  transition:
    transform var(--kit-dur-fast) var(--kit-ease),
    box-shadow var(--kit-dur-fast) var(--kit-ease);
}

.kit-slider__hit:hover .kit-slider__thumb {
  transform: translate(-50%, -50%) scale(1.12);
  box-shadow: 0 0 0 5px rgba(var(--v-theme-primary), 0.16);
}

.kit-slider__hit:focus-visible .kit-slider__thumb,
.kit-slider--dragging .kit-slider__thumb {
  transform: translate(-50%, -50%) scale(1.18);
  box-shadow: 0 0 0 6px rgba(var(--v-theme-primary), 0.24);
}

.kit-slider__bubble {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 50%;
  transform: translateX(-50%);
  padding: 2px 7px;
  border-radius: var(--kit-radius-sm);
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
  font-size: var(--kit-text-xs);
  font-weight: 600;
  line-height: 1.4;
  white-space: nowrap;
  pointer-events: none;
  box-shadow: var(--kit-shadow-sm);
}
</style>
