<script setup lang="ts">
defineOptions({ name: 'cockpit-yarj-exploration-bar' })

import { ref, inject, onMounted, onUnmounted } from 'vue'
import type { Ref } from 'vue'
import { translate } from '@ui/i18n'
import { KitButton, KitChip, KitDivider, KitModal, KitTextField, useKitSurface } from '@ui/kit'
import type { Photo, JourneyData, JourneyStage, JourneyLeg, ExploredGranularity } from '../types'
import { GRANULARITY_PRESETS } from '../types'
import { useYarjCompact } from '../composables/useYarjCompact'

const GRANULARITY_LIST: ExploredGranularity[] = ['fine', 'standard', 'trip', 'coarse', 'massive']

const props = defineProps<{
  explorationActive: boolean
  journeyData: JourneyData | null
  currentStageIndex: number
  currentStage: JourneyStage | null
  currentLeg: JourneyLeg | null
  drawerOpen: boolean
  isTimeShuttling: boolean
  isPlaying: boolean
  displayDatePart: string
  displayTimePart: string
  explorationGranularity: ExploredGranularity
  customStageCount: number | null
  currentGranularityIndex: number
  journeyFocusRange: number
  explorationPhotos: Photo[]
}>()

const emit = defineEmits<{
  (e: 'exit'): void
  (e: 'jump-stage', stageIndex: number): void
  (e: 'cycle-granularity', delta: -1 | 1): void
  (e: 'set-granularity', g: ExploredGranularity): void
  (e: 'set-custom-stage-count', count: number): void
  (e: 'reset-granularity'): void
  (e: 'set-focus-range', range: number): void
  (e: 'open-photo-drawer', photos: Photo[], center: [number, number]): void
  (e: 'prev-stage'): void
  (e: 'next-stage'): void
  (e: 'toggle-play'): void
}>()

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)
const compact = useYarjCompact()
useKitSurface()

const jumpMenuOpen = ref(false)
const jumpStageInput = ref('')
const targetCountMenuOpen = ref(false)
const customTargetCountInput = ref('')
const granularityMenuOpen = ref(false)
const focusRangeMenuOpen = ref(false)

function closeInlineMenus(): void {
  granularityMenuOpen.value = false
  focusRangeMenuOpen.value = false
}

function toggleGranularityMenu(): void {
  const next = !granularityMenuOpen.value
  focusRangeMenuOpen.value = false
  granularityMenuOpen.value = next
}

function toggleFocusRangeMenu(): void {
  const next = !focusRangeMenuOpen.value
  granularityMenuOpen.value = false
  focusRangeMenuOpen.value = next
}

function selectGranularity(id: ExploredGranularity): void {
  emit('set-granularity', id)
  granularityMenuOpen.value = false
}

function openCustomTargetCount(): void {
  granularityMenuOpen.value = false
  targetCountMenuOpen.value = true
}

function selectFocusRange(value: number): void {
  emit('set-focus-range', value)
  focusRangeMenuOpen.value = false
}

onMounted(() => {
  document.addEventListener('click', closeInlineMenus)
})

onUnmounted(() => {
  document.removeEventListener('click', closeInlineMenus)
})

function handleJumpStage(): void {
  const num = parseInt(jumpStageInput.value.trim(), 10)
  if (
    !Number.isNaN(num) &&
    props.journeyData &&
    num >= 1 &&
    num <= props.journeyData.stages.length
  ) {
    jumpToStageNum(num)
  }
}

function jumpToStageNum(num: number): void {
  if (!props.journeyData) return
  const targetIdx = Math.max(0, Math.min(num - 1, props.journeyData.stages.length - 1))
  emit('jump-stage', targetIdx)
  jumpMenuOpen.value = false
  jumpStageInput.value = ''
}

function applyCustomTargetCount(): void {
  const count = parseInt(customTargetCountInput.value.trim(), 10)
  if (!Number.isNaN(count) && count >= 2) {
    emit('set-custom-stage-count', count)
    targetCountMenuOpen.value = false
    customTargetCountInput.value = ''
  }
}

