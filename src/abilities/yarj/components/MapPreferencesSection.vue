<script setup lang="ts">
defineOptions({ name: 'cockpit-yarj-preferences-section' })

import { ref, onMounted, inject } from 'vue'
import type { Ref } from 'vue'
import { translate } from '@ui/i18n'
import type { YarjConfig } from '../types'
import { DEFAULT_YARJ_CONFIG, GRANULARITY_PRESETS } from '../types'
import PhotoFilterRulesManager from './PhotoFilterRulesManager.vue'
import { useAutoSave } from '@ui/composables/autoSave'
import AutoSaveHint from '@ui/components/AutoSaveHint.vue'
import {
  KitButton,
  KitCard,
  KitChip,
  KitGrid,
  KitHint,
  KitSection,
  KitSelect,
  KitSlider,
  KitSwitch
} from '@ui/kit'

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)

const config = ref<YarjConfig>({ ...DEFAULT_YARJ_CONFIG })
const loading = ref(true)

async function loadConfig(): Promise<void> {
  loading.value = true
  try {
    const res = ((await window.cockpit.command('yarj.config', {})) as YarjConfig) ?? {}
    config.value = { ...DEFAULT_YARJ_CONFIG, ...res }
    if (!config.value.photoFilterRules) {
      config.value.photoFilterRules = []
    }
  } catch {
    config.value = { ...DEFAULT_YARJ_CONFIG }
  } finally {
    loading.value = false
  }
}

/** 每项改动都立即保存（已是「改完即保存」）；状态改用一行提示，不再每次弹 toast。 */
const prefsSave = useAutoSave(async () => {
  await window.cockpit.command('yarj.save-config', {
    patch: {
      defaultProjection: config.value.defaultProjection,
      initialViewMode: config.value.initialViewMode,
      mapLanguage: config.value.mapLanguage,
      zoomSpeed: config.value.zoomSpeed,
      doubleClickAction: config.value.doubleClickAction,
      cruiseStayDurationSec: config.value.cruiseStayDurationSec,
      flightSpeed: config.value.flightSpeed,
      defaultFocusRange: config.value.defaultFocusRange,
      autoPlayOnExplore: config.value.autoPlayOnExplore,
      autoOpenDrawerOnCruise: config.value.autoOpenDrawerOnCruise,
      exploredRadiusM: config.value.exploredRadiusM,
      exploredGranularity: config.value.exploredGranularity,
      footprintOpacity: config.value.footprintOpacity,
      showPhotosLayer: config.value.showPhotosLayer,
      showExploredLayer: config.value.showExploredLayer,
      drawerPageSize: config.value.drawerPageSize,
      timeShuttleStyle: config.value.timeShuttleStyle,
      clusterDensity: config.value.clusterDensity,
      autoScanOnStartup: config.value.autoScanOnStartup,
      gpsPriority: JSON.parse(
        JSON.stringify(config.value.gpsPriority || ['track', 'corrected', 'guess', 'db', 'exif'])
      ),
      showRoutesLayer: config.value.showRoutesLayer,
      photoFilterRules: JSON.parse(JSON.stringify(config.value.photoFilterRules || [])),
      routeSmoothing: config.value.routeSmoothing ?? true,
      routeSmoothingWindow: config.value.routeSmoothingWindow ?? 5,
      routeCameraSmoothing: config.value.routeCameraSmoothing ?? true
    }
  })
})

function savePreferences(): void {
  void prefsSave.flush()
}

function setPref<K extends keyof YarjConfig>(key: K, val: YarjConfig[K]): void {
  config.value[key] = val
  savePreferences()
}

const GPS_SOURCE_META: Record<
  string,
  { label: string; desc: string; icon: string; color: string }
