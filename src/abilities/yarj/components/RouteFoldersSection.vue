<script setup lang="ts">
defineOptions({ name: 'cockpit-yarj-route-folders' })

import { ref, onMounted, onUnmounted, inject } from 'vue'
import type { Ref } from 'vue'
import { translate } from '@ui/i18n'
import type { GalleryRoot, Route, YarjConfig } from '../types'
import { KitButton, KitChip, KitDivider, KitHint, KitSection, KitTextField } from '@ui/kit'

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)

const routeRoots = ref<GalleryRoot[]>([])
const routeCount = ref(0)
const searching = ref('')
const loading = ref(true)
const snackbar = ref(false)
const snackbarText = ref('')
let snackTimer: ReturnType<typeof setTimeout> | null = null

function showMsg(text: string): void {
  if (snackTimer) clearTimeout(snackTimer)
  snackbarText.value = text
  snackbar.value = true
  snackTimer = setTimeout(() => {
    snackbar.value = false
    snackTimer = null
  }, 2500)
}

onUnmounted(() => {
  if (snackTimer) clearTimeout(snackTimer)
})

async function refresh(): Promise<void> {
  loading.value = true
  try {
    const cfg = (await window.cockpit.command('yarj.config')) as YarjConfig
    routeRoots.value = cfg.routeRoots ?? []
    // 只要条数：yarj.routes 会把每条轨迹的完整 GeoJSON 一起传过来，航线多时打开设置页会卡
    const r = (await window.cockpit.command('yarj.route-count')) as { count?: number } | null
    routeCount.value = r?.count ?? 0
  } catch {
    /* ignore */
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  refresh()
})

async function addRoot(): Promise<void> {
  const p = searching.value.trim()
  if (!p) return
  const cfg = (await window.cockpit.command('yarj.add-route-root', { path: p })) as YarjConfig
  routeRoots.value = cfg.routeRoots ?? []
  searching.value = ''
  showMsg('成功添加航线目录')
}

async function removeRoot(p: string): Promise<void> {
  const cfg = (await window.cockpit.command('yarj.remove-route-root', { path: p })) as YarjConfig
  routeRoots.value = cfg.routeRoots ?? []
  showMsg('已移除航线目录')
}

async function moveRoot(p: string, dir: -1 | 1): Promise<void> {
  const cfg = (await window.cockpit.command('yarj.move-route-root', {
    path: p,
    dir: dir === -1 ? 'up' : 'down'
  })) as YarjConfig
  routeRoots.value = cfg.routeRoots ?? []
}

async function pickDirectory(): Promise<void> {
  const path = await window.cockpit.pickFile({
    title: t('yarj.routes.selectDir', '选择运动航线目录'),
    directory: true
  })
  if (!path) return
  searching.value = path
}

async function importSingleFile(): Promise<void> {
  const path = await window.cockpit.pickFile({
    title: '选择 GPX / KML 轨迹文件',
    directory: false,
    filters: [{ name: 'GPS Track (*.gpx, *.kml)', extensions: ['gpx', 'kml'] }]
  })
  if (!path) return
  try {
    const res = (await window.cockpit.command('yarj.import-route-file', { path })) as {
      ok: boolean
      route?: Route
      error?: string
    }
    if (res.ok && res.route) {
      showMsg(`成功导入轨迹：${res.route.name}`)
      await refresh()
    } else {
      showMsg(`导入失败：${res.error || '未知错误'}`)
    }
  } catch (err) {
    showMsg(`导入失败：${String(err)}`)
  }
}

async function scanRoutes(): Promise<void> {
  try {
    await window.cockpit.btJob('yarj.scan-routes', {})
    showMsg('已在后台启动航线目录扫描')
  } catch (err) {
    showMsg(`启动扫描失败: ${String(err)}`)
  }
}