function setTargetCount(count: number): void {
  emit('set-custom-stage-count', count)
  targetCountMenuOpen.value = false
}

function resetToGranularity(): void {
  emit('reset-granularity')
  targetCountMenuOpen.value = false
}
</script>

<template>
  <div>
    <!-- 探索模式顶部「时空穿梭 / 当前时间」醒目 HUD 胶囊栏 -->
    <Transition name="fade">
      <div
        v-if="explorationActive && journeyData?.stages.length"
        class="yarj-journey-time-badge"
        :class="{ 'has-drawer-open': drawerOpen, 'is-compact': compact }"
      >
        <div class="time-badge-inner kit-popover">
          <v-icon
            size="24"
            color="primary"
            class="time-shuttle-icon mr-1"
            :class="{ 'is-shuttling': isTimeShuttling || isPlaying }"
          >
            {{ isPlaying ? 'mdi-timelapse' : 'mdi-clock-time-four-outline' }}
          </v-icon>
          <div class="d-flex align-center ga-2 font-mono time-display">
            <span class="time-date-text">{{ displayDatePart }}</span>
            <span class="time-clock-text">{{ displayTimePart }}</span>
          </div>
        </div>
      </div>
    </Transition>

    <!-- 「我的探索」沉浸式浮动控制面板 -->
    <Transition name="fade">
      <div
        v-if="explorationActive && journeyData?.stages.length"
        class="yarj-exploration-bar"
        :class="{ 'has-drawer-open': drawerOpen, 'is-compact': compact }"
      >
        <div class="exploration-card kit-popover">
          <!-- 第一行：阶段信息、时空跃迁与退出按钮 -->
          <div
            class="d-flex align-center flex-wrap ga-3 mb-3 explore-head"
            :class="{ 'stack-leg': compact || drawerOpen }"
          >
            <div class="d-flex align-center ga-2 min-w-0 flex-grow-1 explore-stage">
              <!-- 支持点击键入站点编号快速精准跳转 -->
              <KitChip
                size="inline"
                tone="primary"
                variant="solid"
                interactive
                class="font-weight-bold flex-shrink-0"
                :title="
                  t('yarj.exploration.jumpHint', '输入站点编号直接跳转 (1 ~ {total})').replace(
                    '{total}',
                    String(journeyData.stages.length)
                  )
                "
                @click="jumpMenuOpen = true"
              >
                {{
                  compact
                    ? `${currentStageIndex + 1} / ${journeyData.stages.length}`
                    : t('yarj.exploration.stageCount', '第 {curr} / {total} 站')
                        .replace('{curr}', String(currentStageIndex + 1))
                        .replace('{total}', String(journeyData.stages.length))
                }}
                <v-icon size="14" class="ml-1 opacity-80">mdi-menu-swap</v-icon>
              </KitChip>

              <div class="min-w-0 flex-grow-1">
                <div class="text-subtitle-2 font-weight-bold text-truncate">
                  {{ currentStage?.title || '旅途节点' }}
                </div>
                <div
                  v-if="currentStage?.formattedTimeRange"
                  class="text-caption on-surface-variant font-mono text-truncate"
                >
                  {{ currentStage.formattedTimeRange }}
                </div>
              </div>
            </div>

            <!-- 右侧：交通推测 Chip 与 退出按钮（窄屏下交通 Chip 换到第二行铺满） -->
            <div v-if="currentLeg" class="explore-leg">
              <KitChip
                v-if="currentLeg"
                size="inline"
                tone="neutral"
                variant="outline"
                :style="{
                  color: currentLeg.modeMeta.color,
                  borderColor: currentLeg.modeMeta.color
                }"
              >
                <v-icon size="15" class="mr-1">{{ currentLeg.modeMeta.icon }}</v-icon>
                <span class="font-weight-medium">{{
                  t(currentLeg.modeMeta.nameKey, currentLeg.modeMeta.defaultName)
                }}</span>
                <span class="ml-1 opacity-80 font-mono">
                  ·
                  {{ (currentLeg.distanceM / 1000).toFixed(currentLeg.distanceM > 10000 ? 0 : 1) }}
                  km
                  <template v-if="currentLeg.speedKmH">
                    ({{ currentLeg.speedKmH.toFixed(0) }} km/h)
                  </template>
                </span>
              </KitChip>
            </div>

            <KitButton
              icon-only
              size="sm"
              variant="danger"
              icon="mdi-close"
              class="flex-shrink-0 explore-exit"
              :title="t('yarj.exploration.exit', '退出探索')"
              @click="emit('exit')"
            />
          </div>

          <KitDivider class="mb-3" />

          <!-- 第二行：操作控制工具栏 -->
          <div class="d-flex align-center justify-space-between ga-3 flex-wrap explore-toolbar">
            <!-- 左侧：粒度选择器、自定义目标站数与视距聚焦 -->
            <div class="d-flex align-center ga-2 flex-wrap explore-tools">
              <div class="d-flex align-center ga-1 granularity-stepper">
                <span v-if="!compact" class="text-caption on-surface-variant mr-1"
                  >{{ t('yarj.exploration.granularity', '粒度') }}:</span
                >
                <KitButton
                  icon-only
                  size="sm"
                  variant="ghost"
                  icon="mdi-chevron-left"
                  :disabled="currentGranularityIndex <= 0"
                  @click="emit('cycle-granularity', -1)"
                />
                <div class="explore-menu-wrap" @click.stop>
                  <KitButton
                    variant="tonal"
                    class="font-weight-medium"
                    @click="toggleGranularityMenu"
                  >
                    {{
                      customStageCount != null
                        ? `${customStageCount} 站 (自定义)`
                        : t(
                            GRANULARITY_PRESETS[explorationGranularity]?.nameKey,
                            GRANULARITY_PRESETS[explorationGranularity]?.defaultName
                          ).split(' ')[0] || '标准'
                    }}
                    <v-icon size="14" class="ml-1">mdi-menu-down</v-icon>
                  </KitButton>
                  <div v-if="granularityMenuOpen" class="explore-menu-pop kit-popover">
                    <button
                      v-for="preset in Object.values(GRANULARITY_PRESETS)"
                      :key="preset.id"
                      type="button"
                      class="explore-menu-item"
                      :class="{
                        active: customStageCount == null && explorationGranularity === preset.id
                      }"
                      @click="selectGranularity(preset.id)"
                    >
                      {{ t(preset.nameKey, preset.defaultName) }}
                    </button>
                    <KitDivider class="my-1" />
                    <button type="button" class="explore-menu-item" @click="openCustomTargetCount">
                      <v-icon size="15" class="mr-1">mdi-map-marker-distance</v-icon>
                      {{ t('yarj.exploration.customCountBtn', '自定义总站数...') }}
                    </button>
                  </div>
                </div>
                <KitButton
                  icon-only
                  size="sm"
                  variant="ghost"
                  icon="mdi-chevron-right"
                  :disabled="currentGranularityIndex >= GRANULARITY_LIST.length - 1"
                  @click="emit('cycle-granularity', 1)"
                />
              </div>

              <!-- 跳转至指定站点按钮（窄屏只留图标） -->
              <KitButton
                v-if="compact"
                icon-only
                size="sm"
                variant="tonal"
                icon="mdi-ray-start-arrow"
                :title="t('yarj.exploration.jumpBtnTitle', '跳转站点')"
                @click="jumpMenuOpen = true"
              />
              <KitButton
                v-else
                variant="tonal"
                icon="mdi-ray-start-arrow"
                class="font-weight-medium"
                :title="
                  t('yarj.exploration.jumpHint', '输入站点编号直接跳转 (1 ~ {total})').replace(
                    '{total}',
                    String(journeyData.stages.length)
                  )
                "
                @click="jumpMenuOpen = true"
              >
                {{ t('yarj.exploration.jumpBtnTitle', '跳转站点') }}
              </KitButton>

              <!-- 视距聚焦与远距离淡化控制 -->
              <div class="explore-menu-wrap" @click.stop>
                <KitButton
                  icon-only
                  size="sm"
                  :variant="journeyFocusRange > 0 ? 'primary' : 'tonal'"
                  icon="mdi-eye-circle-outline"
                  :title="
                    t('yarj.exploration.focusHint', '聚焦视距：远距离站点与航线自动淡化/隐藏')
                  "
                  @click="toggleFocusRangeMenu"
                />
                <div v-if="focusRangeMenuOpen" class="explore-menu-pop kit-popover">
                  <button
                    v-for="item in [
                      { value: 3, label: t('yarj.exploration.focus3', '前后 3 站 (紧凑聚焦)') },
                      { value: 5, label: t('yarj.exploration.focus5', '前后 5 站 (推荐标准)') },
                      { value: 8, label: t('yarj.exploration.focus8', '前后 8 站 (开阔视野)') },
                      { value: 0, label: t('yarj.exploration.focusAll', '全部显示 (全局透视)') }
                    ]"
                    :key="item.value"
                    type="button"
                    class="explore-menu-item"
                    :class="{ active: journeyFocusRange === item.value }"
                    @click="selectFocusRange(item.value)"
                  >
                    {{ item.label }}
                  </button>
                </div>
              </div>
            </div>

            <!-- 右侧：本站照片 + 巡航播放控制 -->
            <div class="d-flex align-center ga-2 flex-wrap explore-playback">
              <div v-if="currentStage?.photos.length && compact" class="explore-photos-btn-wrap">
                <KitButton
                  icon-only
                  size="sm"
                  variant="tonal"
                  icon="mdi-image-multiple-outline"
                  :title="t('yarj.exploration.viewPhotos', '本站照片')"
                  @click="emit('open-photo-drawer', currentStage.photos, currentStage.center)"
                />
                <span class="explore-photos-badge">{{ currentStage.photos.length }}</span>
              </div>
              <KitButton
                v-else-if="currentStage?.photos.length"
                variant="tonal"
                icon="mdi-image-multiple-outline"
                @click="emit('open-photo-drawer', currentStage.photos, currentStage.center)"
              >
                {{ t('yarj.exploration.viewPhotos', '本站照片') }} ({{
                  currentStage.photos.length
                }})
              </KitButton>

              <KitButton
                icon-only
                size="sm"
                variant="tonal"
                icon="mdi-skip-previous"
                :disabled="currentStageIndex <= 0"
                @click="emit('prev-stage')"
              />

              <KitButton
                :variant="isPlaying ? 'secondary' : 'primary'"
                class="explore-play"
                :icon="isPlaying ? 'mdi-pause' : 'mdi-play'"
                @click="emit('toggle-play')"
              >
                {{
                  isPlaying
                    ? t('yarj.exploration.pause', '暂停')
                    : t('yarj.exploration.play', '自动巡航')
                }}
              </KitButton>

              <KitButton
                icon-only
                size="sm"
                variant="tonal"
                icon="mdi-skip-next"
                :disabled="currentStageIndex >= journeyData.stages.length - 1"
                @click="emit('next-stage')"
              />
            </div>
          </div>
        </div>
      </div>
    </Transition>

    <!-- 站点跳转弹窗 -->
    <KitModal
      v-if="journeyData?.stages.length"
      v-model="jumpMenuOpen"
      :title="
        t('yarj.exploration.jumpTitle', '跳转至指定站点 (1 ~ {total})').replace(
          '{total}',
          String(journeyData.stages.length)
        )
      "
      :subtitle="
        t('yarj.exploration.jumpDesc', '直接键入目标站点编号，一键快速飞往并穿梭到该时间点。')
      "
      icon="mdi-ray-start-arrow"
      :max-width="380"
    >
      <div class="d-flex align-center ga-2 mb-3">
        <KitTextField
          v-model="jumpStageInput"
          size="sm"
          numeric
          :placeholder="String(currentStageIndex + 1)"
          class="flex-grow-1"
          @keydown.enter="handleJumpStage"
        />
        <KitButton variant="primary" @click="handleJumpStage">
          {{ t('yarj.exploration.jumpBtn', '前往') }}
        </KitButton>
      </div>
      <div class="d-flex flex-wrap ga-1">
        <KitChip size="inline" interactive tone="neutral" variant="soft" @click="jumpToStageNum(1)">
          {{ t('yarj.exploration.firstStage', '首站 (1)') }}
        </KitChip>
        <KitChip
          v-if="journeyData.stages.length >= 4"
          size="inline"
          interactive
          tone="neutral"
          variant="soft"
          @click="jumpToStageNum(Math.round(journeyData.stages.length * 0.25))"
        >
          25%
        </KitChip>
        <KitChip
          v-if="journeyData.stages.length >= 2"
          size="inline"
          interactive
          tone="neutral"
          variant="soft"
          @click="jumpToStageNum(Math.round(journeyData.stages.length * 0.5))"
        >
          50%
        </KitChip>
        <KitChip
          v-if="journeyData.stages.length >= 4"
          size="inline"
          interactive
          tone="neutral"
          variant="soft"
          @click="jumpToStageNum(Math.round(journeyData.stages.length * 0.75))"
        >
          75%
        </KitChip>
        <KitChip
          size="inline"
          interactive
          tone="neutral"
          variant="soft"
          @click="jumpToStageNum(journeyData.stages.length)"
        >
          {{
            t('yarj.exploration.lastStage', '末站 ({total})').replace(
              '{total}',
              String(journeyData.stages.length)
            )
          }}
        </KitChip>
      </div>
    </KitModal>

    <!-- 自定义目标站点数量弹窗 -->
    <KitModal
      v-if="journeyData?.stages.length"
      v-model="targetCountMenuOpen"
      :title="t('yarj.exploration.customCountTitle', '键入目标站点数量')"
      :subtitle="
        t(
          'yarj.exploration.customCountDesc',
          '设定目标站数，自动将海量照片智能聚类为指定数量的代表站点，省去过多琐碎跳转。'
        )
      "
      icon="mdi-map-marker-distance"
      :max-width="380"
    >
      <div class="d-flex align-center ga-2 mb-3">
        <KitTextField
          v-model="customTargetCountInput"
          size="sm"
          numeric
          :placeholder="String(journeyData.stages.length)"
          class="flex-grow-1"
          @keydown.enter="applyCustomTargetCount"
        />
        <KitButton variant="primary" @click="applyCustomTargetCount">
          {{ t('yarj.exploration.apply', '生成') }}
        </KitButton>
      </div>
      <div class="d-flex flex-wrap ga-1">
        <KitChip
          v-for="presetCount in [5, 8, 12, 20].filter((c) => c < explorationPhotos.length)"
          :key="presetCount"
          size="inline"
          interactive
          tone="neutral"
          variant="soft"
          @click="setTargetCount(presetCount)"
        >
          {{ presetCount }} 站
        </KitChip>
        <KitChip
          v-if="customStageCount != null"
          size="inline"
          interactive
          tone="primary"
          variant="soft"
          @click="resetToGranularity"
        >
          {{ t('yarj.exploration.resetGranularity', '恢复预设') }}
        </KitChip>
      </div>
    </KitModal>
  </div>