> = {
  track: {
    label: '运动航线插值 (GPX Track)',
    desc: '基于运动航线时序与速度高精度插值，位置精确贴合实际骑行/跑步路径',
    icon: 'mdi-routes',
    color: 'primary'
  },
  corrected: {
    label: '时空异常纠正 (Drift Corrected)',
    desc: '基于时序合理性与巡航速度算法纠正后的无漂移真实坐标',
    icon: 'mdi-auto-fix',
    color: 'success'
  },
  guess: {
    label: '智能邻近推算 (Smart Guess)',
    desc: '基于相邻照片的时间与距离智能推测的中点估计位置',
    icon: 'mdi-compass-outline',
    color: 'amber'
  },
  db: {
    label: '数据库固化坐标 (Database)',
    desc: '用户在地图上手工拖拽指定或正式保存/固化的坐标',
    icon: 'mdi-database',
    color: 'info'
  },
  exif: {
    label: '照片原始定位 (EXIF GPS)',
    desc: '拍摄设备/手机相机直接写入照片文件的原始经纬度',
    icon: 'mdi-crosshairs-gps',
    color: 'default'
  }
}

function moveGpsPriority(index: number, dir: -1 | 1): void {
  if (!config.value.gpsPriority) {
    config.value.gpsPriority = ['track', 'corrected', 'guess', 'db', 'exif']
  }
  const target = index + dir
  if (target < 0 || target >= config.value.gpsPriority.length) return
  const item = config.value.gpsPriority[index]
  config.value.gpsPriority[index] = config.value.gpsPriority[target]
  config.value.gpsPriority[target] = item
  savePreferences()
}

function resetGpsPriority(): void {
  config.value.gpsPriority = ['track', 'corrected', 'guess', 'db', 'exif']
  savePreferences()
}

function resetToDefaults(): void {
  config.value = {
    ...config.value,
    defaultProjection: DEFAULT_YARJ_CONFIG.defaultProjection,
    initialViewMode: DEFAULT_YARJ_CONFIG.initialViewMode,
    mapLanguage: DEFAULT_YARJ_CONFIG.mapLanguage,
    zoomSpeed: DEFAULT_YARJ_CONFIG.zoomSpeed,
    doubleClickAction: DEFAULT_YARJ_CONFIG.doubleClickAction,
    cruiseStayDurationSec: DEFAULT_YARJ_CONFIG.cruiseStayDurationSec,
    flightSpeed: DEFAULT_YARJ_CONFIG.flightSpeed,
    defaultFocusRange: DEFAULT_YARJ_CONFIG.defaultFocusRange,
    autoPlayOnExplore: DEFAULT_YARJ_CONFIG.autoPlayOnExplore,
    autoOpenDrawerOnCruise: DEFAULT_YARJ_CONFIG.autoOpenDrawerOnCruise,
    exploredRadiusM: DEFAULT_YARJ_CONFIG.exploredRadiusM,
    exploredGranularity: DEFAULT_YARJ_CONFIG.exploredGranularity,
    footprintOpacity: DEFAULT_YARJ_CONFIG.footprintOpacity,
    showPhotosLayer: DEFAULT_YARJ_CONFIG.showPhotosLayer,
    showExploredLayer: DEFAULT_YARJ_CONFIG.showExploredLayer,
    drawerPageSize: DEFAULT_YARJ_CONFIG.drawerPageSize,
    timeShuttleStyle: DEFAULT_YARJ_CONFIG.timeShuttleStyle,
    clusterDensity: DEFAULT_YARJ_CONFIG.clusterDensity,
    autoScanOnStartup: DEFAULT_YARJ_CONFIG.autoScanOnStartup,
    routeSmoothing: DEFAULT_YARJ_CONFIG.routeSmoothing,
    routeSmoothingWindow: DEFAULT_YARJ_CONFIG.routeSmoothingWindow,
    routeCameraSmoothing: DEFAULT_YARJ_CONFIG.routeCameraSmoothing
  }
  savePreferences()
}

