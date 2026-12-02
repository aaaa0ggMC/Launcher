<script setup lang="ts">
defineOptions({ name: 'cockpit-yarj-gps-correction-modal' })

import { ref, inject, watch, onMounted } from 'vue'
import type { Ref } from 'vue'
import { translate } from '@ui/i18n'
import type { YarjConfig } from '../types'
import { useYarjCompact } from '../composables/useYarjCompact'
import { KitButton, KitCard, KitChip, KitModal, KitSelect, KitSlider } from '@ui/kit'

const compact = useYarjCompact()

const props = defineProps<{
  modelValue: boolean
  config?: YarjConfig
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', val: boolean): void
  (e: 'started'): void
  (e: 'cleared'): void
}>()

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)

// 配置参数
const maxSpeedKmh = ref(800)
const minDriftKm = ref(80)
const maxTimeGapHours = ref(24)
const selectedRoot = ref<string>('')
const correctedCount = ref(0)
const loadingCount = ref(false)
const runningBt = ref(false)

const speedPresets = [
  { label: '陆行 (120 km/h)', value: 120 },
  { label: '高铁 (350 km/h)', value: 350 },
  { label: '民航常规 (800 km/h)', value: 800 },
  { label: '超音速极宽容 (1200 km/h)', value: 1200 }
]

async function refreshCount(): Promise<void> {
  loadingCount.value = true
  try {
    const res = (await window.cockpit.command('yarj.count-corrected', {
      root: selectedRoot.value || undefined
    })) as { ok: boolean; count?: number }
    if (res?.ok && typeof res.count === 'number') {
      correctedCount.value = res.count
    }
  } catch {
    /* ignore */
  } finally {
    loadingCount.value = false
  }
}

watch(
  () => props.modelValue,
  (val) => {
    if (val) {
      void refreshCount()
    }
  }
)

watch(selectedRoot, () => {
  void refreshCount()
})

onMounted(() => {
  if (props.modelValue) {
    void refreshCount()
  }
})

async function startCorrection(): Promise<void> {
  runningBt.value = true
  try {
    await window.cockpit.btJob('yarj.correct-gps', {
      maxSpeedKmh: maxSpeedKmh.value,
      minDriftKm: minDriftKm.value,
      maxTimeGapHours: maxTimeGapHours.value,
      root: selectedRoot.value || undefined
    })
    emit('started')
    emit('update:modelValue', false)
  } catch (err) {
    console.error('Failed to start GPS correction BT job:', err)
  } finally {
    runningBt.value = false
  }
}

async function clearCorrection(): Promise<void> {
  runningBt.value = true
  try {
    await window.cockpit.btJob('yarj.clear-gps-correction', {
      root: selectedRoot.value || undefined
    })
    emit('cleared')
    emit('update:modelValue', false)
  } catch (err) {
    console.error('Failed to clear GPS correction BT job:', err)
  } finally {
    runningBt.value = false
  }
}
</script>

