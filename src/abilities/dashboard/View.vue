<script setup lang="ts">
defineOptions({ name: 'cockpit-dashboard' })

import {
  ref,
  shallowRef,
  computed,
  inject,
  onMounted,
  onActivated,
  onBeforeUnmount,
  nextTick
} from 'vue'
import type { Ref } from 'vue'
import { GridStack } from 'gridstack'
import type { GridStackNode, GridItemHTMLElement } from 'gridstack'
import 'gridstack/dist/gridstack.min.css'
import type { SystemStats } from './types'
import { DASHBOARD_LAYOUT_VERSION } from './types'
import { fmtBytes, fmtUptime } from '@ui/composables/format'
import LoadingBar from '@ui/components/LoadingBar.vue'
import { translate, translateTemplate } from '@ui/i18n'
import {
  KitButton,
  KitCaption,
  KitCard,
  KitChip,
  KitCircleStat,
  KitDivider,
  KitModal,
  KitPage,
  KitProgress,
  KitProse,
  KitToolbar
} from '@ui/kit'

const stats = shallowRef<SystemStats | null>(null)
const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const pm = ref<0 | 1 | null>(null)
const pmBusy = ref(false)
const pmConfirm = ref(false)
const firstLoaded = ref(false)
const loading = ref(false)
const error = ref('')
const gridEl = ref<HTMLElement | null>(null)
const locked = ref(false)
/** 窄屏（手机 / 窄窗口）：卡片改为单列自然高度堆叠，不挂 gridstack（拖拽排版只在宽屏有意义）。 */
const NARROW_MAX = 640
const rootEl = ref<HTMLElement | null>(null)
const narrow = ref(false)
let rootObserver: ResizeObserver | null = null

let grid: GridStack | null = null
let timer: ReturnType<typeof setInterval> | null = null

/** Manual / first load (drives the shared loading bar + skeleton). */
async function refresh(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [s, p] = await Promise.all([
      window.cockpit.stats(),
      window.cockpit.readPm().catch(() => null)
    ])
    stats.value = s
    pm.value = p as 0 | 1 | null
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    loading.value = false
    firstLoaded.value = true
  }
}

/** Silent background poll — no loading bar flicker. */
async function poll(): Promise<void> {
  try {
    stats.value = await window.cockpit.stats()
  } catch {
    // keep last snapshot
  }
}

/** Toggle NVIDIA PM via confirm dialog (ported from the old hardware page). */
async function doTogglePm(): Promise<void> {
  pmConfirm.value = false
  pmBusy.value = true
  try {
    const v = await window.cockpit.togglePm()
    if (v !== null) pm.value = v
    else error.value = translate(uiLang.value, 'dashboard.pmToggleFailed')
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    pmBusy.value = false
  }
}

/** Read persisted layout via the CLI-first dashboard.get-layout command. */
async function loadSavedLayout(): Promise<GridStackNode[] | null> {
  try {
    const res = (await window.cockpit.command('dashboard.get-layout')) as {
      layout?: GridStackNode[]
      version?: number | null
    }
    const layout = res?.layout
    if (!Array.isArray(layout) || layout.length === 0) return null
    // Discard layouts saved under a different grid geometry (cellHeight etc.)
    // — they were authored on a coarser grid and would render at the wrong
    // scale. Fall back to the default layout; it gets re-saved on first change.
    if (res?.version !== DASHBOARD_LAYOUT_VERSION) return null
    // Guard against corrupt/legacy layouts pushing cards off-grid.
    const valid = layout.every(
      (n) => typeof n.x === 'number' && typeof n.w === 'number' && n.x >= 0 && n.x + n.w <= 12
    )
    if (!valid) return null
    // Discard saved layout if the card set changed (e.g. a card was added or
    // removed) — otherwise gridstack load() would silently skip new cards.
    const ids = new Set(['host', 'cpu', 'mem', 'gpu', 'pm', 'disk', 'docker'])
    const savedIds = new Set(layout.map((n) => n.id))
    const sameSet = ids.size === savedIds.size && [...ids].every((id) => savedIds.has(id))
    if (!sameSet) return null
    return layout
  } catch {
    return null
  }
}