</template>

<style scoped>
.yarj-exploration-bar {
  position: absolute;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  /* 两侧各留出右下按钮列的宽度，居中时不压住按钮 */
  width: calc(100% - 144px);
  max-width: 860px;
  z-index: 20;
  pointer-events: none;
  transition:
    left 0.3s cubic-bezier(0.4, 0, 0.2, 1),
    transform 0.3s cubic-bezier(0.4, 0, 0.2, 1),
    width 0.3s cubic-bezier(0.4, 0, 0.2, 1),
    max-width 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.yarj-exploration-bar.has-drawer-open {
  left: 24px;
  transform: none;
  width: calc(100% - 420px - 56px);
  max-width: calc(100% - 420px - 56px);
}

.yarj-exploration-bar.is-compact,
.yarj-exploration-bar.is-compact.has-drawer-open {
  left: 8px;
  right: 8px;
  bottom: 8px;
  width: auto;
  max-width: none;
  transform: none;
}

.explore-leg {
  min-width: 0;
  flex-shrink: 1;
}

.explore-leg :deep(.kit-chip) {
  max-width: 100%;
}

.is-compact .exploration-card {
  padding: 12px 14px;
}

/* 窄屏 / 照片抽屉打开时：交通 Chip 单独一行，退出按钮留在右上角 */
.stack-leg .explore-leg {
  order: 3;
  flex-basis: 100%;
}

.stack-leg .explore-exit {
  order: 2;
}

.is-compact .explore-toolbar {
  /* 工具类上的 d-flex / align-center / flex-wrap 都是 !important */
  flex-direction: column-reverse !important;
  align-items: stretch !important;
  flex-wrap: nowrap !important;
  gap: 10px !important;
}

.is-compact .explore-tools,
.is-compact .explore-playback {
  flex-wrap: nowrap !important;
}

.is-compact .explore-tools .granularity-stepper {
  flex: 1 1 auto;
  justify-content: space-between;
}

.is-compact .explore-playback .explore-play {
  flex: 1 1 auto;
}

.explore-photos-btn-wrap {
  position: relative;
  display: inline-flex;
  margin-right: 4px;
}

.explore-photos-badge {
  position: absolute;
  top: -4px;
  right: -4px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
  font-size: 10px;
  font-weight: 700;
  line-height: 16px;
  text-align: center;
  pointer-events: none;
}

.explore-menu-wrap {
  position: relative;
}

.explore-menu-pop {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 0;
  min-width: 185px;
  padding: 6px;
  border-radius: 12px;
  border: 1px solid rgba(var(--v-theme-surface-bright), 0.25);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.35);
  display: flex;
  flex-direction: column;
  gap: 2px;
  z-index: 30;
}

