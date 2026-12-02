<script setup lang="ts">
defineOptions({ name: 'cockpit-yarj-map-sources' })

import { ref, computed, onMounted, onUnmounted, inject } from 'vue'
import { useAutoSave } from '@ui/composables/autoSave'
import AutoSaveHint from '@ui/components/AutoSaveHint.vue'
import type { Ref } from 'vue'
import { translate } from '@ui/i18n'
import type { TileCacheStats, ProviderItem } from '../types'
import {
  KitAlert,
  KitButton,
  KitChip,
  KitHint,
  KitProgress,
  KitSection,
  KitSelect,
  KitSwitch,
  KitTextField
} from '@ui/kit'

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)

interface MapFileInfo {
  id: string
  path: string
  defaultZoom: number
  enabled: boolean
  minzoom?: number
  maxzoom?: number
  format?: string
  tileCount?: number
  error?: string
}

const activeId = ref('google-hybrid')
const providers = ref<ProviderItem[]>([])
const maps = ref<MapFileInfo[]>([])
const googleKey = ref('')
const showGoogleKey = ref(false)
const tiandituKey = ref('')
const customUrl = ref('')
const mapLanguage = ref('auto')
const enableCache = ref(true)
const maxCacheMb = ref<number>(1024)
const cacheStats = ref<TileCacheStats | null>(null)

const CACHE_QUOTA_OPTIONS = computed(() => [
  { title: t('yarj.cache.quota500Mb', '500 MB'), value: 500 },
  { title: t('yarj.cache.quota1Gb', '1 GB (默认)'), value: 1024 },
  { title: t('yarj.cache.quota2Gb', '2 GB'), value: 2048 },
  { title: t('yarj.cache.quota5Gb', '5 GB'), value: 5120 },
  { title: t('yarj.cache.quota10Gb', '10 GB'), value: 10240 },
  { title: t('yarj.cache.quotaUnlimited', '无限制 (不自动清理)'), value: 0 }
])

const LANGUAGE_OPTIONS = computed(() => [
  { title: t('yarj.settings.langAuto', '跟随 Cockpit 界面语言 (自动)'), value: 'auto' },
  { title: t('yarj.settings.langZhCn', '简体中文 (zh-CN)'), value: 'zh-CN' },
  { title: t('yarj.settings.langZhTw', '繁体中文 (zh-TW)'), value: 'zh-TW' },
  { title: t('yarj.settings.langEn', '英语 (English)'), value: 'en' },
  { title: t('yarj.settings.langJa', '日语 (日本語)'), value: 'ja' },
  { title: t('yarj.settings.langKo', '韩语 (한국어)'), value: 'ko' },
  { title: t('yarj.settings.langLocal', '当地原生语言 (无指定)'), value: 'local' }
])

const snackOpen = ref(false)
const snackText = ref('')
const snackColor = ref<'success' | 'error' | 'info'>('success')
let snackTimer: ReturnType<typeof setTimeout> | null = null

function showSnack(text: string, color: 'success' | 'error' | 'info' = 'success'): void {
  if (snackTimer) clearTimeout(snackTimer)
  snackText.value = text
  snackColor.value = color
  snackOpen.value = true
  snackTimer = setTimeout(() => {
    snackOpen.value = false
    snackTimer = null
  }, 3000)
}

