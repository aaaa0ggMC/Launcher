<script setup lang="ts">
/**
 * KitSettingRow —— 统一设置行 `[标签 + 说明]  [控件]  [可选数值]`。
 *
 * 改进要点：
 * - 当内置渲染 KitNumberStepper 时，步进器本身已显示数值 + 单位，不再右侧重复显示第二份数值；
 * - 当内置渲染 KitSlider 或调用方显式传 value 时，右侧显示等宽数值，读数不跳；
 * - 统一行内呼吸感与可选分割线，宽屏同行对齐、窄屏优雅折行。
 */
import { computed, toValue, useSlots } from 'vue'
import type { Ref } from 'vue'
import { useAdaptive } from '../composables/useAdaptive'
import KitSlider from './KitSlider.vue'
import KitTruncated from './KitTruncated.vue'
import { provideDensity } from '../layout/density'
import type { KitAlign } from '../layout/align'
import KitSmartRow from '../layout/KitSmartRow.vue'
import KitRowItem from '../layout/KitRowItem.vue'
import KitNumberStepper from './KitNumberStepper.vue'

const props = defineProps<{
  label: string
  value?: string | number
  desc?: string
  hint?: string
  controlWidth?: number
  secondary?: boolean
  modelValue?: number
  min?: number
  max?: number
  step?: number
  unit?: string
  slider?: boolean
  hideValue?: boolean
  controlSize?: 'input' | 'inline'
  align?: KitAlign
  narrow?: boolean | Ref<boolean>
  divider?: boolean
}>()

defineEmits<{
  'update:modelValue': [number]
}>()

const viewportNarrow = useAdaptive().narrow
const slots = useSlots()

const narrow = computed(() =>
  props.narrow === undefined ? viewportNarrow.value : toValue(props.narrow)
)

const priority = computed(() => (props.secondary ? 'secondary' : 'primary'))
const controlSize = computed(() => props.controlSize ?? 'inline')
provideDensity(controlSize.value)

const showSlider = computed(() => props.slider === true && !narrow.value)
const hasControl = computed(() => slots.default !== undefined)

/** 步进器本身已经把数值与单位画在中间，不再在行尾重复展示；滑块或显式 value 才展示右侧数值 */
const valueText = computed<string | undefined>(() => {
  if (props.value !== undefined) return String(props.value)
  if (props.modelValue === undefined) return undefined
  if (!hasControl.value && !showSlider.value) return undefined
  return props.unit ? `${props.modelValue}${props.unit}` : String(props.modelValue)
})
</script>

<template>
  <div class="kit-setting-row-shell" :class="{ 'kit-setting-row-shell--divider': divider }">
    <KitSmartRow class="kit-setting-row" :hint="hint" :align="align">
      <KitRowItem kind="label" :text="label" :priority="priority" truncate grow>
        <div class="kit-setting-row__name">
          <KitTruncated class="kit-setting-row__label" :text="label">{{ label }}</KitTruncated>
          <KitTruncated v-if="desc" class="kit-setting-row__desc" :text="desc">{{
            desc
          }}</KitTruncated>
        </div>
      </KitRowItem>

      <KitRowItem v-if="hasControl" :priority="priority" :min-width="controlWidth ?? 120">
        <div class="kit-setting-row__control">
          <slot :size="controlSize" :align="align" />
        </div>
      </KitRowItem>
      <KitRowItem
        v-else-if="modelValue !== undefined"
        :priority="priority"
        :min-width="controlWidth ?? (showSlider ? 140 : 124)"
      >
        <KitSlider
          v-if="showSlider"
          size="inline"
          :model-value="modelValue"
          :min="min ?? 0"
          :max="max ?? 100"
          :step="step ?? 1"
          :aria-label="label"
          @update:model-value="$emit('update:modelValue', Number($event))"
        />
        <KitNumberStepper
          v-else
          size="inline"
          :model-value="modelValue"
          :min="min ?? 0"
          :max="max ?? 100"
          :step="step ?? 1"
          :label="label"
          :unit="unit"
          @update:model-value="$emit('update:modelValue', $event)"
        />
      </KitRowItem>

      <KitRowItem
        v-if="valueText !== undefined && !hideValue"
        kind="number"
        priority="secondary"
        :min-width="48"
        :text="valueText"
      >
        <KitTruncated class="kit-setting-row__value" :text="valueText">{{
          valueText
        }}</KitTruncated>
      </KitRowItem>
    </KitSmartRow>
  </div>
</template>

<style scoped>
.kit-setting-row-shell {
  width: 100%;
  padding-block: 4px;
}

.kit-setting-row-shell--divider {
  padding-bottom: 10px;
  border-bottom: 1px solid var(--kit-divider);
}

.kit-setting-row {
  width: 100%;
}

.kit-setting-row__name {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.kit-setting-row__label {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
}

.kit-setting-row__desc {
  min-width: 0;
}

.kit-setting-row__control {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  width: 100%;
  min-width: 0;
}

.kit-setting-row__value {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
</style>
