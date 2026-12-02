<script setup lang="ts">
defineOptions({ name: 'cockpit-yarj-maps' })

import { ref, onMounted, onUnmounted, inject } from 'vue'
import type { Ref } from 'vue'
import { translate } from '@ui/i18n'
import { KitButton, KitChip, KitHint, KitSection, KitTextField } from '@ui/kit'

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

const maps = ref<MapFileInfo[]>([])
const snackOpen = ref(false)
const snackText = ref('')
const snackColor = ref<'error' | 'info' | 'success'>('error')
let snackTimer: ReturnType<typeof setTimeout> | null = null

function showSnack(text: string, color: 'error' | 'info' | 'success' = 'error'): void {
  if (snackTimer) clearTimeout(snackTimer)
  snackText.value = text
  snackColor.value = color
  snackOpen.value = true
  snackTimer = setTimeout(() => {
    snackOpen.value = false
    snackTimer = null
  }, 3500)
}

onUnmounted(() => {
  if (snackTimer) clearTimeout(snackTimer)
})

async function refresh(): Promise<void> {
  maps.value = ((await window.cockpit.command('yarj.maps')) as MapFileInfo[]) ?? []
}

onMounted(refresh)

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
    showSnack(r?.error ?? t('yarj.maps.invalid', '文件无效或已添加'))
    return
  }
  maps.value = r.maps ?? []
}

async function removeMap(m: MapFileInfo): Promise<void> {
  const cfg = (await window.cockpit.command('yarj.remove-map', { id: m.id })) as {
    maps?: MapFileInfo[]
  }
  maps.value = cfg.maps ?? []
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
    const title = t('yarj.maps.title', '地图文件')
    if (!maps.value.length) return `${title}: ${t('yarj.maps.unconfigured', '未配置地图文件')}`
    return `${title}:\n  ${maps.value
      .map((m) => `- ${m.path} (zoom ${m.defaultZoom})`)
      .join('\n  ')}`
  }
})
</script>

<template>
  <KitSection variant="card" :title="t('yarj.maps.title', '地图文件')" class="card-fill">
    <KitHint class="mb-3">
      {{
        t(
          'yarj.maps.desc',
          '添加 MBTiles 地图文件（如 GlobalMap_ADM0_2.mbtiles），「缩放级别」决定打开时的默认缩放。'
        )
      }}
    </KitHint>

    <div v-if="maps.length > 0" class="d-flex flex-column ga-2 rules-list">
      <div v-for="(m, i) in maps" :key="m.id" class="d-flex align-center ga-2 flex-wrap map-row">
        <!-- Zoom 范围 -->
        <KitChip
          size="inline"
          class="zoom-chip"
          :title="
            t('yarj.maps.zoomRange', '缩放范围 {min}–{max}')
              .replace('{min}', String(m.minzoom ?? '?'))
              .replace('{max}', String(m.maxzoom ?? '?'))
          "
        >
          {{ m.minzoom ?? '?' }}–{{ m.maxzoom ?? '?' }}
        </KitChip>

        <!-- File -->
        <KitTextField
          :model-value="m.path"
          size="sm"
          :label="t('yarj.maps.row', '地图 {n}').replace('{n}', String(i + 1))"
          readonly
          class="flex-grow-1 rule-input"
        >
          <template #append>
            <KitButton
              v-if="m.error"
              icon-only
              variant="ghost"
              size="sm"
              icon="mdi-alert-circle-outline"
              :title="m.error"
            />
            <KitButton
              v-else
              icon-only
              variant="ghost"
              size="sm"
              icon="mdi-information-outline"
              :title="t('yarj.maps.info', '地图信息')"
              @click="
                showSnack(
                  `${m.path} — ${t('yarj.maps.format', '格式')}: ${m.format ?? '?'} · ${t('yarj.maps.tiles', '瓦片数')}: ${m.tileCount ?? '?'}`,
                  'info'
                )
              "
            />
          </template>
        </KitTextField>

        <!-- ZoomLevel −/+ 步进 -->
        <div class="d-flex align-center ga-1 zoom-stepper">
          <KitButton
            icon-only
            size="sm"
            variant="ghost"
            icon="mdi-minus"
            :disabled="(m.defaultZoom ?? m.minzoom ?? 0) <= (m.minzoom ?? 0)"
            :title="t('yarj.map.zoomOut', '缩小')"
            @click="setZoom(m, -1)"
          />
          <span class="zoom-value" :title="t('yarj.maps.zoomLevel', '缩放级别')">
            {{ m.defaultZoom ?? m.minzoom ?? 0 }}
          </span>
          <KitButton
            icon-only
            size="sm"
            variant="ghost"
            icon="mdi-plus"
            :disabled="(m.defaultZoom ?? m.minzoom ?? 0) >= (m.maxzoom ?? 14)"
            :title="t('yarj.map.zoomIn', '放大')"
            @click="setZoom(m, 1)"
          />
        </div>

        <KitButton
          icon-only
          size="sm"
          variant="ghost"
          icon="mdi-close"
          :title="t('yarj.maps.remove', '移除该地图')"
          @click="removeMap(m)"
        />
      </div>
    </div>
    <div v-else class="text-caption on-surface-variant d-flex align-center ga-2 rules-empty">
      <span>{{ t('yarj.maps.unconfigured', '未配置地图文件') }}</span>
    </div>

    <div class="d-flex align-center ga-2 mt-2 flex-wrap">
      <KitButton variant="tonal" icon="mdi-map-plus" @click="addMap">
        {{ t('yarj.maps.add', '添加地图文件') }}
      </KitButton>
    </div>

    <Teleport to="body">
      <div v-if="snackOpen" class="yarj-toast kit-surface" :data-tone="snackColor">
        {{ snackText }}
      </div>
    </Teleport>
  </KitSection>
</template>

<style scoped>
.rules-list {
  overflow-y: auto;
  padding: 10px 6px 8px 2px;
}
.rules-empty {
  min-height: 44px;
}
.rule-input {
  min-width: 200px;
}
.zoom-chip {
  padding-block: 4px;
  min-height: 24px;
  font-variant-numeric: tabular-nums;
}
.zoom-stepper {
  min-width: 96px;
}
.zoom-value {
  min-width: 28px;
  text-align: center;
  font-size: 0.95rem;
  font-variant-numeric: tabular-nums;
}
.map-row {
  padding-block: 2px;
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