onUnmounted(() => {
  if (snackTimer) clearTimeout(snackTimer)
})

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`
}

async function refresh(): Promise<void> {
  const cfg = (await window.cockpit.command('yarj.config')) as {
    activeProviderId?: string
    googleApiKey?: string
    tiandituApiKey?: string
    customUrlTemplate?: string
    enableTileCache?: boolean
    maxTileCacheMb?: number
    mapLanguage?: string
  }
  activeId.value = cfg.activeProviderId || 'google-hybrid'
  googleKey.value = cfg.googleApiKey ?? ''
  tiandituKey.value = cfg.tiandituApiKey ?? ''
  customUrl.value = cfg.customUrlTemplate ?? ''
  enableCache.value = cfg.enableTileCache !== false
  maxCacheMb.value = typeof cfg.maxTileCacheMb === 'number' ? cfg.maxTileCacheMb : 1024
  mapLanguage.value = cfg.mapLanguage ?? 'auto'
  await refreshDerived()
}

/** 只刷新由配置派生的列表（图源可用性 / 地图文件 / 缓存），不回填输入框——自动保存时用户可能还在打字。 */
async function refreshDerived(): Promise<void> {
  const pRes = (await window.cockpit.command('yarj.providers')) as {
    activeId: string
    providers: ProviderItem[]
  }
  if (pRes?.providers) {
    providers.value = pRes.providers
    if (pRes.activeId) activeId.value = pRes.activeId
  }

  maps.value = ((await window.cockpit.command('yarj.maps')) as MapFileInfo[]) ?? []
  // 缓存统计第一次要遍历整个缓存目录，不挡住上面的列表
  void refreshCacheStats()
}

async function refreshCacheStats(): Promise<void> {
  cacheStats.value = (await window.cockpit.command('yarj.cache-stats')) as TileCacheStats
}

onMounted(refresh)

async function onProviderChange(newId: string): Promise<void> {
  activeId.value = newId
  await window.cockpit.command('yarj.set-active-provider', { id: newId })
  showSnack(t('yarj.providers.switched', '已切换当前地图图源'))
}

async function onLanguageChange(newLang: string): Promise<void> {
  mapLanguage.value = newLang
  await window.cockpit.command('yarj.save-config', {
    patch: {
      mapLanguage: newLang
    }
  })
  showSnack(t('yarj.settings.langSaved', '地图语言已更新'))
  await refresh()
}

async function onCacheQuotaChange(quota: number): Promise<void> {
  maxCacheMb.value = quota
  await window.cockpit.command('yarj.save-config', {
    patch: {
      maxTileCacheMb: quota
    }
  })
  showSnack(t('yarj.cache.quotaSaved', '缓存上限配额已更新'))
  await refresh()
}

/** 密钥 / 模版 / 缓存开关：改完即保存（输入停顿后自动保存，开关立即保存），与 AIDJ 设置一致。 */
const keysSave = useAutoSave(async () => {
  await window.cockpit.command('yarj.save-config', {
    patch: {
      googleApiKey: googleKey.value.trim(),
      tiandituApiKey: tiandituKey.value.trim(),
      customUrlTemplate: customUrl.value.trim(),
      enableTileCache: enableCache.value,
      maxTileCacheMb: maxCacheMb.value,
      mapLanguage: mapLanguage.value
    }
  })
  await refreshDerived()
})

function saveKeys(): void {
  void keysSave.flush()
}

function getProviderName(id: string): string {
  const p = providers.value.find((x) => x.id === id)
  return p ? p.name : id
}

async function handleClearCache(): Promise<void> {
  await window.cockpit.command('yarj.clear-cache')
  showSnack(t('yarj.cache.cleared', '全部瓦片磁盘缓存已清空'))
  await refresh()
}

async function handleClearProviderCache(pId: string): Promise<void> {
  await window.cockpit.command('yarj.clear-cache', { id: pId })
  showSnack(
    t('yarj.cache.clearedCurrent', '已清空 {name} 缓存').replace('{name}', getProviderName(pId))
  )
  await refresh()
}

async function addMap(): Promise<void> {
  const path = await window.cockpit.pickFile({
    title: t('yarj.maps.selectFile', '选择 MBTiles 文件'),
    filters: [{ name: 'MBTiles', extensions: ['mbtiles'] }]
  })
  if (!path) return
  const r = (await window.cockpit.command('yarj.add-map', { path })) as {
    ok?: boolean
    error?: string
    maps?: MapFileInfo[]
  }
  if (!r?.ok) {
    showSnack(r?.error ?? t('yarj.maps.invalid', '文件无效或已添加'), 'error')
    return
  }
  maps.value = r.maps ?? []
  await refresh()
}

async function removeMap(m: MapFileInfo): Promise<void> {
  const cfg = (await window.cockpit.command('yarj.remove-map', { id: m.id })) as {
    maps?: MapFileInfo[]
  }
  maps.value = cfg.maps ?? []
  await refresh()
}

async function setZoom(m: MapFileInfo, delta: -1 | 1): Promise<void> {
  const min = m.minzoom ?? 0
  const max = m.maxzoom ?? 14
  const next = Math.min(max, Math.max(min, (m.defaultZoom ?? min) + delta))
  if (next === m.defaultZoom) return
  const cfg = (await window.cockpit.command('yarj.set-map-zoom', {
    id: m.id,
    zoom: next
  })) as { maps?: MapFileInfo[] }
  maps.value = cfg.maps ?? []
}

defineExpose({
  toMarkdown: (): string => {
    const title = t('yarj.settings.mapsTitle', '地图图源与配置')
    return `${title}:\n  当前图源: ${activeId.value}\n  MBTiles 数量: ${maps.value.length}`
  }
})
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <!-- 图源选择 -->
    <KitSection
      variant="card"
      :title="t('yarj.settings.sourceTitle', '当前地图图源')"
      :hint="
        t(
          'yarj.settings.sourceDesc',
          '选择应用主界面使用的底图服务，支持谷歌地图、CartoDB 极简相册风、ArcGIS 高清卫星图等。'
        )
      "
      class="card-fill"
    >
      <v-select
        v-model="activeId"
        :items="providers"
        item-title="name"
        item-value="id"
        variant="outlined"
        density="comfortable"
        hide-details
        class="max-w-lg mb-4"
        :menu-props="{ contentClass: 'kit-popover' }"
        @update:model-value="onProviderChange"
      >
        <template #item="{ props: itemProps, item }">
          <v-list-item v-bind="itemProps">
            <template #append>
              <div class="d-flex align-center ga-1">
                <KitChip v-if="item.raw.coordSystem === 'gcj02'" size="inline" tone="warning">
                  GCJ-02
                </KitChip>
                <KitChip
                  size="inline"
                  :tone="
                    item.raw.category === 'google'
                      ? 'primary'
                      : item.raw.category === 'google-official' ||
                          item.raw.category === 'amap' ||
                          item.raw.category === 'tencent'
                        ? 'warning'
                        : 'neutral'
                  "
                >
                  {{
                    item.raw.category === 'google-official'
                      ? 'TILES API'
                      : item.raw.category.toUpperCase()
                  }}
                </KitChip>
              </div>
            </template>
          </v-list-item>
        </template>
      </v-select>

      <KitAlert
        v-if="providers.find((p) => p.id === activeId)?.coordSystem === 'gcj02'"
        tone="warning"
        icon="mdi-alert-circle-outline"
        class="max-w-lg mb-4 text-caption"
      >
        {{
          t(
            'yarj.providers.gcj02Alert',
            '当前图源使用高德/腾讯火星坐标系 (GCJ-02)，带有国内非线性加密偏移（约数百米）。在此图源下拾取或微调的照片 GPS 坐标已带有此偏移，主要用于与国内底图路网对齐，在国际标准 WGS-84 地图（如谷歌卫星/OSM）中可能略有偏差。'
          )
        }}
      </KitAlert>

      <KitSelect
        :model-value="mapLanguage"
        :items="LANGUAGE_OPTIONS"
        size="sm"
        :label="t('yarj.settings.mapLangTitle', '地图注记语言')"
        class="max-w-lg"
        @update:model-value="onLanguageChange(String($event ?? 'auto'))"
      />
      <KitHint class="mt-1">
        {{
          t(
            'yarj.settings.mapLangHint',
            '支持跟随 Cockpit 软件语言或指定语言；语言独立缓存，切换无需重复下载。'
          )
        }}
      </KitHint>
    </KitSection>

    <!-- 密钥与模版配置 -->
    <KitSection
      variant="card"
      :title="t('yarj.settings.keysTitle', 'API 密钥与在线模版')"
      class="card-fill"
    >
      <div class="d-flex flex-column ga-3">
        <div>
          <KitTextField
            v-model="googleKey"
            size="sm"
            :label="t('yarj.settings.googleKey', 'Google Maps API Key')"
            :type="showGoogleKey ? 'text' : 'password'"
            placeholder="AIzaSy..."
            class="max-w-lg"
            @update:model-value="keysSave.schedule"
            @change="saveKeys"
          >
            <template #append>
              <KitButton
                icon-only
                size="sm"
                variant="ghost"
                :icon="showGoogleKey ? 'mdi-eye-off' : 'mdi-eye'"
                @click="showGoogleKey = !showGoogleKey"
              />
            </template>
          </KitTextField>
          <KitHint class="mt-1">
            {{
              t(
                'yarj.settings.googleKeyHint',
                '用于 Google 卫星图、混合图、街道图与地形图（每月享 100,000 次免费瓦片请求）。'
              )
            }}
          </KitHint>
        </div>

        <KitTextField
          v-model="tiandituKey"
          size="sm"
          :label="t('yarj.settings.tiandituKey', '天地图 API Key (Token)')"
          type="password"
          placeholder="天地图服务密钥"
          class="max-w-lg"
          @update:model-value="keysSave.schedule"
          @change="saveKeys"
        />

        <div>
          <KitTextField
            v-model="customUrl"
            size="sm"
            :label="t('yarj.settings.customUrl', '自定义 XYZ 瓦片 URL 模版')"
            placeholder="https://{s}.domain.com/{z}/{x}/{y}.png"
            class="max-w-lg"
            @update:model-value="keysSave.schedule"
            @change="saveKeys"
          />
          <KitHint class="mt-1">
            {{
              t(
                'yarj.settings.customUrlHint',
                '支持占位符: {z}, {x}, {y}, {-y}, {s}, {r}, {apiKey}'
              )
            }}
          </KitHint>
        </div>

        <AutoSaveHint :status="keysSave.status.value" :error="keysSave.error.value" />
      </div>
    </KitSection>

    <!-- 瓦片本地磁盘缓存 -->
    <KitSection
      variant="card"
      :title="t('yarj.settings.cacheTitle', '瓦片本地磁盘缓存')"
      :hint="
        t(
          'yarj.settings.cacheDesc',
          '自动缓存浏览过的在线地图切片至本地磁盘，实现离线浏览并 100% 避免重复消耗 API 免费配额。'
        )
      "
      class="card-fill"
    >
      <div class="d-flex align-center justify-space-between flex-wrap ga-3 mb-3">
        <div class="d-flex align-center ga-3">
          <KitSwitch
            v-model="enableCache"
            size="sm"
            :label="t('yarj.settings.enableCache', '启用磁盘缓存')"
            @update:model-value="saveKeys"
          />
          <KitChip size="inline" tone="primary">
            {{ t('yarj.cache.total', '总缓存') }}: {{ formatBytes(cacheStats?.totalBytes ?? 0) }} ·
            {{ cacheStats?.tileCount ?? 0 }}
            {{ t('yarj.maps.tiles', '瓦片') }}
          </KitChip>
        </div>
        <KitButton
          variant="danger"
          size="sm"
          icon="mdi-trash-can-outline"
          :disabled="!cacheStats?.tileCount"
          @click="handleClearCache"
        >
          {{ t('yarj.settings.clearAllCacheBtn', '清空全部缓存') }}
        </KitButton>
      </div>

      <!-- 缓存上限配额配置与占用条 -->
      <div class="d-flex flex-column ga-2 mb-4 pa-3 rounded bg-surface-subtle">
        <div class="d-flex align-center justify-space-between flex-wrap ga-2">
          <span class="text-caption font-weight-medium">{{
            t('yarj.cache.quotaLabel', '缓存上限配额（超额自动按 LRU 淘汰旧瓦片）')
          }}</span>
          <span class="text-caption on-surface-variant">
            {{ formatBytes(cacheStats?.totalBytes ?? 0) }} /
            {{
              maxCacheMb > 0
                ? formatBytes(maxCacheMb * 1024 * 1024)
                : t('yarj.cache.unlimited', '无限制')
            }}
          </span>
        </div>

        <KitProgress
          v-if="maxCacheMb > 0"
          :value="
            Math.min(
              100,
              Math.round(((cacheStats?.totalBytes ?? 0) / (maxCacheMb * 1024 * 1024)) * 100)
            )
          "
          :tone="
            (cacheStats?.totalBytes ?? 0) / (maxCacheMb * 1024 * 1024) > 0.9 ? 'warning' : 'primary'
          "
          :height="6"
        />

        <KitSelect
          :model-value="maxCacheMb"
          :items="CACHE_QUOTA_OPTIONS"
          size="sm"
          class="max-w-lg mt-1"
          @update:model-value="onCacheQuotaChange(Number($event) || 0)"
        />
      </div>

      <!-- 缓存分区明细 -->
      <div
        v-if="cacheStats && Object.keys(cacheStats.byProvider).length"
        class="cache-partitions pt-2 border-t"
      >
        <div class="text-caption font-weight-medium on-surface-variant mb-2">
          {{ t('yarj.cache.partitionsTitle', '图源缓存分区') }}
        </div>
        <div class="d-flex flex-column ga-2">
          <div
            v-for="(sub, pId) in cacheStats.byProvider"
            :key="pId"
            class="d-flex align-center justify-space-between ga-2 py-1 px-2 rounded bg-surface-subtle"
          >
            <div class="d-flex align-center ga-2 min-w-0">
              <v-icon size="16" color="primary">mdi-folder-outline</v-icon>
              <span class="text-caption font-weight-medium text-truncate">{{
                getProviderName(String(pId))
              }}</span>
              <span class="text-caption on-surface-variant"
                >({{ formatBytes(sub.bytes) }} · {{ sub.count }} 瓦片)</span
              >
            </div>
            <KitButton
              icon-only
              size="sm"
              variant="ghost"
              icon="mdi-delete-outline"
              :title="t('yarj.cache.clearThis', '清空该图源缓存')"
              @click="handleClearProviderCache(String(pId))"
            />
          </div>
        </div>
      </div>
    </KitSection>

    <!-- 本地 MBTiles 文件管理 -->
    <KitSection
      variant="card"
      :title="t('yarj.maps.title', '离线 MBTiles 地图')"
      :hint="t('yarj.maps.desc', '可添加离线 MBTiles 文件作为备选本地图源。')"
      class="card-fill"
    >
      <div v-if="!maps.length" class="text-caption on-surface-variant py-2">
        {{ t('yarj.maps.unconfigured', '未添加本地 MBTiles 文件') }}
      </div>

      <div v-else class="maps-table mb-3">
        <div
          class="table-head text-caption font-weight-medium on-surface-variant d-flex align-center"
        >
          <span class="col-zoom">{{ t('yarj.maps.zoomRangeHead', '可用级别') }}</span>
          <span class="col-file flex-grow-1">{{ t('yarj.maps.fileHead', '文件') }}</span>
          <span class="col-default-zoom">{{ t('yarj.maps.defaultZoomHead', '默认缩放') }}</span>
          <span class="col-actions"></span>
        </div>

        <div v-for="m in maps" :key="m.id" class="table-row d-flex align-center ga-2 py-2 border-b">
          <div class="col-zoom">
            <KitChip size="inline" :tone="m.error ? 'error' : 'primary'">
              {{
                m.error ? t('yarj.maps.error', '读取失败') : `${m.minzoom ?? 0}–${m.maxzoom ?? 14}`
              }}
            </KitChip>
          </div>

          <div class="col-file flex-grow-1 min-w-0">
            <div class="text-body-2 text-truncate" :title="m.path">{{ m.path }}</div>
          </div>

          <div class="col-default-zoom d-flex align-center ga-1">
            <KitButton
              icon-only
              size="sm"
              variant="ghost"
              icon="mdi-minus"
              :disabled="!m.enabled || (m.defaultZoom ?? 0) <= (m.minzoom ?? 0)"
              @click="setZoom(m, -1)"
            />
            <span class="zoom-value text-caption font-weight-medium">{{ m.defaultZoom }}</span>
            <KitButton
              icon-only
              size="sm"
              variant="ghost"
              icon="mdi-plus"
              :disabled="!m.enabled || (m.defaultZoom ?? 0) >= (m.maxzoom ?? 14)"
              @click="setZoom(m, 1)"
            />
          </div>

          <div class="col-actions">
            <KitButton
              icon-only
              size="sm"
              variant="ghost"
              icon="mdi-delete-outline"
              :title="t('yarj.maps.remove', '移除该地图')"
              @click="removeMap(m)"
            />
          </div>
        </div>
      </div>

      <div class="d-flex align-center ga-2">
        <KitButton variant="tonal" icon="mdi-plus" @click="addMap">
          {{ t('yarj.maps.add', '添加 MBTiles 文件') }}
        </KitButton>
      </div>
    </KitSection>

    <Teleport to="body">
      <div v-if="snackOpen" class="yarj-toast kit-surface" :data-tone="snackColor">
        {{ snackText }}
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.card-fill {
  background: rgba(var(--v-theme-surface), 0.6);
  border: 1px solid rgba(var(--v-theme-surface-bright), 0.15);
}

.max-w-lg {
  max-width: 520px;
}

.maps-table {
  border-radius: 6px;
}

.col-zoom {
  width: 90px;
  flex-shrink: 0;
}

.col-default-zoom {
  width: 110px;
  flex-shrink: 0;
  justify-content: center;
}

.zoom-value {
  min-width: 20px;
  text-align: center;
}

.col-actions {
  width: 44px;
  flex-shrink: 0;
  display: flex;
  justify-content: flex-end;
}

.border-b {
  border-bottom: 1px solid rgba(var(--v-theme-surface-bright), 0.12);
}

.border-t {
  border-top: 1px solid rgba(var(--v-theme-surface-bright), 0.12);
}

.bg-surface-subtle {
  background: rgba(var(--v-theme-surface-bright), 0.08);
}

.yarj-toast {
  position: fixed;
  top: 20px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 9500;
  padding: 8px 16px;
  border-radius: 999px;
  font-size: 0.875rem;
  font-weight: 500;
  box-shadow: var(--kit-shadow-md);
}
.yarj-toast[data-tone='error'] {
  color: rgb(var(--v-theme-error));
}
</style>
