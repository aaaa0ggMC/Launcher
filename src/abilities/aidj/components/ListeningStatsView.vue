<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { translate, translateTemplate } from '../../../main/ui/i18n'
import { KitButton, KitEmpty, KitSelect, KitTextField, KitTitle } from '@ui/kit'

defineOptions({ name: 'cockpit-aidj-listening-stats' })

const emit = defineEmits<{ (e: 'close'): void }>()

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)
const tt = (key: string, vars: Record<string, string | number>, fallback?: string): string =>
  translateTemplate(
    uiLang.value,
    key,
    Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, String(v)])) as Record<
      string,
      string
    >,
    fallback
  )

type Gran = 'day' | 'month' | 'year'

interface HeatCell {
  label: string
  minutes: number
  /** 该格子理论最大分钟数（coverage = minutes / max） */
  max: number
}

interface Period {
  key: string
  start: number
  end: number
  label: string
  total: number
  cells: HeatCell[]
}

const DAY = 86_400_000
/** 已加载周期数上限（滑动窗口：超出即卸载远端） */
const MAX_LOADED = 96
/** 每次滚动加载的批量（一次 range 多读一点，用户查看是时间线性的） */
const BATCH = { day: 31, month: 12, year: 6 } as const

/** 粒度记忆（localStorage，下次打开恢复） */
const GRAN_KEY = 'cockpit-aidj-stats-gran'

const gran = ref<Gran>('day')
const periods = ref<Period[]>([]) // 升序：最旧在上、最新在下
const loading = ref(false)
const scrollEl = ref<HTMLElement | null>(null)
const hover = ref<{ x: number; y: number; period: string; cell: HeatCell } | null>(null)
/** 点按选中的格子：触屏没有 hover，点一下把该格详情固定到图表下方的一行。 */
const selected = ref<{ period: string; cell: HeatCell } | null>(null)
const jumpInput = ref('')
const anchorLabel = ref('')
/** 卡片 DOM 引用（key → 元素）。定位/时间起点全部用 DOM 几何，不手算排布。 */
const cardEls = new Map<string, HTMLElement>()

/** v-for 函数 ref：挂载/更新时记录卡片元素。 */
function onCardRef(el: unknown, key: string): void {
  if (el instanceof HTMLElement) cardEls.set(key, el)
}

/** 删除一批卡片的 DOM 引用（prune 卸载时清理）。 */
function dropCardEls(ps: Period[]): void {
  for (const p of ps) cardEls.delete(p.key)
}

/** 卡内方形网格规格：边 = ceil(sqrt(格子数))，24h → 5×5、一月 → 6×6、12 月 → 4×4。 */
function cardGrid(p: Period): { cols: number; size: number } {
  const cellCount = gran.value === 'day' ? 24 : gran.value === 'month' ? daysInMonth(p.start) : 12
  const n = Math.ceil(Math.sqrt(cellCount))
  return { cols: n, size: n * n }
}

/** 卡片内格子渲染数组：一维 cells 按方形网格补空位（不足部分为 null 占位）。 */
function gridCells(p: Period): (HeatCell | null)[] {
  const { size } = cardGrid(p)
  const out: (HeatCell | null)[] = p.cells.slice(0, size)
  while (out.length < size) out.push(null)
  return out
}

// ---------------------------------------------------------------------------
// 本地时区的周期数学（CSV 行是 UTC 小时起点，展示按本地日/月/年聚合）
// ---------------------------------------------------------------------------
const dayStartOf = (ts: number): number => {
  const d = new Date(ts)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}
const monthStartOf = (ts: number): number => {
  const d = new Date(ts)
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime()
}
const yearStartOf = (ts: number): number => {
  const d = new Date(ts)
  return new Date(d.getFullYear(), 0, 1).getTime()
}
const daysInMonth = (ts: number): number => {
  const d = new Date(ts)
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
}
const nextStart = (g: Gran, start: number, count: number): number => {
  const d = new Date(start)
  if (g === 'day') return start + count * DAY
  if (g === 'month') return new Date(d.getFullYear(), d.getMonth() + count, 1).getTime()
  return new Date(d.getFullYear() + count, 0, 1).getTime()
}
const prevStart = (g: Gran, start: number, count: number): number => {
  const d = new Date(start)
  if (g === 'day') return start - count * DAY
  if (g === 'month') return new Date(d.getFullYear(), d.getMonth() - count, 1).getTime()
  return new Date(d.getFullYear() - count, 0, 1).getTime()
}
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