<template>
  <KitModal
    :model-value="modelValue"
    :title="t('yarj.build.gpsCorrectionTitle', 'GPS 漂移时空速度纠正')"
    :subtitle="
      t('yarj.build.gpsCorrectionSubtitle', '通过地区时序与移动速度合理性分析纠正异常漂移')
    "
    icon="mdi-auto-fix"
    :max-width="compact ? undefined : 640"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="d-flex flex-column ga-5">
      <!-- 核心说明与当前状态卡片 -->
      <KitCard variant="subtle" padding="md">
        <div class="d-flex align-center justify-space-between mb-2">
          <div class="text-caption font-weight-bold text-primary d-flex align-center ga-1">
            <v-icon size="16">mdi-information-outline</v-icon>
            <span>{{ t('yarj.build.algoDescTitle', '分析与纠正原理') }}</span>
          </div>
          <KitChip size="inline" :tone="correctedCount > 0 ? 'primary' : 'neutral'">
            {{ t('yarj.build.currentCorrectedCount', '已纠正照片') }}: {{ correctedCount }}
          </KitChip>
        </div>
        <div class="text-caption on-surface-variant line-height-relaxed">
          {{
            t(
              'yarj.build.algoDescContent',
              '照片按时间轴排列，通过测算相邻照片的大圆位移与用时算出时速。若瞬间速度超出合理上限（如漂移至另一国家），系统判定为离群跳点并通过前后基准点进行时间插值平滑修复。修复写入独立字段，不覆盖数据库原始记录。'
            )
          }}
        </div>
        <div class="mt-2 text-caption font-weight-medium text-primary font-mono">
          {{
            t(
              'yarj.build.priorityHint',
              'Map 读取优先级：corrected_gps > guess_gps > gps_in_db > exif'
            )
          }}
        </div>
      </KitCard>

      <!-- 目录筛选 -->
      <div v-if="config?.galleryRoots && config.galleryRoots.length > 1">
        <KitSelect
          :model-value="selectedRoot"
          :items="[
            { title: t('yarj.build.allRoots', '全部图库目录'), value: '' },
            ...config.galleryRoots.map((r) => ({ title: r.path, value: r.path }))
          ]"
          size="sm"
          :label="t('yarj.build.targetRootLabel', '目标图库目录')"
          @update:model-value="selectedRoot = String($event ?? '')"
        />
      </div>

      <!-- 速度上限预设与自定义滑块 -->
      <div>
        <div class="d-flex align-center justify-space-between mb-2">
          <span class="text-caption font-weight-bold">
            {{ t('yarj.build.maxSpeedLabel', '最大合理移动时速 (km/h)') }}
          </span>
          <span class="text-caption font-mono font-weight-bold text-primary">
            {{ maxSpeedKmh }} km/h
          </span>
        </div>
        <div class="d-flex ga-2 mb-3 flex-wrap">
          <KitChip
            v-for="p in speedPresets"
            :key="p.value"
            size="inline"
            interactive
            :active="maxSpeedKmh === p.value"
            :tone="maxSpeedKmh === p.value ? 'primary' : 'neutral'"
            :variant="maxSpeedKmh === p.value ? 'soft' : 'outline'"
            @click="maxSpeedKmh = p.value"
          >
            {{ p.label }}
          </KitChip>
        </div>
        <KitSlider v-model="maxSpeedKmh" size="sm" :min="60" :max="1500" :step="20" />
      </div>

      <!-- 最小漂移判定距离 (km) -->
      <div>
        <div class="d-flex align-center justify-space-between mb-1">
          <span class="text-caption font-weight-bold">
            {{ t('yarj.build.minDriftLabel', '最小漂移判定距离 (km)') }}
          </span>
          <span class="text-caption font-mono font-weight-bold text-primary">
            {{ minDriftKm }} km
          </span>
        </div>
        <div class="text-caption on-surface-variant mb-2">
          {{
            t(
              'yarj.build.minDriftHint',
              '仅对位移偏差超过该距离的跳点执行纠正，避免误伤同城正常走动'
            )
          }}
        </div>
        <KitSlider v-model="minDriftKm" size="sm" :min="20" :max="500" :step="10" />
      </div>

      <!-- 时间窗口 (小时) -->
      <div>
        <div class="d-flex align-center justify-space-between mb-1">
          <span class="text-caption font-weight-bold">
            {{ t('yarj.build.timeGapLabel', '漂移参考时间窗口 (小时)') }}
          </span>
          <span class="text-caption font-mono font-weight-bold text-primary">
            {{ maxTimeGapHours }} h
          </span>
        </div>
        <div class="text-caption on-surface-variant mb-2">
          {{ t('yarj.build.timeGapHint', '基准点与漂移点之间的最大时间跨度') }}
        </div>
        <KitSlider v-model="maxTimeGapHours" size="sm" :min="2" :max="72" :step="2" />
      </div>
    </div>

    <template #footer>
      <div class="d-flex align-center justify-space-between flex-wrap ga-2 w-100">
        <KitButton
          variant="danger"
          icon="mdi-undo-variant"
          :disabled="correctedCount === 0 || runningBt"
          @click="clearCorrection"
        >
          {{ t('yarj.build.clearBtn', '取消/重置所有纠正') }}
        </KitButton>

        <div class="d-flex align-center ga-2">
          <KitButton variant="ghost" @click="emit('update:modelValue', false)">
            {{ t('yarj.drawer.cancel', '取消') }}
          </KitButton>
          <KitButton
            variant="primary"
            icon="mdi-play"
            :loading="runningBt"
            @click="startCorrection"
          >
            {{ t('yarj.build.startBtn', '启动后台纠正任务') }}
          </KitButton>
        </div>
      </div>
    </template>
  </KitModal>
</template>

<style scoped>
.line-height-relaxed {
  line-height: 1.6;
}
.bg-surface-variant-opacity {
  background: rgba(var(--v-theme-surface-bright), 0.35);
}
.cursor-pointer {
  cursor: pointer;
}
</style>