defineExpose({
  toMarkdown: (): string => {
    const title = '运动航线目录'
    if (!routeRoots.value.length) return `${title}: 未配置`
    return `${title}:\n  ${routeRoots.value.map((r) => `- ${r.path}`).join('\n  ')}\n已入库航线数: ${routeCount.value}`
  }
})
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <KitSection variant="card" :title="t('label.航线目录', '航线目录')" class="card-fill">
      <template #actions>
        <KitChip v-if="routeCount > 0" size="inline" tone="primary">
          已入库 {{ routeCount }} 条轨迹
        </KitChip>
      </template>
      <KitHint class="mb-3">
        {{
          t(
            'desc.航线目录',
            '扫描器从这些目录收集 GPX / KML 运动航线文件，绘制专属荧光路线图层并支持照片时序贴合。'
          )
        }}
      </KitHint>

      <div v-if="routeRoots.length > 0" class="d-flex flex-column ga-2 rules-list">
        <div v-for="(r, i) in routeRoots" :key="r.path" class="d-flex align-center ga-2 flex-wrap">
          <KitTextField
            :model-value="r.path"
            size="sm"
            :label="t('yarj.gallery.row', '目录 {n}').replace('{n}', String(i + 1))"
            readonly
            class="flex-grow-1 rule-input"
          />
          <div class="d-flex ga-1">
            <KitButton
              icon-only
              size="sm"
              variant="ghost"
              icon="mdi-arrow-up"
              :disabled="i === 0"
              :title="t('yarj.gallery.moveUp', '上移')"
              @click="moveRoot(r.path, -1)"
            />
            <KitButton
              icon-only
              size="sm"
              variant="ghost"
              icon="mdi-arrow-down"
              :disabled="i === routeRoots.length - 1"
              :title="t('yarj.gallery.moveDown', '下移')"
              @click="moveRoot(r.path, 1)"
            />
            <KitButton
              icon-only
              size="sm"
              variant="ghost"
              icon="mdi-close"
              :title="t('yarj.gallery.remove', '移除该目录')"
              @click="removeRoot(r.path)"
            />
          </div>
        </div>
      </div>
      <div v-else class="text-caption on-surface-variant d-flex align-center ga-2 rules-empty">
        <span>{{ t('yarj.gallery.unconfigured', '未配置') }}</span>
      </div>

      <!-- 目录添加栏 (对齐图库目录 UI 规范) -->
      <div class="d-flex align-center ga-2 mt-2 flex-wrap">
        <KitTextField
          v-model="searching"
          size="sm"
          :placeholder="t('yarj.gallery.selectDir', '选择目录')"
          class="flex-grow-1 rule-input"
          @keydown.enter="addRoot"
        >
          <template #append>
            <KitButton
              icon-only
              variant="ghost"
              size="sm"
              icon="mdi-folder-open"
              :title="t('yarj.gallery.selectDir', '选择目录')"
              @click="pickDirectory"
            />
          </template>
        </KitTextField>
        <KitButton variant="tonal" @click="addRoot">
          {{ t('yarj.gallery.add', '添加') }}
        </KitButton>
      </div>

      <!-- 快捷动作区 -->
      <KitDivider class="my-4" />
      <div class="d-flex flex-wrap align-center justify-space-between ga-2">
        <div class="d-flex flex-wrap ga-2">
          <KitButton variant="tonal" icon="mdi-radar" @click="scanRoutes"> 扫描全部目录 </KitButton>
          <KitButton variant="secondary" icon="mdi-file-import" @click="importSingleFile">
            导入单个 GPX 文件
          </KitButton>
        </div>
        <KitButton icon-only variant="ghost" icon="mdi-refresh" title="刷新" @click="refresh" />
      </div>
    </KitSection>

    <Teleport to="body">
      <div v-if="snackbar" class="yarj-toast kit-surface">
        {{ snackbarText }}
      </div>
    </Teleport>
  </div>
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
  min-width: 160px;
}
.card-fill {
  width: 100%;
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
</style>