interface GranCfg {
  label: (start: number) => string
  cellCount: (start: number) => number
  cellLabel: (start: number, i: number) => string
  cellMax: (start: number, i: number) => number
}

const granCfgs: Record<Gran, GranCfg> = {
  day: {
    label: (s) => {
      const d = new Date(s)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')} 周${WEEKDAYS[d.getDay()]}`
    },
    cellCount: () => 24,
    cellLabel: (_, i) => `${i}`,
    cellMax: () => 60
  },
  month: {
    label: (s) => {
      const d = new Date(s)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    },
    cellCount: (s) => daysInMonth(s),
    cellLabel: (_, i) => `${i + 1}`,
    cellMax: () => 1440
  },
  year: {
    label: (s) => `${new Date(s).getFullYear()}`,
    cellCount: () => 12,
    cellLabel: (_, i) => `${i + 1}月`,
    cellMax: (s, i) => {
      const d = new Date(s)
      return new Date(d.getFullYear(), i + 1, 0).getDate() * 1440
    }
  }
}

// ---------------------------------------------------------------------------
// 数据加载：range 一次拉一段（多读一点），按本地周期聚合
// ---------------------------------------------------------------------------
async function fetchRows(startMs: number, endMs: number): Promise<Map<number, number>> {
  const r = (await window.cockpit.command('aidj.time-range', {
    start: Math.floor(startMs),
    end: Math.floor(endMs)
  })) as { ok?: boolean; rows?: { timestamp: number; duration: number }[] } | null
  const map = new Map<number, number>()
  for (const row of r?.rows ?? []) {
    map.set(row.timestamp, row.duration)
  }
  return map
}

function buildPeriods(
  g: Gran,
  fromStart: number,
  untilExclusive: number,
  rows: Map<number, number>
): Period[] {
  const cfg = granCfgs[g]
  const specs: { start: number; end: number }[] = []
  let s = fromStart
  while (s < untilExclusive) {
    specs.push({ start: s, end: nextStart(g, s, 1) })
    s = nextStart(g, s, 1)
  }
  const idxByStart = new Map<number, number>()
  specs.forEach((p, i) => idxByStart.set(p.start, i))
  const mins: number[][] = specs.map((p) => new Array<number>(cfg.cellCount(p.start)).fill(0))
  for (const [hourTs, minutes] of rows) {
    const d = new Date(hourTs)
    let pStart: number
    let cellIdx: number
    if (g === 'day') {
      pStart = dayStartOf(hourTs)
      cellIdx = d.getHours()
    } else if (g === 'month') {
      pStart = monthStartOf(hourTs)
      cellIdx = d.getDate() - 1
    } else {
      pStart = yearStartOf(hourTs)
      cellIdx = d.getMonth()
    }
    const pi = idxByStart.get(pStart)
    if (pi == null) continue
    if (cellIdx >= 0 && cellIdx < mins[pi].length) mins[pi][cellIdx] += minutes
  }
  return specs.map((p, i) => {
    const total = mins[i].reduce((a, b) => a + b, 0)
    return {
      key: `${g}:${p.start}`,
      start: p.start,
      end: p.end,
      label: cfg.label(p.start),
      total,
      cells: mins[i].map((minutes, j) => ({
        label: cfg.cellLabel(p.start, j),
        minutes,
        max: cfg.cellMax(p.start, j)
      }))
    }
  })
}

/** 以 anchor 月份为"时间起点"重新加载窗口（向上多预读一个批量）。
 *  periods 升序（旧在上、新在下）——打开时定位到 anchor 月，向上滑无限看历史，
 *  向下滑到"现在"为止，是时间线式的无限卷轴。 */
