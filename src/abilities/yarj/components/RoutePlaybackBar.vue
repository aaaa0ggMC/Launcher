<script setup lang="ts">
defineOptions({ name: 'cockpit-yarj-route-playback-bar' })

import { ref } from 'vue'
import { KitButton, KitChip, KitSlider, useKitSurface } from '@ui/kit'
import type { Route, RouteSplit } from '../types'
import { useYarjCompact } from '../composables/useYarjCompact'

const compact = useYarjCompact()
useKitSurface()

const props = withDefaults(
  defineProps<{
    route: Route
    isPlaying: boolean
    progress: number
    currentTimeStr: string
    elapsedDurationStr: string
    totalDurationStr: string
    currentDistKmStr: string
    totalDistKmStr: string
    currentSpeedKmh: number | null
    currentEleM: number | null
    currentHr: number | null
    speed: number
    followCamera: boolean
    otherRoutesMode?: 'hide' | 'dim' | 'show'
    showFullRoute?: boolean
    photosDrawerOpen: boolean
    currentPhotosCount: number
    splits?: RouteSplit[]
  }>(),
  {
    otherRoutesMode: 'hide',
    showFullRoute: true
  }
)

const emit = defineEmits<{
  (e: 'togglePlay'): void
  (e: 'update:progress', val: number): void
  (e: 'update:speed', val: number): void
  (e: 'update:followCamera', val: boolean): void
  (e: 'update:otherRoutesMode', val: 'hide' | 'dim' | 'show'): void
  (e: 'update:showFullRoute', val: boolean): void
  (e: 'reCenter'): void
  (e: 'togglePhotosDrawer'): void
  (e: 'jumpTime', deltaSec: number): void
  (e: 'jumpToSplit', split: RouteSplit): void
  (e: 'close'): void
}>()

const speedOptions = [1, 5, 15, 30, 60]

const splitsMenuOpen = ref(false)

function onSliderChange(v: number): void {
  emit('update:progress', v / 100)
}

function onSelectSplit(s: RouteSplit): void {
  emit('jumpToSplit', s)
  splitsMenuOpen.value = false
}

function toggleFollowCamera(): void {
  if (props.followCamera) {
    emit('update:followCamera', false)
  } else {
    emit('update:followCamera', true)
    emit('reCenter')
  }
}

function cycleOtherRoutesMode(): void {
  const next =
    props.otherRoutesMode === 'hide' ? 'dim' : props.otherRoutesMode === 'dim' ? 'show' : 'hide'
  emit('update:otherRoutesMode', next)
}
</script>