/** Restore the grid to the default (layoutCards) positions. */
async function applyDefaultLayout(): Promise<void> {
  if (!grid) return
  for (const c of cards.value) {
    const el = gridEl.value?.querySelector(`#${c.id}`)
    if (el) grid.update(el as GridItemHTMLElement, { x: c.x, y: c.y, w: c.w, h: c.h })
  }
  await window.cockpit.command('dashboard.set-layout', { layout: grid.save(false) })
}

async function initGrid(): Promise<void> {
  const el = gridEl.value
  if (!el || grid || narrow.value) return
  const g = GridStack.init(
    {
      column: 12,
      margin: 12,
      // Fine vertical grid: 48px per row (was 96) — drag/resize snaps in half
      // the previous steps, so card heights can be tuned precisely. Default
      // card h values are doubled below to keep the same pixel sizes.
      cellHeight: 48,
      animate: true,
      // float: cards stay exactly where dropped; container height grows to the
      // lowest widget's bottom (never snap-backs, never leaves stale ghosts).
      float: true
    },
    el
  )
  if (!g) return
  grid = g
  applyLock()
  const saved = await loadSavedLayout()
  if (saved) g.load(saved)
  g.on('change', () => {
    void window.cockpit.command('dashboard.set-layout', { layout: g.save(false) })
  })
}

/** Disable drag/resize so text can be selected/copied; persists to config. */
async function toggleLock(): Promise<void> {
  locked.value = !locked.value
  applyLock()
  await window.cockpit.setConfig({
    dashboard: { ...dashConfig.value, locked: locked.value }
  })
}

/** Read dashboard config (locked) from config.json. */
const dashConfig = ref<Record<string, unknown>>({})
async function loadLockConfig(): Promise<void> {
  const cfg = await window.cockpit.getConfig()
  const dash = (cfg?.dashboard as Record<string, unknown> | undefined) ?? {}
  dashConfig.value = dash
  locked.value = dash.locked === true
  applyLock()
}

function applyLock(): void {
  if (!grid) return
  if (locked.value) {
    grid.disable()
  } else {
    grid.enable()
  }
}

function onResize(): void {
  // Reflow all widgets against the current container width.
  if (!narrow.value) grid?.column(12)
}

/** 宽 ↔ 窄切换：窄屏拆掉 gridstack（保留 DOM），宽屏重新挂上并读回保存的排版。 */
async function setNarrow(next: boolean): Promise<void> {
  if (next === narrow.value) return
  if (next && grid) {
    grid.destroy(false)
    grid = null
  }
  narrow.value = next
  if (!next && firstLoaded.value) {
    await nextTick()
    await initGrid()
  }
}

function observeWidth(): void {
  const el = rootEl.value
  if (!el || typeof ResizeObserver === 'undefined') return
  rootObserver = new ResizeObserver(() => {
    const w = el.clientWidth
    if (w > 0) void setNarrow(w <= NARROW_MAX)
  })
  rootObserver.observe(el)
  if (el.clientWidth > 0) narrow.value = el.clientWidth <= NARROW_MAX
}

let unsubReset: (() => void) | null = null

onMounted(async () => {
  window.addEventListener('resize', onResize)
  // Settings → 重置排版: restore the default grid layout live.
  unsubReset = window.cockpit.on('cockpit:dashboard-reset', () => void applyDefaultLayout())
  observeWidth()
  await refresh()
  // grid init must wait until the container has a real width
  await nextTick()
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  await loadLockConfig()
  await initGrid()
  timer = setInterval(poll, 4000)
})

// Re-shown from keep-alive cache: the container was display:none while hidden,
// so reflow the grid now that it has a real width again.
onActivated(async () => {
  if (!firstLoaded.value || !grid || narrow.value) return
  await nextTick()
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  if (!narrow.value) grid?.column(12)
})

onBeforeUnmount(() => {
  unsubReset?.()
  rootObserver?.disconnect()
  window.removeEventListener('resize', onResize)
  if (timer) clearInterval(timer)
})

interface GridCard {
  id: string
  title: string
  icon: string
  w: number
  h: number
  x: number
  y: number
}