async function reload(anchor?: number): Promise<void> {
  if (loading.value) return
  loading.value = true
  try {
    const g = gran.value
    const nowMs = Date.now()
    const anchorMonth = monthStartOf(anchor ?? nowMs)
    let from: number
    let until: number
    if (g === 'day') {
      from = anchorMonth
      until = nextStart(g, from, daysInMonth(from))
    } else if (g === 'month') {
      from = anchorMonth
      until = nextStart(g, from, 1)
    } else {
      from = yearStartOf(anchorMonth)
      until = nextStart(g, from, 1)
    }
    const olderFrom = prevStart(g, from, BATCH[g])
    const rows = await fetchRows(olderFrom - DAY, until + DAY)
    const newestCap =
      g === 'day' ? dayStartOf(nowMs) : g === 'month' ? monthStartOf(nowMs) : yearStartOf(nowMs)
    const built = buildPeriods(g, olderFrom, until, rows).filter((p) => p.start <= newestCap)
    periods.value = built // 升序：最旧在顶部
    await nextTick()
    const el = scrollEl.value
    if (el) {
      // 定位到"目标时间所在周期"在视口顶部：无参 = 现在（回到当前 → 今天），
      // 跳转 = 目标月（日粒度 → 该月 1 日，月/年粒度 → 该月/年）。
      // 卡片流不手算排布，直接 scrollIntoView 让浏览器精确滚动。
      const targetTs = anchor ?? nowMs
      const targetStart =
        g === 'day'
          ? dayStartOf(targetTs)
          : g === 'month'
            ? monthStartOf(targetTs)
            : yearStartOf(targetTs)
      const target = periods.value.find((p) => p.start >= targetStart)
      const card = target ? cardEls.get(target.key) : undefined
      if (card) card.scrollIntoView({ block: 'start' })
      else el.scrollTop = 0
      updateAnchor()
    }
  } finally {
    loading.value = false
  }
}

/** 向上滑：加载更早的历史（prepend 到顶部，保持视口位置）。 */
async function loadOlder(): Promise<void> {
  if (loading.value) return
  const g = gran.value
  const first = periods.value[0]
  if (!first) return
  loading.value = true
  const el = scrollEl.value
  const prevH = el ? el.scrollHeight : 0
  try {
    const from = prevStart(g, first.start, BATCH[g])
    const rows = await fetchRows(from - DAY, first.start + DAY)
    const built = buildPeriods(g, from, first.start, rows)
    if (!built.length) return
    periods.value = [...built, ...periods.value]
    await nextTick()
    if (el) el.scrollTop += el.scrollHeight - prevH // 顶部插入后保持视口位置
    await prune()
  } finally {
    loading.value = false
  }
}

/** 向下滑：加载更新的数据（append 到底部，直到"现在"）。 */
async function loadNewer(): Promise<void> {
  if (loading.value) return
  const g = gran.value
  const last = periods.value[periods.value.length - 1]
  if (!last) return
  const nowMs = Date.now()
  const newestCap =
    g === 'day' ? dayStartOf(nowMs) : g === 'month' ? monthStartOf(nowMs) : yearStartOf(nowMs)
  if (last.start >= newestCap) return
  loading.value = true
  try {
    const from = last.end
    const until = nextStart(g, from, BATCH[g])
    const rows = await fetchRows(from - DAY, until + DAY)
    const built = buildPeriods(g, from, until, rows).filter((p) => p.start <= newestCap)
    if (!built.length) return
    periods.value = [...periods.value, ...built]
    await prune()
  } finally {
    loading.value = false
  }
}

/** 滑动窗口卸载：超出上限时裁掉离视口远的一端。
 *  卡片流下用 scrollHeight 差值补偿（不依赖手算排布/行高）。 */
async function prune(): Promise<void> {
  const el = scrollEl.value
  if (periods.value.length <= MAX_LOADED) return
  const excess = periods.value.length - MAX_LOADED
  if (!el) {
    dropCardEls(periods.value.slice(MAX_LOADED))
    periods.value.length = MAX_LOADED
    return
  }
  if (el.scrollTop + el.clientHeight / 2 > el.scrollHeight / 2) {
    // 视口靠下（接近最新）→ 裁掉顶部（最旧），补偿 scrollTop
    const prevH = el.scrollHeight
    const removed = periods.value.slice(0, excess)
    dropCardEls(removed)
    periods.value.splice(0, excess)
    await nextTick()
    el.scrollTop = Math.max(0, el.scrollTop - (prevH - el.scrollHeight))
  } else {
    // 视口靠上（在看历史）→ 裁掉底部（最新），无需补偿
    dropCardEls(periods.value.slice(MAX_LOADED))
    periods.value.length = MAX_LOADED
  }
}

function onScroll(): void {
  const el = scrollEl.value
  if (!el) return
  const { scrollTop, scrollHeight, clientHeight } = el
  // 升序时间线：向上滑 = 更早（无限），向下滑 = 更新（到 now 为止）
  if (scrollTop < 240) void loadOlder()
  else if (scrollTop + clientHeight > scrollHeight - 240) void loadNewer()
  updateAnchor()
}