<template>
  <div
    class="yarj-route-playback-bar"
    :class="{ 'has-drawer-open': photosDrawerOpen, 'is-compact': compact }"
  >
    <div class="playback-card kit-popover d-flex flex-column ga-3">
      <!-- 1. 顶部行：航线标题、实时运动指标与右侧动作 -->
      <div class="d-flex align-center justify-space-between ga-3 flex-wrap">
        <div class="d-flex align-center ga-2 min-w-0 flex-grow-1 playback-title">
          <div class="playback-avatar flex-shrink-0">
            <v-icon size="18" color="primary">
              {{
                route.activityType === 'cycling'
                  ? 'mdi-bike'
                  : route.activityType === 'running'
                    ? 'mdi-run'
                    : route.activityType === 'walking'
                      ? 'mdi-walk'
                      : route.activityType === 'hiking'
                        ? 'mdi-hiking'
                        : 'mdi-motion-play'
              }}
            </v-icon>
          </div>

          <span class="text-subtitle-1 font-weight-bold text-truncate">{{ route.name }}</span>

          <!-- 实时速度 -->
          <KitChip
            v-if="currentSpeedKmh != null && currentSpeedKmh > 0"
            size="inline"
            tone="primary"
            variant="soft"
            class="font-mono font-weight-medium"
          >
            <v-icon size="14" class="mr-1">mdi-speedometer</v-icon>
            {{ currentSpeedKmh.toFixed(1) }} km/h
          </KitChip>

          <!-- 实时海拔 -->
          <KitChip
            v-if="currentEleM != null"
            size="inline"
            tone="neutral"
            variant="soft"
            class="font-mono font-weight-medium"
          >
            <v-icon size="14" class="mr-1">mdi-elevation-rise</v-icon>
            {{ currentEleM.toFixed(0) }} m
          </KitChip>

          <!-- 实时心率 -->
          <KitChip
            v-if="currentHr != null && currentHr > 0"
            size="inline"
            tone="error"
            variant="soft"
            class="font-mono font-weight-medium"
          >
            <v-icon size="14" class="mr-1">mdi-heart-pulse</v-icon>
            {{ currentHr }} bpm
          </KitChip>
        </div>

        <!-- 右侧动作组 -->
        <div class="d-flex align-center ga-2 flex-shrink-0 playback-actions">
          <!-- 周围时刻图片侧栏切换开关（窄屏只留图标 + 角标） -->
          <div v-if="compact" class="photos-btn-wrap">
            <KitButton
              :variant="photosDrawerOpen ? 'primary' : 'tonal'"
              icon-only
              size="sm"
              icon="mdi-camera-timer"
              title="周围时刻照片"
              @click="emit('togglePhotosDrawer')"
            />
            <span v-if="currentPhotosCount > 0" class="photos-badge">{{ currentPhotosCount }}</span>
          </div>
          <KitButton
            v-else
            :variant="photosDrawerOpen ? 'primary' : 'tonal'"
            icon="mdi-camera-timer"
            class="font-weight-medium"
            @click="emit('togglePhotosDrawer')"
          >
            周围时刻照片
            <span v-if="currentPhotosCount > 0" class="photos-inline-badge ml-1">{{
              currentPhotosCount
            }}</span>
          </KitButton>

          <!-- 视角锁定与跟随 (自动跟随 / 手动档自由视角) -->
          <KitButton
            :variant="followCamera ? 'primary' : 'tonal'"
            icon-only
            size="sm"
            :icon="followCamera ? 'mdi-crosshairs-gps' : 'mdi-pan'"
            :title="
              followCamera
                ? '当前：自动跟随（点击切换手动自由视角）'
                : '当前：手动档/自由视角（点击恢复自动跟随）'
            "
            @click="toggleFollowCamera"
          />

          <!-- 当前完整路线全貌显隐切换 -->
          <KitButton
            :variant="showFullRoute ? 'primary' : 'tonal'"
            icon-only
            size="sm"
            :icon="showFullRoute ? 'mdi-routes' : 'mdi-map-marker-path'"
            :title="
              showFullRoute
                ? '当前完整路线：已显示（点击在播放时隐藏全貌，仅随行渐进）'
                : '当前完整路线：已隐藏（点击在播放时显示路线全貌）'
            "
            @click="emit('update:showFullRoute', !showFullRoute)"
          />

          <!-- 其他航线显隐/淡化切换 -->
          <KitButton
            :variant="
              otherRoutesMode === 'hide'
                ? 'primary'
                : otherRoutesMode === 'dim'
                  ? 'secondary'
                  : 'tonal'
            "
            icon-only
            size="sm"
            :icon="
              otherRoutesMode === 'hide'
                ? 'mdi-eye-off-outline'
                : otherRoutesMode === 'dim'
                  ? 'mdi-opacity'
                  : 'mdi-eye-outline'
            "
            :title="
              otherRoutesMode === 'hide'
                ? '其他航线：已完全隐藏（点击切换为淡化显示）'
                : otherRoutesMode === 'dim'
                  ? '其他航线：已淡化显示（点击切换为正常显示）'
                  : '其他航线：正常显示（点击切换为完全隐藏）'
            "
            @click="cycleOtherRoutesMode"
          />

          <!-- 退出播放模式 -->
          <KitButton
            variant="ghost"
            icon-only
            size="sm"
            icon="mdi-close"
            title="退出行程播放"
            @click="emit('close')"
          />
        </div>
      </div>

      <!-- 2. 中部行：全幅时间轴与进度拖动条 -->
      <div class="timeline-row d-flex flex-column ga-1">
        <div class="d-flex align-center justify-space-between text-caption font-mono">
          <span class="text-primary font-weight-bold">
            {{ currentTimeStr || '起点' }}
            <span class="text-medium-emphasis ml-1">({{ elapsedDurationStr }})</span>
          </span>
          <span class="text-medium-emphasis">
            {{ currentDistKmStr }} / {{ totalDistKmStr }}
            <span class="ml-1">· 总长 {{ totalDurationStr }}</span>
          </span>
        </div>

        <div class="slider-wrap">
          <KitSlider
            :model-value="progress * 100"
            size="sm"
            :min="0"
            :max="100"
            :step="0.05"
            @update:model-value="onSliderChange"
          />
        </div>
      </div>

      <!-- 3. 底部行：线性动画播放控制 + 时间颗粒度快捷跳转 -->
      <div class="d-flex align-center justify-space-between ga-2 flex-wrap">
        <!-- 左侧：播放/暂停与微调跳转 -->
        <div class="d-flex align-center ga-2 flex-wrap">
          <KitButton
            variant="primary"
            icon-only
            :icon="isPlaying ? 'mdi-pause' : 'mdi-play'"
            @click="emit('togglePlay')"
          />

          <!-- 时间颗粒度跳转按钮组 -->
          <div class="d-flex align-center ml-1 flex-wrap" :class="compact ? 'ga-1' : 'ga-2'">
            <KitButton
              variant="tonal"
              class="font-mono"
              :class="{ 'compact-jump': compact }"
              title="后退 5 分钟"
              @click="emit('jumpTime', -300)"
            >
              -5m
            </KitButton>
            <KitButton
              variant="tonal"
              class="font-mono"
              :class="{ 'compact-jump': compact }"
              title="后退 1 分钟"
              @click="emit('jumpTime', -60)"
            >
              -1m
            </KitButton>
            <KitButton
              variant="tonal"
              class="font-mono"
              :class="{ 'compact-jump': compact }"
              title="前进 1 分钟"
              @click="emit('jumpTime', 60)"
            >
              +1m
            </KitButton>
            <KitButton
              variant="tonal"
              class="font-mono"
              :class="{ 'compact-jump': compact }"
              title="前进 5 分钟"
              @click="emit('jumpTime', 300)"
            >
              +5m
            </KitButton>
          </div>

          <!-- 分公里阶段跳转 (Splits Jump) -->
          <div v-if="splits && splits.length > 0" class="splits-menu-wrap">
            <KitButton
              v-if="compact"
              variant="tonal"
              icon-only
              size="sm"
              icon="mdi-map-marker-path"
              title="分公里里程"
              @click="splitsMenuOpen = !splitsMenuOpen"
            />
            <KitButton
              v-else
              variant="tonal"
              icon="mdi-map-marker-path"
              class="ml-1"
              @click="splitsMenuOpen = !splitsMenuOpen"
            >
              分公里里程
            </KitButton>
            <div v-if="splitsMenuOpen" class="splits-popover kit-popover pa-2 rounded-xl">
              <div class="text-caption text-medium-emphasis px-2 py-1 font-weight-bold">
                跳转至指定公里里程碑：
              </div>
              <div class="d-flex flex-column ga-1">
                <button
                  v-for="s in splits"
                  :key="s.km"
                  type="button"
                  class="splits-item"
                  @click="onSelectSplit(s)"
                >
                  <span class="d-flex align-center ga-2 font-weight-medium">
                    <v-icon size="16" color="primary">mdi-flag-checkered</v-icon>
                    <span>第 {{ s.km }} 公里</span>
                  </span>
                  <span class="text-caption font-mono text-medium-emphasis">
                    {{ s.avgSpeedKmh }} km/h
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 右侧：倍速切换选择器 -->
        <div class="d-flex align-center ga-1">
          <span v-if="!compact" class="text-caption text-medium-emphasis mr-1">播放速率：</span>
          <v-icon v-else size="16" class="text-medium-emphasis mr-1">mdi-speedometer</v-icon>
          <KitChip
            v-for="s in speedOptions"
            :key="s"
            size="inline"
            interactive
            :active="speed === s"
            :tone="speed === s ? 'primary' : 'neutral'"
            :variant="speed === s ? 'soft' : 'outline'"
            class="font-mono"
            @click="emit('update:speed', s)"
          >
            {{ s }}x
          </KitChip>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.yarj-route-playback-bar {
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

.yarj-route-playback-bar.has-drawer-open {
  left: 24px;
  transform: none;
  width: calc(100% - 380px - 48px);
  max-width: calc(100% - 380px - 48px);
}

.yarj-route-playback-bar.is-compact,
.yarj-route-playback-bar.is-compact.has-drawer-open {
  left: 8px;
  right: 8px;
  bottom: 8px;
  width: auto;
  max-width: none;
  transform: none;
}

.is-compact .playback-card {
  padding: 12px 14px;
  gap: 10px !important;
}

/* 窄屏：标题和实时指标占满第一行（指标换行），操作按钮单独一行 */
.is-compact .playback-title {
  flex-basis: 100%;
  flex-wrap: wrap;
}

.is-compact .playback-title > .text-truncate {
  flex: 1 1 0;
  min-width: 0;
}

.is-compact .playback-actions {
  flex-basis: 100%;
  justify-content: space-between;
}

.playback-card {
  pointer-events: auto;
  border: 1px solid rgba(var(--v-theme-surface-bright), 0.25);
  border-radius: 18px;
  padding: 16px 20px;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.45);
}

.playback-avatar {
  width: 32px;
  height: 32px;
  border-radius: 999px;
  background: rgba(var(--v-theme-primary), 0.14);
  display: grid;
  place-items: center;
}

.photos-btn-wrap {
  position: relative;
  display: inline-flex;
}

.photos-badge {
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

.photos-inline-badge {
  display: inline-block;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
  font-size: 11px;
  font-weight: 700;
  line-height: 18px;
  text-align: center;
}

.splits-menu-wrap {
  position: relative;
}

.splits-popover {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 0;
  min-width: 210px;
  max-height: 260px;
  overflow-y: auto;
  border: 1px solid rgba(var(--v-theme-surface-bright), 0.25);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
  z-index: 30;
}

.splits-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  cursor: pointer;
  text-align: left;
}

.splits-item:hover {
  background: rgba(var(--v-theme-primary), 0.12);
}

.compact-jump {
  min-width: 0 !important;
  padding-inline: 10px !important;
}

.slider-wrap {
  margin-top: -4px;
  margin-bottom: -6px;
}
</style>