/** Greedy first-fit on a 12-column grid → two cards per row by default. */
function layoutCards(
  cards: { id: string; title: string; icon: string; w: number; h: number }[]
): GridCard[] {
  const colY = new Array(12).fill(0)
  return cards.map((c) => {
    let bestX = 0
    let bestY = Infinity
    for (let x = 0; x <= 12 - c.w; x++) {
      let y = 0
      for (let cx = x; cx < x + c.w; cx++) y = Math.max(y, colY[cx])
      if (y < bestY) {
        bestY = y
        bestX = x
      }
    }
    for (let cx = bestX; cx < bestX + c.w; cx++) colY[cx] = bestY + c.h
    return { ...c, x: bestX, y: bestY }
  })
}

const cards = computed<GridCard[]>(() => {
  const defs = [
    { id: 'host', w: 6, h: 8, title: '主机', icon: 'mdi-desktop-tower' },
    { id: 'cpu', w: 6, h: 8, title: '处理器', icon: 'mdi-chip' },
    { id: 'mem', w: 6, h: 8, title: '内存', icon: 'mdi-memory' },
    { id: 'gpu', w: 6, h: 8, title: 'GPU', icon: 'mdi-expansion-card' },
    { id: 'pm', w: 6, h: 6, title: 'NVIDIA 电源管理', icon: 'mdi-power-plug' },
    { id: 'disk', w: 6, h: 8, title: '磁盘', icon: 'mdi-harddisk' },
    { id: 'docker', w: 6, h: 8, title: '容器', icon: 'mdi-docker' }
  ]
  return layoutCards(defs)
})

const gpus = computed(() => stats.value?.gpu ?? [])
const disks = computed(() => stats.value?.disk ?? [])
const containers = computed(() => stats.value?.docker ?? [])

onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
})

/** Export the current system snapshot as markdown. */
function toMarkdown(): string {
  const s = stats.value
  const L = (key: string, fb?: string): string => translate(uiLang.value, key, fb)
  const LT = (key: string, vars: Record<string, string>, fb?: string): string =>
    translateTemplate(uiLang.value, key, vars, fb)
  const lines: string[] = [`## ${L('dashboard.heading')}`]
  if (!s) return lines.join('\n')

  lines.push(
    `- ${L('dashboard.card.host')}: ${s.hostname} · ${L('dashboard.sys')}: ${s.platform} ${s.arch}`
  )
  lines.push(
    `- ${L('dashboard.user')}: ${s.username ?? '—'} · ${L('dashboard.desktop')}: ${s.de ?? '—'}`
  )
  lines.push(`- ${L('dashboard.uptime')}: ${fmtUptime(s.uptime, uiLang.value)}`)
  if (s.packages) lines.push(`- pacman: ${s.packages.pacman} · flatpak: ${s.packages.flatpak}`)
  if (s.loadAvg)
    lines.push(`- ${L('dashboard.load')}: ${s.loadAvg.map((x) => x.toFixed(2)).join(' / ')}`)

  lines.push('', `### ${L('dashboard.card.cpu')}`)
  lines.push(`- ${s.cpu.model} · ${LT('dashboard.cores', { n: String(s.cpu.cores) })}`)
  lines.push(
    `- ${L('dashboard.mdUsage')}: ${s.cpu.usage}% · ${L('dashboard.temp')}: ${s.cpu.temp ? s.cpu.temp + '°C' : '—'}${s.cpu.freq ? ` · ${s.cpu.freq} MHz` : ''}`
  )

  lines.push('', `### ${L('dashboard.card.mem')}`)
  lines.push(`- ${s.mem.percent}% — ${fmtBytes(s.mem.used)} / ${fmtBytes(s.mem.total)}`)
  if (s.swap)
    lines.push(
      `- ${L('dashboard.swap')}: ${s.swap.percent}% — ${fmtBytes(s.swap.used)} / ${fmtBytes(s.swap.total)}`
    )

  if (s.gpu.length) {
    lines.push('', `### ${L('dashboard.card.gpu')}`)
    for (const g of s.gpu) {
      lines.push(`- **${g.name}** — ${g.temp} · ${L('dashboard.driver')}: ${g.driver}`)
      lines.push(`  - ${L('dashboard.vram')}: ${g.vram} · ${L('dashboard.gpuUtil')}: ${g.usage}`)
    }
  }

  if (s.disk.length) {
    lines.push('', `### ${L('dashboard.card.disk')}`)
    for (const d of s.disk)
      lines.push(`- \`${d.path}\` — ${d.percent}% — ${fmtBytes(d.used)} / ${fmtBytes(d.total)}`)
  }

  if (s.docker.length) {
    lines.push('', `### ${L('dashboard.card.docker')}`)
    for (const c of s.docker) lines.push(`- ${c.name} — ${c.state} (\`${c.image}\`)`)
  }
  return lines.join('\n')
}