/** 滚动时自动更新时间起点：视口内第一个可见卡片（DOM 几何，卡片流安全）。 */
function updateAnchor(): void {
  const el = scrollEl.value
  if (!el || !periods.value.length) return
  for (const [key, card] of cardEls) {
    if (card.offsetTop + card.offsetHeight > el.scrollTop) {
      const p = periods.value.find((x) => x.key === key)
      if (p) {
        anchorLabel.value = p.label
        return
      }
    }
  }
}

function onCellMove(e: MouseEvent, period: Period, cell: HeatCell): void {
  hover.value = { x: e.clientX + 12, y: e.clientY + 12, period: period.label, cell }
}

/** 触屏点按格子（`hover: none` 才有意义：桌面继续只用 hover tooltip，行为不变）。 */
function onCellTap(period: Period, cell: HeatCell): void {
  if (window.matchMedia?.('(hover: none)').matches !== true) return
  hover.value = null
  const same = selected.value?.period === period.label && selected.value?.cell.label === cell.label
  selected.value = same ? null : { period: period.label, cell }
}

/** 该格子是否为点按选中的那个（描边提示，便于知道看的是哪一格）。 */
function isCellSelected(period: Period, cell: HeatCell): boolean {
  return selected.value?.period === period.label && selected.value?.cell.label === cell.label
}

function coveragePct(cell: HeatCell): number {
  if (cell.max <= 0) return 0
  return Math.min(100, Math.round((cell.minutes / cell.max) * 100))
}

/** 读取 --v-theme-* CSS 变量为 [r,g,b]（Vuetify 变量是逗号分隔三元组）。 */
function themeRgb(name: string): [number, number, number] {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const parts = v.split(',').map((s) => Number(s.trim()))
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return [parts[0], parts[1], parts[2]]
  }
  return [103, 80, 164] // 兜底（MD3 默认紫）
}

/** 格子着色：secondary → primary 双色插值（低覆盖偏灰蓝、高覆盖过渡到主题青），
 *  透明度随 coverage 加深——跟随当前主题（--v-theme-*），非硬编码。 */
