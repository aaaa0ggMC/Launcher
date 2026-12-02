<script setup lang="ts">
/**
 * KitProgress —— 统一线性进度条（确定值 / 不确定加载态）。
 */
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    /** 0–100 进度值；不传或 indeterminate=true 时为流动加载条 */
    value?: number
    indeterminate?: boolean
    tone?: 'primary' | 'success' | 'warning' | 'error' | 'info'
    height?: number
    label?: string
  }>(),
  {
    indeterminate: false,
    tone: 'primary',
    height: 4
  }
)

const isIndeterminate = computed(() => props.indeterminate || props.value === undefined)
const clamped = computed(() => Math.min(100, Math.max(0, Number(props.value ?? 0))))
</script>

<template>
  <div
    role="progressbar"
    class="kit-progress"
    :class="`kit-progress--${tone}`"
    :aria-valuenow="isIndeterminate ? undefined : clamped"
    :aria-valuemin="0"
    :aria-valuemax="100"
    :aria-label="label"
  >
    <div class="kit-progress__track" :style="{ height: `${height}px` }">
      <div
        class="kit-progress__bar"
        :class="{ 'kit-progress__bar--indeterminate': isIndeterminate }"
        :style="isIndeterminate ? undefined : { width: `${clamped}%` }"
      />
    </div>
  </div>
</template>

<style scoped>
.kit-progress {
  width: 100%;
  min-width: 0;
}

.kit-progress__track {
  position: relative;
  width: 100%;
  border-radius: var(--kit-radius-pill);
  background: rgba(var(--v-theme-on-surface), 0.12);
  overflow: hidden;
}

.kit-progress__bar {
  height: 100%;
  border-radius: var(--kit-radius-pill);
  background: rgb(var(--v-theme-primary));
  transition: width 220ms var(--kit-ease);
}

.kit-progress--success .kit-progress__bar {
  background: rgb(var(--v-theme-success));
}

.kit-progress--warning .kit-progress__bar {
  background: rgb(var(--v-theme-warning));
}

.kit-progress--error .kit-progress__bar {
  background: rgb(var(--v-theme-error));
}

.kit-progress--info .kit-progress__bar {
  background: rgb(var(--v-theme-info));
}

.kit-progress__bar--indeterminate {
  position: absolute;
  inset-block: 0;
  width: 42%;
  animation: kit-progress-slide 1.25s var(--kit-ease) infinite;
}

@keyframes kit-progress-slide {
  0% {
    left: -45%;
  }
  100% {
    left: 105%;
  }
}
</style>