.explore-menu-item {
  width: 100%;
  display: flex;
  align-items: center;
  padding: 6px 10px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}

.explore-menu-item:hover,
.explore-menu-item.active {
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
}

.exploration-card {
  pointer-events: auto;
  border: 1px solid rgba(var(--v-theme-surface-bright), 0.25);
  border-radius: 16px;
  padding: 16px 20px;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.4);
}

.granularity-stepper {
  background: rgba(var(--v-theme-surface-bright), 0.12);
  border-radius: 8px;
  padding: 2px 6px;
}

.yarj-journey-time-badge {
  position: absolute;
  /* 让出顶部菜单的下拉把手（高 24px，同样水平居中） */
  top: 34px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 20;
  pointer-events: none;
  transition:
    left 0.3s cubic-bezier(0.4, 0, 0.2, 1),
    transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.yarj-journey-time-badge.has-drawer-open {
  left: calc((100% - 420px - 16px) / 2);
  transform: translateX(-50%);
}

/* 窄屏：照片抽屉铺满整屏，HUD 不必再避让，回到正中 */
.yarj-journey-time-badge.is-compact {
  left: 50%;
}

.is-compact .time-badge-inner {
  gap: 8px;
  padding: 8px 16px;
}

.is-compact .time-display {
  font-size: 1rem;
}

.time-badge-inner {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 24px;
  border: 1.5px solid rgba(var(--v-theme-primary), 0.55);
  border-radius: 36px;
  box-shadow:
    0 12px 36px rgba(0, 0, 0, 0.55),
    0 0 28px rgba(var(--v-theme-primary), 0.22);
  user-select: none;
}

.time-display {
  font-size: 1.25rem;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.8px;
}

.time-date-text {
  color: rgb(var(--v-theme-on-surface));
  opacity: 0.95;
}

.time-clock-text {
  color: rgb(var(--v-theme-primary));
  text-shadow: 0 0 14px rgba(var(--v-theme-primary), 0.45);
}

.time-shuttle-icon {
  filter: drop-shadow(0 0 8px rgba(var(--v-theme-primary), 0.6));
}

.time-shuttle-icon.is-shuttling {
  animation: yarj-spin 1.2s linear infinite;
}

@keyframes yarj-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