function cellBg(cell: HeatCell): string {
  if (cell.minutes <= 0) return 'rgba(128,128,128,0.07)'
  const cov = cell.max > 0 ? Math.min(1, cell.minutes / cell.max) : 0
  const [sr, sg, sb] = themeRgb('--v-theme-secondary')
  const [pr, pg, pb] = themeRgb('--v-theme-primary')
  const r = Math.round(sr + (pr - sr) * cov)
  const g = Math.round(sg + (pg - sg) * cov)
  const b = Math.round(sb + (pb - sb) * cov)
  const a = 0.15 + cov * 0.8
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`
}

function fmt(mins: number): string {
  if (mins <= 0) return '0m'
  if (mins < 60) return `${mins}m`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (h < 24) return m ? `${h}h ${m}m` : `${h}h`
  const d = Math.floor(h / 24)
  const rh = h % 24
  return rh ? `${d}d ${rh}h` : `${d}d`
}

const windowTotal = computed(() => periods.value.reduce((s, p) => s + p.total, 0))

/** 已加载到"现在"（数组末尾最新周期 >= 当前周期起点）→ 底部提示。 */
const atLatest = computed(() => {
  if (!periods.value.length) return false
  const g = gran.value
  const nowMs = Date.now()
  const cap =
    g === 'day' ? dayStartOf(nowMs) : g === 'month' ? monthStartOf(nowMs) : yearStartOf(nowMs)
  return periods.value[periods.value.length - 1].start >= cap
})

function jump(): void {
  const m = /^(\d{4})-(\d{1,2})$/.exec(jumpInput.value.trim())
  if (!m) return
  const y = Number(m[1])
  const mo = Number(m[2]) - 1
  if (mo < 0 || mo > 11) return
  void reload(new Date(y, mo, 1).getTime())
}

function onGranChange(val?: unknown): void {
  if (val === 'day' || val === 'month' || val === 'year') {
    gran.value = val
  }
  localStorage.setItem(GRAN_KEY, gran.value)
  void reload()
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Enter') jump()
  if (e.key === 'Escape') emit('close')
}

onMounted(() => {
  // 记忆用户上次选的粒度（localStorage）
  const saved = localStorage.getItem(GRAN_KEY)
  if (saved === 'day' || saved === 'month' || saved === 'year') gran.value = saved
  void reload()
})
onBeforeUnmount(() => {
  hover.value = null
  selected.value = null
})

// 数据窗口一变（切粒度 / 跳转 / 上滑下滑懒加载），格子对象全部重建 → 丢掉点按选择，
// 避免底部详情行显示上一批数据的旧数值。
watch(periods, () => {
  selected.value = null
})
</script>

<template>
  <div class="stats-shell d-flex flex-column">
    <!-- 顶栏：返回 + 粒度 + 时间起点 + 快速跳转（窄屏 flex-wrap 换行不挤压） -->
    <div class="stats-topbar kit-surface d-flex align-center ga-3">
      <KitButton
        icon-only
        variant="ghost"
        size="sm"
        icon="mdi-arrow-left"
        :title="t('aidj.stats.close', '关闭')"
        @click="emit('close')"
      />

      <KitTitle level="sub">{{ t('aidj.stats.title', '听歌时长统计') }}</KitTitle>

      <KitSelect
        size="sm"
        :model-value="gran"
        :items="[
          { title: t('aidj.stats.gran_day', '日（每天 24h 分布）'), value: 'day' },
          { title: t('aidj.stats.gran_month', '月（天分布）'), value: 'month' },
          { title: t('aidj.stats.gran_year', '年（月分布）'), value: 'year' }
        ]"
        class="stats-gran"
        @update:model-value="onGranChange"
      />

      <div class="d-flex align-center ga-2">
        <span class="text-caption text-medium-emphasis">{{
          t('aidj.stats.anchor', '时间起点')
        }}</span>
        <span class="text-caption font-weight-medium tabular-nums">{{ anchorLabel || '…' }}</span>
      </div>

      <span class="flex-grow-1" />

      <div class="d-flex align-center ga-2 flex-wrap">
        <KitTextField
          v-model="jumpInput"
          size="sm"
          :placeholder="t('aidj.stats.jump_placeholder', 'YYYY-MM')"
          class="stats-jump"
          @keydown="onKeydown"
        />
        <KitButton size="sm" variant="tonal" @click="jump">{{
          t('aidj.stats.jump', '跳转')
        }}</KitButton>
        <KitButton size="sm" variant="ghost" @click="reload()">{{
          t('aidj.stats.today', '回到当前')
        }}</KitButton>
      </div>
    </div>

    <!-- 热度图：竖向无限滚动，滑动窗口懒加载 & 卸载 -->
    <div ref="scrollEl" class="stats-scroll" @scroll.passive="onScroll">
      <div class="stats-window-total text-caption px-4 py-2">
        {{
          tt('aidj.stats.window_total', { n: fmt(windowTotal) }, '窗口内共听 ' + fmt(windowTotal))
        }}
      </div>

      <div class="cards-grid px-4 pb-4">
        <div
          v-for="p in periods"
          :key="p.key"
          :ref="(el) => onCardRef(el, p.key)"
          class="period-card"
        >
          <div class="period-head">
            <span class="period-label text-body-2 font-weight-medium">{{ p.label }}</span>
            <span class="period-total text-caption text-medium-emphasis">{{
              tt('aidj.stats.total', { n: fmt(p.total) }, '共 ' + fmt(p.total))
            }}</span>
          </div>
          <div class="card-cells" :style="{ '--cols': cardGrid(p).cols }">
            <template v-for="(cell, i) in gridCells(p)" :key="i">
              <div
                v-if="cell"
                class="heat-cell"
                :class="{ 'is-selected': isCellSelected(p, cell) }"
                :title="`${p.label} ${cell.label} · ${fmt(cell.minutes)} · ${coveragePct(cell)}%`"
                :style="{ background: cellBg(cell) }"
                @mousemove="onCellMove($event, p, cell)"
                @mouseleave="hover = null"
                @click="onCellTap(p, cell)"
              >
                <span class="cell-label">{{ cell.label }}</span>
              </div>
              <div v-else class="heat-cell is-empty" />
            </template>
          </div>
        </div>
      </div>

      <div v-if="loading" class="stats-loading text-caption text-medium-emphasis pa-3">
        {{ t('aidj.stats.loading', '加载中…') }}
      </div>
      <KitEmpty
        v-else-if="!periods.length"
        icon="mdi-chart-box-outline"
        :title="t('aidj.stats.empty', '暂无数据')"
        compact
        class="my-6"
      />
      <div v-else-if="atLatest" class="stats-end-hint text-caption text-medium-emphasis pa-3">
        {{ t('aidj.stats.at_latest', '已到当前') }}
      </div>
    </div>

    <!-- 点按详情行：触屏没有 hover，点格子后把「时长 / 覆盖率」固定显示在这里（再次点同一格取消） -->
    <div v-if="selected" class="stats-detail text-caption">
      <span class="stats-detail-head">{{ selected.period }} · {{ selected.cell.label }}</span>
      <span>{{ t('aidj.stats.duration', '时长') }}: {{ fmt(selected.cell.minutes) }}</span>
      <span>{{ t('aidj.stats.coverage', '覆盖') }}: {{ coveragePct(selected.cell) }}%</span>
    </div>

    <!-- 悬停提示 -->
    <Teleport to="body">
      <div
        v-if="hover"
        class="stats-tooltip"
        :style="{ left: hover.x + 'px', top: hover.y + 'px' }"
      >
        <div class="stats-tooltip-head">{{ hover.period }} · {{ hover.cell.label }}</div>
        <div class="stats-tooltip-row">
          {{ t('aidj.stats.duration', '时长') }}: {{ fmt(hover.cell.minutes) }}
        </div>
        <div class="stats-tooltip-row">
          {{ t('aidj.stats.coverage', '覆盖') }}: {{ coveragePct(hover.cell) }}%
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.stats-shell {
  position: absolute;
  inset: 0;
  background: var(--v-theme-surface);
  color: var(--v-theme-on-surface);
  z-index: 40;
}
.stats-topbar {
  flex-shrink: 0;
  min-height: 56px;
  padding: 8px 16px;
  flex-wrap: wrap;
  row-gap: 8px;
  border-bottom: 1px solid rgba(128, 128, 128, 0.18);
}
.stats-gran {
  flex-shrink: 1;
  min-width: 130px;
  max-width: 220px;
}
.stats-jump {
  flex-shrink: 1;
  min-width: 96px;
  max-width: 150px;
}
.stats-scroll {
  flex-grow: 1;
  min-height: 0;
  overflow-y: auto;
}
.cards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, 188px); /* 一排自适应多个卡片，居中 */
  gap: 12px;
  justify-content: center;
}
.period-card {
  width: 188px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: 10px;
  background: rgba(128, 128, 128, 0.07);
  border: 1px solid rgba(128, 128, 128, 0.12);
}
.period-head {
  min-height: 24px;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
}
.period-label {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.period-total {
  flex-shrink: 0;
}
.card-cells {
  display: grid;
  grid-template-columns: repeat(var(--cols, 6), 24px); /* 卡内固定 24px 方形矩阵 */
  gap: 4px;
  justify-content: center;
}
.heat-cell {
  width: 24px;
  height: 24px;
  border-radius: 4px;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  overflow: hidden;
  border: 1px solid rgba(128, 128, 128, 0.12);
  transition: outline 0.1s;
}
.heat-cell.is-empty {
  border-color: transparent;
  background: transparent;
}
.heat-cell:hover {
  outline: 1.5px solid rgba(var(--v-theme-primary), 0.9);
  outline-offset: 1px;
}
.heat-cell.is-selected {
  outline: 1.5px solid rgba(var(--v-theme-primary), 0.9);
  outline-offset: 1px;
}
/* 点按详情行（触屏 hover tooltip 的常驻替代） */
.stats-detail {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding: 8px 16px;
  border-top: 1px solid rgba(128, 128, 128, 0.18);
  background: rgba(var(--v-theme-surface-variant), 0.35);
}
.stats-detail-head {
  font-weight: 600;
}
.cell-label {
  font-size: 10px;
  line-height: 1;
  padding-bottom: 2px;
  color: rgba(128, 128, 128, 0.85);
  user-select: none;
}
.stats-tooltip {
  position: fixed;
  z-index: 3000;
  pointer-events: none;
  background: var(--v-theme-surface-variant);
  color: var(--v-theme-on-surface-variant);
  border-radius: 6px;
  padding: 6px 10px;
  font-size: 12px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35);
  max-width: 240px;
}
.stats-tooltip-head {
  font-weight: 600;
  margin-bottom: 2px;
}
.stats-loading,
.stats-empty,
.stats-end-hint {
  text-align: center;
}
</style>