defineExpose({ toMarkdown })
</script>

<template>
  <KitPage mode="document" max-width="none" :gutter="false">
    <div ref="rootEl">
      <KitToolbar
        :title="translate(uiLang, 'dashboard.heading')"
        :subtitle="
          stats
            ? `${stats.hostname} · ${stats.platform} · ${translateTemplate(uiLang, 'dashboard.uptimeLabel', { time: fmtUptime(stats.uptime, uiLang) })}`
            : ''
        "
      >
        <template #actions>
          <KitButton
            icon-only
            :variant="locked ? 'tonal' : 'secondary'"
            :icon="locked ? 'mdi-lock' : 'mdi-lock-open-variant-outline'"
            :title="
              locked ? translate(uiLang, 'dashboard.unlock') : translate(uiLang, 'dashboard.lock')
            "
            @click="toggleLock"
          />
          <KitButton
            variant="secondary"
            icon="mdi-refresh"
            :loading="loading && firstLoaded"
            @click="refresh"
          >
            {{ translate(uiLang, 'dashboard.refresh') }}
          </KitButton>
        </template>
      </KitToolbar>

      <LoadingBar
        :loading="loading"
        :skeleton="!firstLoaded"
        :error="error"
        skeleton-type="list-item-two-line,article"
      />

      <div
        v-if="firstLoaded"
        ref="gridEl"
        :key="narrow ? 'stack' : 'grid'"
        :class="narrow ? 'dash-stack' : 'grid-stack'"
      >
        <div
          v-for="c in cards"
          :id="c.id"
          :key="c.id"
          :gs-id="c.id"
          class="grid-stack-item"
          :gs-x="String(c.x)"
          :gs-y="String(c.y)"
          :gs-w="String(c.w)"
          :gs-h="String(c.h)"
        >
          <div class="grid-stack-item-content">
            <KitCard class="card-fill" variant="surface" padding="md">
              <template #header>
                <div class="d-flex align-center ga-2">
                  <v-icon size="18" color="primary">{{ c.icon }}</v-icon>
                  <span class="dash-card-title">{{
                    translate(uiLang, 'dashboard.card.' + c.id, c.title)
                  }}</span>
                </div>
              </template>
              <div class="stat-card-text">
                <!-- Host -->
                <template v-if="c.id === 'host'">
                  <div class="kit-title-text">{{ stats?.hostname }}</div>
                  <div class="info-grid mt-2">
                    <div class="info-cell">
                      <span class="info-label">{{ translate(uiLang, 'dashboard.sys') }}</span>
                      <span class="info-value">{{ stats?.platform }}</span>
                    </div>
                    <div class="info-cell">
                      <span class="info-label">{{ translate(uiLang, 'dashboard.arch') }}</span>
                      <span class="info-value">{{ stats?.arch }}</span>
                    </div>
                    <div class="info-cell">
                      <span class="info-label">{{ translate(uiLang, 'dashboard.user') }}</span>
                      <span class="info-value">{{ stats?.username ?? '—' }}</span>
                    </div>
                    <div class="info-cell">
                      <span class="info-label">{{ translate(uiLang, 'dashboard.desktop') }}</span>
                      <span class="info-value">{{ stats?.de ?? '—' }}</span>
                    </div>
                    <div class="info-cell">
                      <span class="info-label">Shell</span>
                      <span class="info-value text-truncate">{{ stats?.shell ?? '—' }}</span>
                    </div>
                    <div class="info-cell">
                      <span class="info-label">{{ translate(uiLang, 'dashboard.uptime') }}</span>
                      <span class="info-value">{{ fmtUptime(stats?.uptime ?? 0, uiLang) }}</span>
                    </div>
                  </div>
                  <KitDivider class="my-2" />
                  <div class="d-flex ga-2 flex-wrap">
                    <KitChip size="inline" tone="primary" icon="mdi-package-variant">
                      pacman {{ stats?.packages?.pacman ?? '—' }}
                    </KitChip>
                    <KitChip size="inline" tone="info" icon="mdi-package-variant-closed">
                      flatpak {{ stats?.packages?.flatpak ?? '—' }}
                    </KitChip>
                  </div>
                </template>

                <!-- CPU -->
                <template v-else-if="c.id === 'cpu'">
                  <div class="d-flex align-center ga-3 mb-2">
                    <KitCircleStat
                      class="flex-shrink-0"
                      :size="64"
                      :value="`${stats?.cpu.usage ?? 0}%`"
                      :progress="(stats?.cpu.usage ?? 0) / 100"
                      :value-size="0.95"
                      color="primary"
                    />
                    <div class="flex-grow-1 min-w-0">
                      <KitProse class="font-weight-medium text-truncate">
                        {{ stats?.cpu.model }}
                      </KitProse>
                      <KitCaption class="mt-1">
                        {{
                          translateTemplate(uiLang, 'dashboard.cores', {
                            n: String(stats?.cpu.cores ?? '')
                          })
                        }}
                        <span v-if="stats?.cpu.freq"> · {{ stats.cpu.freq }} MHz</span>
                      </KitCaption>
                    </div>
                  </div>
                  <KitDivider class="my-2" />
                  <div class="info-grid">
                    <div class="info-cell">
                      <span class="info-label">{{ translate(uiLang, 'dashboard.temp') }}</span>
                      <span class="info-value">
                        <v-icon
                          v-if="stats?.cpu.temp"
                          size="13"
                          :color="
                            (stats.cpu.temp ?? 0) > 80
                              ? 'error'
                              : (stats.cpu.temp ?? 0) > 60
                                ? 'warning'
                                : 'success'
                          "
                        >
                          mdi-thermometer
                        </v-icon>
                        {{ stats?.cpu.temp ? stats.cpu.temp + '°C' : '—' }}
                      </span>
                    </div>
                    <div class="info-cell">
                      <span class="info-label">{{ translate(uiLang, 'dashboard.load') }}</span>
                      <span class="info-value font-family-mono">
                        {{
                          stats?.loadAvg ? stats.loadAvg.map((l) => l.toFixed(2)).join(' / ') : '—'
                        }}
                      </span>
                    </div>
                  </div>
                </template>

                <!-- Memory -->
                <template v-else-if="c.id === 'mem'">
                  <div class="d-flex align-center justify-space-between mb-1">
                    <KitProse class="font-weight-medium">{{
                      translate(uiLang, 'dashboard.mem')
                    }}</KitProse>
                    <KitCaption class="font-family-mono">{{ stats?.mem.percent }}%</KitCaption>
                  </div>
                  <KitProgress
                    :value="stats?.mem.percent ?? 0"
                    :tone="
                      (stats?.mem.percent ?? 0) > 85
                        ? 'error'
                        : (stats?.mem.percent ?? 0) > 70
                          ? 'warning'
                          : 'primary'
                    "
                    :height="10"
                  />
                  <div class="d-flex justify-space-between mt-1">
                    <KitCaption>
                      {{ translate(uiLang, 'dashboard.used') }} {{ fmtBytes(stats?.mem.used ?? 0) }}
                    </KitCaption>
                    <KitCaption>
                      {{ translate(uiLang, 'dashboard.total') }}
                      {{ fmtBytes(stats?.mem.total ?? 0) }}
                    </KitCaption>
                  </div>
                  <KitDivider class="my-2" />
                  <div class="d-flex align-center justify-space-between mb-1">
                    <KitProse class="font-weight-medium">{{
                      translate(uiLang, 'dashboard.swap')
                    }}</KitProse>
                    <KitCaption v-if="stats?.swap" class="font-family-mono">
                      {{ stats.swap.percent }}%
                    </KitCaption>
                  </div>
                  <KitProgress
                    v-if="stats?.swap"
                    :value="stats.swap.percent"
                    :tone="stats.swap.percent > 80 ? 'error' : 'info'"
                    :height="8"
                  />
                  <div v-if="stats?.swap" class="d-flex justify-space-between mt-1">
                    <KitCaption>
                      {{ translate(uiLang, 'dashboard.used') }} {{ fmtBytes(stats.swap.used) }}
                    </KitCaption>
                    <KitCaption>
                      {{ translate(uiLang, 'dashboard.total') }} {{ fmtBytes(stats.swap.total) }}
                    </KitCaption>
                  </div>
                  <KitCaption v-else>
                    {{ translate(uiLang, 'dashboard.noSwap') }}
                  </KitCaption>
                </template>

                <!-- GPU -->
                <template v-else-if="c.id === 'gpu'">
                  <KitCaption v-if="gpus.length === 0">
                    {{ translate(uiLang, 'dashboard.noGpu') }}
                  </KitCaption>
                  <div v-for="g in gpus" :key="g.name" class="mb-3">
                    <div class="d-flex justify-space-between align-center ga-2">
                      <KitProse class="font-weight-medium text-truncate">{{ g.name }}</KitProse>
                      <KitChip
                        size="inline"
                        :tone="Number(g.temp.replace('°C', '')) > 80 ? 'error' : 'success'"
                      >
                        {{ g.temp }}
                      </KitChip>
                    </div>
                    <KitCaption class="mt-1">
                      {{ translate(uiLang, 'dashboard.driver') }} {{ g.driver }}
                    </KitCaption>
                    <KitCaption class="mt-1 d-flex ga-3 flex-wrap">
                      <span>{{ translate(uiLang, 'dashboard.vram') }} {{ g.vram }}</span>
                      <span v-if="g.fanSpeed"
                        >{{ translate(uiLang, 'dashboard.fan') }} {{ g.fanSpeed }}</span
                      >
                      <span v-if="g.power">
                        {{ translate(uiLang, 'dashboard.power') }} {{ g.power
                        }}<span v-if="g.powerLimit"> / {{ g.powerLimit }}</span>
                      </span>
                    </KitCaption>
                    <div class="mt-2">
                      <div class="d-flex justify-space-between">
                        <KitCaption>{{ translate(uiLang, 'dashboard.gpuUtil') }}</KitCaption>
                        <KitCaption class="font-family-mono">{{ g.usage }}</KitCaption>
                      </div>
                      <KitProgress
                        :value="Number(g.usage.replace('%', '')) || 0"
                        tone="primary"
                        :height="6"
                        class="mt-1"
                      />
                    </div>
                    <div v-if="g.vramPercent !== undefined" class="mt-2">
                      <div class="d-flex justify-space-between">
                        <KitCaption>{{ translate(uiLang, 'dashboard.vramUsage') }}</KitCaption>
                        <KitCaption class="font-family-mono">{{ g.vramPercent }}%</KitCaption>
                      </div>
                      <KitProgress :value="g.vramPercent" tone="info" :height="6" class="mt-1" />
                    </div>
                  </div>
                </template>

                <!-- NVIDIA PM -->
                <template v-else-if="c.id === 'pm'">
                  <div class="d-flex align-center justify-space-between ga-3">
                    <div class="flex-grow-1 min-w-0">
                      <KitProse class="text-truncate">
                        NVreg_PreserveVideoMemoryAllocations
                      </KitProse>
                      <KitCaption class="mt-1">
                        {{ translate(uiLang, 'dashboard.pmLabel') }} <code>{{ pm ?? '—' }}</code>
                        {{ translate(uiLang, 'dashboard.pmNoteSuffix') }}
                      </KitCaption>
                    </div>
                    <KitButton
                      :variant="pm === 1 ? 'tonal' : 'secondary'"
                      :loading="pmBusy"
                      @click="pmConfirm = true"
                    >
                      {{
                        pm === 1
                          ? translate(uiLang, 'dashboard.pmEnabled')
                          : translate(uiLang, 'dashboard.pmDisabled')
                      }}
                    </KitButton>
                  </div>
                </template>

                <!-- Disk -->
                <template v-else-if="c.id === 'disk'">
                  <KitCaption v-if="disks.length === 0">
                    {{ translate(uiLang, 'dashboard.noDisk') }}
                  </KitCaption>
                  <div v-for="d in disks" :key="d.path" class="mb-2">
                    <div class="d-flex justify-space-between">
                      <KitCaption class="font-family-mono">{{ d.path }}</KitCaption>
                      <KitCaption>{{ d.percent }}%</KitCaption>
                    </div>
                    <KitProgress
                      :value="d.percent"
                      :tone="d.percent > 85 ? 'error' : d.percent > 70 ? 'warning' : 'primary'"
                      :height="8"
                      class="mt-1"
                    />
                    <div class="d-flex justify-space-between mt-1">
                      <KitCaption>{{ fmtBytes(d.used) }} / {{ fmtBytes(d.total) }}</KitCaption>
                      <KitCaption>
                        {{
                          translateTemplate(uiLang, 'dashboard.availLabel', {
                            size: fmtBytes(d.free)
                          })
                        }}
                      </KitCaption>
                    </div>
                  </div>
                </template>

                <!-- Docker -->
                <template v-else-if="c.id === 'docker'">
                  <div v-if="containers.length > 0" class="d-flex ga-2 mb-2 flex-wrap">
                    <KitChip size="inline" tone="success">
                      {{ translate(uiLang, 'dashboard.running') }}
                      {{ containers.filter((ct) => ct.state === 'running').length }}
                    </KitChip>
                    <KitChip size="inline" tone="neutral">
                      {{ translate(uiLang, 'dashboard.stopped') }}
                      {{ containers.filter((ct) => ct.state !== 'running').length }}
                    </KitChip>
                    <KitChip size="inline" tone="neutral">
                      {{ translate(uiLang, 'dashboard.total') }} {{ containers.length }}
                    </KitChip>
                  </div>
                  <KitCaption v-if="containers.length === 0">
                    {{ translate(uiLang, 'dashboard.dockerEmpty') }}
                  </KitCaption>
                  <div
                    v-for="ct in containers"
                    :key="ct.id"
                    class="d-flex justify-space-between align-center ga-2 mb-1"
                  >
                    <div class="d-flex align-center ga-2 min-w-0">
                      <v-icon
                        size="16"
                        :color="ct.state === 'running' ? 'success' : 'on-surface-variant'"
                      >
                        {{ ct.state === 'running' ? 'mdi-play-circle' : 'mdi-stop-circle' }}
                      </v-icon>
                      <KitProse class="text-truncate">{{ ct.name }}</KitProse>
                    </div>
                    <KitChip size="inline" :tone="ct.state === 'running' ? 'success' : 'neutral'">
                      {{ ct.state }}
                    </KitChip>
                  </div>
                </template>
              </div>
            </KitCard>
          </div>
        </div>
      </div>

      <KitModal
        v-model="pmConfirm"
        :max-width="440"
        :title="translate(uiLang, 'dashboard.pmDialogTitle')"
      >
        <KitProse>
          <span
            v-html="
              translateTemplate(uiLang, 'dashboard.pmDialogText', {
                path: '<code>/etc/modprobe.d/nvidia-pm-override.conf</code>'
              })
            "
          ></span>
        </KitProse>
        <template #footer>
          <KitButton variant="ghost" @click="pmConfirm = false">
            {{ translate(uiLang, 'dashboard.cancel') }}
          </KitButton>
          <KitButton variant="primary" @click="doTogglePm">
            {{ translate(uiLang, 'dashboard.confirm') }}
          </KitButton>
        </template>
      </KitModal>
    </div>
  </KitPage>
</template>

<style scoped>
/* 窄屏单列：卡片按内容自然高度依次排列（gridstack 未挂载，清掉它的绝对定位残留） */
.dash-stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.dash-stack > .grid-stack-item,
.dash-stack .grid-stack-item-content {
  position: static !important;
  inset: auto !important;
  width: auto !important;
  height: auto !important;
}

.dash-card-title {
  font-size: var(--kit-text-body);
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}

.kit-title-text {
  font-size: var(--kit-text-title);
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}

.stat-card-text {
  min-width: 0;
  flex: 1;
}

.info-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px 16px;
}

.info-cell {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.info-label {
  font-size: 0.7rem;
  letter-spacing: 0.04em;
  color: rgba(var(--v-theme-on-surface-variant), 0.7);
  margin-bottom: 1px;
}

.info-value {
  font-size: 0.8125rem;
  color: rgba(var(--v-theme-on-surface));
  display: flex;
  align-items: center;
  gap: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