onMounted(() => {
  loadConfig()
})
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <div v-if="loading" class="d-flex align-center justify-center py-12">
      <v-progress-circular indeterminate color="primary" />
    </div>

    <template v-else>
      <!-- 1. 地图与视图交互偏好 -->
      <KitSection
        variant="card"
        :title="t('yarj.prefs.viewTitle', '地图与视图交互偏好')"
        :hint="t('yarj.prefs.viewDesc', '设置默认投影模式、初始缩放聚焦规则与地图操作手感')"
        class="card-fill"
      >
        <KitGrid :min-col="240">
          <KitSelect
            :model-value="config.defaultProjection"
            :items="[
              {
                title: t('yarj.prefs.projRemember', '记忆上次退出状态 (推荐)'),
                value: 'remember'
              },
              { title: t('yarj.prefs.projGlobe', '3D 地球仪 (Globe)'), value: 'globe' },
              {
                title: t('yarj.prefs.projMercator', '2D 平面地图 (Mercator)'),
                value: 'mercator'
              }
            ]"
            size="sm"
            :label="t('yarj.prefs.defaultProjection', '默认投影模式')"
            @update:model-value="
              setPref(
                'defaultProjection',
                ($event as YarjConfig['defaultProjection']) || 'remember'
              )
            "
          />
          <KitSelect
            :model-value="config.initialViewMode"
            :items="[
              {
                title: t('yarj.prefs.viewFitAll', '自动全景聚焦全部照片 (默认)'),
                value: 'fit-all'
              },
              {
                title: t('yarj.prefs.viewRemember', '恢复上次浏览的中心位置与层级'),
                value: 'remember'
              }
            ]"
            size="sm"
            :label="t('yarj.prefs.initialViewMode', '启动视角聚焦规则')"
            @update:model-value="
              setPref('initialViewMode', ($event as YarjConfig['initialViewMode']) || 'fit-all')
            "
          />
          <KitSelect
            :model-value="config.mapLanguage"
            :items="[
              { title: t('yarj.prefs.langAuto', '自动跟随系统语言 (默认)'), value: 'auto' },
              { title: '简体中文 (zh-CN)', value: 'zh-CN' },
              { title: '繁體中文 (zh-TW)', value: 'zh-TW' },
              { title: 'English (en)', value: 'en' },
              {
                title: t('yarj.prefs.langLocal', '当地原生语言 (Local Native)'),
                value: 'local'
              }
            ]"
            size="sm"
            :label="t('yarj.prefs.mapLanguage', '地名注记语言偏好')"
            @update:model-value="
              setPref('mapLanguage', ($event as YarjConfig['mapLanguage']) || 'auto')
            "
          />
          <KitSelect
            :model-value="config.doubleClickAction"
            :items="[
              {
                title: t('yarj.prefs.doubleClickZoom', '平滑放大并居中点击处 (默认)'),
                value: 'zoom-in'
              },
              { title: t('yarj.prefs.doubleClickNone', '无操作 (防止误触)'), value: 'none' }
            ]"
            size="sm"
            :label="t('yarj.prefs.doubleClickAction', '双击地图行为')"
            @update:model-value="
              setPref('doubleClickAction', ($event as YarjConfig['doubleClickAction']) || 'zoom-in')
            "
          />
        </KitGrid>
        <div class="mt-3">
          <div class="d-flex align-center justify-space-between mb-1">
            <span class="text-caption font-weight-medium on-surface-variant">
              {{ t('yarj.prefs.zoomSpeed', '滚轮缩放灵敏度') }}
            </span>
            <span class="text-caption font-mono on-surface-variant">
              {{ (config.zoomSpeed ?? 1.0).toFixed(1) }}x
            </span>
          </div>
          <KitSlider
            v-model="config.zoomSpeed"
            size="sm"
            :min="0.5"
            :max="2.0"
            :step="0.1"
            thumb-label
            @end="savePreferences"
          />
        </div>
      </KitSection>

      <!-- 2. 旅途漫游与时空穿梭偏好 -->
      <KitSection
        variant="card"
        :title="t('yarj.prefs.journeyTitle', '旅途漫游与时空穿梭')"
        :hint="t('yarj.prefs.journeyDesc', '调整自动巡航漫游速度、相机飞行跃迁节奏与视距聚焦')"
        class="card-fill"
      >
        <KitGrid :min-col="240">
          <KitSelect
            :model-value="config.flightSpeed"
            :items="[
              { title: t('yarj.prefs.speedSmooth', '标准平滑 (1.5s，推荐)'), value: 'smooth' },
              {
                title: t('yarj.prefs.speedCinematic', '舒缓电影感 (2.5s)'),
                value: 'cinematic'
              },
              { title: t('yarj.prefs.speedBrisk', '疾速跃迁 (0.8s)'), value: 'brisk' },
              { title: t('yarj.prefs.speedInstant', '瞬间直达 (0s 无过渡)'), value: 'instant' }
            ]"
            size="sm"
            :label="t('yarj.prefs.flightSpeed', '相机飞行跃迁节奏')"
            @update:model-value="
              setPref('flightSpeed', ($event as YarjConfig['flightSpeed']) || 'smooth')
            "
          />
          <KitSelect
            :model-value="config.defaultFocusRange"
            :items="[
              { title: t('yarj.exploration.focus3', '前后 3 站 (紧凑聚焦)'), value: 'focus3' },
              { title: t('yarj.exploration.focus5', '前后 5 站 (推荐标准)'), value: 'focus5' },
              { title: t('yarj.exploration.focus8', '前后 8 站 (开阔视野)'), value: 'focus8' },
              { title: t('yarj.exploration.focusAll', '全部显示 (全局透视)'), value: 'all' }
            ]"
            size="sm"
            :label="t('yarj.prefs.defaultFocusRange', '漫游默认聚焦视距')"
            @update:model-value="
              setPref('defaultFocusRange', ($event as YarjConfig['defaultFocusRange']) || 'focus5')
            "
          />
        </KitGrid>
        <div class="mt-3">
          <div class="d-flex align-center justify-space-between mb-1">
            <span class="text-caption font-weight-medium on-surface-variant">
              {{ t('yarj.prefs.cruiseStayDuration', '自动巡航单站驻留时间') }}
            </span>
            <span class="text-caption font-mono on-surface-variant">
              {{ (config.cruiseStayDurationSec ?? 2.2).toFixed(1) }}s
            </span>
          </div>
          <KitSlider
            v-model="config.cruiseStayDurationSec"
            size="sm"
            :min="1.0"
            :max="6.0"
            :step="0.2"
            thumb-label
            @end="savePreferences"
          />
        </div>
        <KitGrid :min-col="240" class="mt-3">
          <KitSwitch
            v-model="config.autoPlayOnExplore"
            size="sm"
            :label="t('yarj.prefs.autoPlayOnExplore', '开启探索漫游时自动播放巡航')"
            @update:model-value="savePreferences"
          />
          <KitSwitch
            v-model="config.autoOpenDrawerOnCruise"
            size="sm"
            :label="t('yarj.prefs.autoOpenDrawerOnCruise', '巡航漫游时自动展开本站照片抽屉')"
            @update:model-value="savePreferences"
          />
        </KitGrid>
      </KitSection>

      <!-- 3. 战争迷雾与足迹渲染偏好 -->
      <KitSection
        variant="card"
        :title="t('yarj.prefs.footprintTitle', '战争迷雾与足迹渲染')"
        :hint="t('yarj.prefs.footprintDesc', '配置足迹探索半径、布尔融合粒度与多边形色彩通透度')"
        class="card-fill"
      >
        <KitGrid :min-col="240">
          <KitSelect
            :model-value="config.exploredGranularity"
            :items="
              Object.values(GRANULARITY_PRESETS).map((p) => ({
                title: t(p.nameKey, p.defaultName),
                value: p.id
              }))
            "
            size="sm"
            :label="t('yarj.prefs.defaultGranularity', '默认时空聚合粒度')"
            @update:model-value="
              setPref('exploredGranularity', $event as YarjConfig['exploredGranularity'])
            "
          />
          <div>
            <div class="d-flex align-center justify-space-between mb-1">
              <span class="text-caption font-weight-medium on-surface-variant">
                {{ t('yarj.prefs.exploredRadius', '默认探索足迹半径') }}
              </span>
              <span class="text-caption font-mono on-surface-variant">
                {{ config.exploredRadiusM ?? 60 }} m
              </span>
            </div>
            <KitSlider
              v-model="config.exploredRadiusM"
              size="sm"
              :min="30"
              :max="300"
              :step="5"
              thumb-label
              @end="savePreferences"
            />
          </div>
        </KitGrid>
        <div class="mt-3">
          <div class="d-flex align-center justify-space-between mb-1">
            <span class="text-caption font-weight-medium on-surface-variant">
              {{ t('yarj.prefs.footprintOpacity', '探索多边形填充不透明度') }}
            </span>
            <span class="text-caption font-mono on-surface-variant">
              {{ Math.round((config.footprintOpacity ?? 0.52) * 100) }}%
            </span>
          </div>
          <KitSlider
            v-model="config.footprintOpacity"
            size="sm"
            :min="0.2"
            :max="0.9"
            :step="0.02"
            thumb-label
            @end="savePreferences"
          />
        </div>
        <KitGrid :min-col="240" class="mt-3">
          <KitSwitch
            v-model="config.showPhotosLayer"
            size="sm"
            :label="t('yarj.layers.photos', '照片标记点图层默认显示')"
            @update:model-value="savePreferences"
          />
          <KitSwitch
            v-model="config.showExploredLayer"
            size="sm"
            :label="t('yarj.layers.explored', '探索区域图层默认显示')"
            @update:model-value="savePreferences"
          />
        </KitGrid>
      </KitSection>

      <!-- 4. 界面与性能调优偏好 -->
      <KitSection
        variant="card"
        :title="t('yarj.prefs.perfTitle', '界面与性能调优')"
        :hint="t('yarj.prefs.perfDesc', '配置列表流式滑动加载窗口、HUD 胶囊风格与点位聚合密度')"
        class="card-fill"
      >
        <KitGrid :min-col="240">
          <KitSelect
            :model-value="config.drawerPageSize"
            :items="[
              { title: t('yarj.prefs.pageSize20', '20 张 (极致流畅)'), value: 20 },
              { title: t('yarj.prefs.pageSize30', '30 张 (推荐平衡)'), value: 30 },
              { title: t('yarj.prefs.pageSize50', '50 张 (宽屏开阔)'), value: 50 },
              { title: t('yarj.prefs.pageSize100', '100 张 (大屏极速)'), value: 100 }
            ]"
            size="sm"
            :label="t('yarj.prefs.drawerPageSize', '照片侧栏抽屉每次滑动加载数量')"
            @update:model-value="setPref('drawerPageSize', Number($event) || 30)"
          />
          <KitSelect
            :model-value="config.timeShuttleStyle"
            :items="[
              {
                title: t('yarj.prefs.shuttleProminent', '醒目高光霓虹 HUD (推荐)'),
                value: 'prominent'
              },
              {
                title: t('yarj.prefs.shuttleMinimal', '极简纯净半透 (Minimal)'),
                value: 'minimal'
              }
            ]"
            size="sm"
            :label="t('yarj.prefs.timeShuttleStyle', '顶部时空穿梭 HUD 风格')"
            @update:model-value="
              setPref('timeShuttleStyle', ($event as YarjConfig['timeShuttleStyle']) || 'prominent')
            "
          />
          <KitSelect
            :model-value="config.clusterDensity"
            :items="[
              { title: t('yarj.prefs.clusterTight', '密集聚合 (半径 35px)'), value: 'tight' },
              {
                title: t('yarj.prefs.clusterStandard', '标准聚合 (半径 50px，推荐)'),
                value: 'standard'
              },
              { title: t('yarj.prefs.clusterLoose', '稀疏聚合 (半径 70px)'), value: 'loose' }
            ]"
            size="sm"
            :label="t('yarj.prefs.clusterDensity', '照片打点聚合密度')"
            @update:model-value="
              setPref('clusterDensity', ($event as YarjConfig['clusterDensity']) || 'standard')
            "
          />
          <div class="d-flex align-center">
            <KitSwitch
              v-model="config.autoScanOnStartup"
              size="sm"
              :label="t('yarj.prefs.autoScanOnStartup', '启动时在后台静默增量扫描新照片')"
              @update:model-value="savePreferences"
            />
          </div>
        </KitGrid>
      </KitSection>

      <!-- 5. 航线回放与轨迹平滑 -->
      <KitSection
        variant="card"
        :title="t('yarj.prefs.routeSmoothingTitle', '航线回放与轨迹平滑')"
        :hint="
          t(
            'yarj.prefs.routeSmoothingDesc',
            '过滤 GPS 记录微观锯齿与邻点左右跳动，结合云台防抖阻尼，消除航线播放时的小范围画面抖动与卡顿感'
          )
        "
        class="card-fill"
      >
        <KitGrid :min-col="240">
          <KitSwitch
            v-model="config.routeSmoothing"
            size="sm"
            :label="t('yarj.prefs.routeSmoothing', '启用航线轨迹平滑滤波 (去除 GPS 高频抖动)')"
            @update:model-value="savePreferences"
          />
          <KitSwitch
            v-model="config.routeCameraSmoothing"
            size="sm"
            :label="t('yarj.prefs.routeCameraSmoothing', '启用镜头跟随平滑缓冲 (云台级防抖阻尼)')"
            @update:model-value="savePreferences"
          />
        </KitGrid>
        <div v-if="config.routeSmoothing !== false" class="mt-3">
          <div class="d-flex align-center justify-space-between mb-1">
            <span class="text-caption font-weight-medium on-surface-variant">
              {{ t('yarj.prefs.smoothingWindow', '轨迹平滑窗口强度') }}
            </span>
            <span class="text-caption font-mono on-surface-variant">
              {{ config.routeSmoothingWindow ?? 5 }}
              {{ t('yarj.prefs.smoothingWindowUnit', '点 (高斯核邻近采样)') }}
            </span>
          </div>
          <KitSlider
            v-model="config.routeSmoothingWindow"
            size="sm"
            :min="3"
            :max="15"
            :step="2"
            thumb-label
            @end="savePreferences"
          />
        </div>
      </KitSection>

      <!-- 6. 地图照片高级筛选器 -->
      <PhotoFilterRulesManager v-model="config.photoFilterRules" @change="savePreferences" />

      <!-- 7. GPS 坐标生效优先级排序 -->
      <KitSection
        variant="card"
        icon="mdi-format-list-numbered"
        :title="t('yarj.prefs.gpsPriorityTitle', 'GPS 坐标生效优先级')"
        class="card-fill"
      >
        <template #actions>
          <KitButton size="sm" variant="ghost" icon="mdi-restore" @click="resetGpsPriority">
            {{ t('yarj.prefs.restoreDefaultPriority', '恢复默认顺序') }}
          </KitButton>
        </template>
        <KitHint class="mb-4">
          {{
            t(
              'yarj.prefs.gpsPriorityDesc',
              '当单张照片同时存在多种来源的地理信息时，系统按照下列排序自上而下选用首个有效坐标：'
            )
          }}
        </KitHint>

        <div class="d-flex flex-column ga-2">
          <KitCard
            v-for="(src, idx) in config.gpsPriority || [
              'track',
              'corrected',
              'guess',
              'db',
              'exif'
            ]"
            :key="src"
            variant="outlined"
            padding="sm"
          >
            <div class="d-flex align-center justify-space-between">
              <div class="d-flex align-center ga-3 flex-grow-1 min-width-0">
                <KitChip size="inline" :tone="idx === 0 ? 'primary' : 'neutral'">
                  优先级 {{ idx + 1 }}
                </KitChip>
                <v-icon
                  :icon="GPS_SOURCE_META[src]?.icon ?? 'mdi-map-marker'"
                  :color="GPS_SOURCE_META[src]?.color"
                />
                <div class="min-width-0">
                  <div class="text-body-2 font-weight-medium">
                    {{ GPS_SOURCE_META[src]?.label ?? src }}
                  </div>
                  <div class="text-caption text-medium-emphasis text-truncate">
                    {{ GPS_SOURCE_META[src]?.desc ?? '' }}
                  </div>
                </div>
              </div>

              <div class="d-flex align-center ga-1 ml-2 flex-shrink-0">
                <KitButton
                  icon-only
                  icon="mdi-arrow-up"
                  size="sm"
                  variant="ghost"
                  :disabled="idx === 0"
                  title="上移"
                  @click="moveGpsPriority(idx, -1)"
                />
                <KitButton
                  icon-only
                  icon="mdi-arrow-down"
                  size="sm"
                  variant="ghost"
                  :disabled="idx === (config.gpsPriority?.length ?? 5) - 1"
                  title="下移"
                  @click="moveGpsPriority(idx, 1)"
                />
              </div>
            </div>
          </KitCard>
        </div>
      </KitSection>

      <!-- 底部重置与状态 -->
      <div class="d-flex align-center justify-space-between pt-1">
        <KitButton variant="danger" icon="mdi-restore" @click="resetToDefaults">
          {{ t('yarj.prefs.resetDefaults', '恢复全部偏好默认值') }}
        </KitButton>

        <AutoSaveHint :status="prefsSave.status.value" :error="prefsSave.error.value" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.filter-chip,
.filter-type-chip {
  padding-block: 4px;
  min-height: 24px;
}
</style>
