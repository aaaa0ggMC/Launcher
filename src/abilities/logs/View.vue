<script setup lang="ts">
defineOptions({ name: 'cockpit-logs' })

import { ref, shallowRef, computed, watch, inject, onMounted, onBeforeUnmount, nextTick } from 'vue'
import type { Ref } from 'vue'
import type { LogEntry, LogLevel, LogQueryResult } from './types'
import { translate, translateTemplate } from '@ui/i18n'
import { copyExportText, pickExportTarget } from '@ui/composables/export'
import {
  KitButton,
  KitCaption,
  KitEmpty,
  KitSelect,
  KitSwitch,
  KitTitle,
  useKitSurface
} from '@ui/kit'

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)
const te = (key: string, vars: Record<string, string>, fallback?: string): string =>
  translateTemplate(uiLang.value, key, vars, fallback)

const level = ref<'' | LogLevel>('')
const ignoreSelf = ref(true) // hide the logs ability's own log entries by default

const PAGE = 300
const entries = shallowRef<LogEntry[]>([])
const total = ref(0)
const busy = ref(false)
const scrolledToBottom = ref(true)

const hasOlder = computed(() => entries.value.length < total.value)
const queryParams = computed(() => ({
  level: level.value || undefined,
  excludeSelf: ignoreSelf.value || undefined
}))
const levelOptions = computed(() => [
  { title: t('logs.levelAll'), value: '' },
  { title: 'DEBUG', value: 'debug' },
  { title: 'INFO', value: 'info' },
  { title: 'WARN', value: 'warn' },
  { title: 'ERROR', value: 'error' }
])

// ---------------------------------------------------------------------------
// Sliding-window loading: last page first, page backward on scroll-to-top,
// live entries appended at the tail.
// ---------------------------------------------------------------------------
function matchesLevel(e: LogEntry): boolean {
  if (!level.value) return true
  return e.level === level.value
}

/** Display-only filter: hide the logs ability's own entries when toggled.
 *  (The on-disk log always keeps them for audit.) */
function isLogsSelf(e: LogEntry): boolean {
  return e.scope === 'logs' || (e.scope === 'ipc' && e.message.startsWith('logs.'))
}

function matchesFilter(e: LogEntry): boolean {
  if (!matchesLevel(e)) return false
  if (ignoreSelf.value && isLogsSelf(e)) return false
  return true
}

async function loadInitial(): Promise<void> {
  const res = (await window.cockpit.command('logs.query', {
    ...queryParams.value,
    limit: PAGE
  })) as LogQueryResult | null
  entries.value = res?.entries ?? []
  total.value = res?.total ?? entries.value.length
  scrolledToBottom.value = true
  await nextTick()
  await new Promise((r) => requestAnimationFrame(r))
  scrollToBottom()
}

async function loadOlder(): Promise<void> {
  if (busy.value || entries.value.length === 0) return
  busy.value = true
  try {
    const res = (await window.cockpit.command('logs.query', {
      ...queryParams.value,
      before: entries.value[0].id,
      limit: PAGE
    })) as LogQueryResult | null
    const older = res?.entries ?? []
    if (older.length) entries.value = [...older, ...entries.value]
    else total.value = entries.value.length
  } finally {
    busy.value = false
  }
}

function onLog(raw: unknown): void {
  // Never let a display bug propagate to console.error — that would re-enter
  // the renderer→main→broadcast loop.
  try {
    const e = raw as LogEntry
    if (!e || typeof e.id !== 'number' || !matchesFilter(e)) return
    const list = entries.value
    // a merged duplicate re-broadcasts the same id → update its count in place
    const hit = list.find((x) => x.id === e.id)
    if (hit) {
      entries.value = list.map((x) => (x.id === e.id ? { ...x, count: e.count } : x))
      return
    }
    if (list.length && list[list.length - 1].id >= e.id) return
    entries.value = [...list, e]
    if (scrolledToBottom.value) {
      void nextTick(() => scrollToBottom())
    }
  } catch {
    // swallow — the log viewer must not feed its own errors back into the log
  }
}

// ---------------------------------------------------------------------------
// Virtual-scroll container plumbing — the scroll area takes exactly the space
// left over by the toolbar (measured via ResizeObserver), so the page itself
// never needs its own scrollbar.
// ---------------------------------------------------------------------------
const scrollEl = ref<{ $el: HTMLElement } | null>(null)
const scrollWrapRef = ref<HTMLElement | null>(null)
const scrollHeight = ref(300)

/** 工具栏紧凑形态：按本页容器宽度（不是窗口断点，见 AGENTS §11.8） */
const rootRef = ref<HTMLElement | null>(null)
const compact = ref(false)
const COMPACT_BELOW = 640

function scrollToBottom(): void {
  const el = scrollEl.value?.$el
  if (el) el.scrollTop = el.scrollHeight
}

function onScroll(): void {
  const el = scrollEl.value?.$el
  if (!el) return
  scrolledToBottom.value = el.scrollTop + el.clientHeight >= el.scrollHeight - 24
  if (el.scrollTop <= 8) void loadOlder()
}

let unsub: (() => void) | null = null
let scrollCleanup: (() => void) | null = null
let ro: ResizeObserver | null = null
let rootRo: ResizeObserver | null = null

const SELF_HIDDEN_KEY = 'cockpit-logs-ignore-self'

onMounted(async () => {
  // restore the persisted display preference
  const saved = localStorage.getItem(SELF_HIDDEN_KEY)
  if (saved === 'false') ignoreSelf.value = false
  const el = scrollEl.value?.$el
  if (el) {
    el.addEventListener('scroll', onScroll)
    scrollCleanup = () => el.removeEventListener('scroll', onScroll)
  }
  unsub = window.cockpit.on('cockpit:log', onLog)
  if (scrollWrapRef.value) {
    scrollHeight.value = Math.max(120, scrollWrapRef.value.clientHeight)
  }
  ro = new ResizeObserver(() => {
    if (!scrollWrapRef.value) return
    const stick = scrolledToBottom.value
    scrollHeight.value = Math.max(120, scrollWrapRef.value.clientHeight)
    // 容器变高 / 变矮后，原本贴底的列表继续贴底，避免首行被截一半、底部留白
    if (stick) void nextTick(() => scrollToBottom())
  })
  if (scrollWrapRef.value) ro.observe(scrollWrapRef.value)
  if (rootRef.value) {
    compact.value = rootRef.value.clientWidth < COMPACT_BELOW
    rootRo = new ResizeObserver(() => {
      if (rootRef.value) compact.value = rootRef.value.clientWidth < COMPACT_BELOW
    })
    rootRo.observe(rootRef.value)
  }
  await loadInitial()
})

onBeforeUnmount(() => {
  scrollCleanup?.()
  unsub?.()
  ro?.disconnect()
  rootRo?.disconnect()
  if (snackTimer !== null) clearTimeout(snackTimer)
})

watch(level, () => void loadInitial())
watch(ignoreSelf, () => {
  localStorage.setItem(SELF_HIDDEN_KEY, String(ignoreSelf.value))
  void loadInitial()
})

// ---------------------------------------------------------------------------
// Export current session
// ---------------------------------------------------------------------------
const exporting = ref(false)
const snackOpen = ref(false)
const snackText = ref('')
let snackTimer: ReturnType<typeof setTimeout> | null = null
useKitSurface()

function showSnack(text: string): void {
  snackText.value = text
  snackOpen.value = true
  if (snackTimer !== null) clearTimeout(snackTimer)
  snackTimer = setTimeout(() => {
    snackOpen.value = false
    snackTimer = null
  }, 2500)
}

async function doExport(): Promise<void> {
  const target = await pickExportTarget({
    title: t('logs.exportTitle'),
    defaultPath: `cockpit-session-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.log`,
    filters: [{ name: 'Log', extensions: ['log'] }]
  })
  if (!target) return
  exporting.value = true
  try {
    if (target.kind === 'clipboard') {
      const res = (await window.cockpit.command('logs.export-text', {})) as { text: string }
      await copyExportText(res.text)
      showSnack(t('logs.copied'))
      return
    }
    const res = (await window.cockpit.command('logs.export', { path: target.path })) as {
      ok?: boolean
      count?: number
      error?: string
    } | null
    if (!res || res.ok === false) throw new Error(res?.error ?? t('logs.exportFailed'))
    showSnack(te('logs.exported', { n: String(res.count ?? 0) }))
  } catch (e) {
    showSnack(e instanceof Error ? e.message : String(e))
  } finally {
    exporting.value = false
  }
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------
function fmtTime(ts: number): string {
  const d = new Date(ts)
  const p = (n: number, l = 2): string => String(n).padStart(l, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`
}

// ---------------------------------------------------------------------------
// Markdown export — dump the currently visible (filtered) log entries.
// ---------------------------------------------------------------------------
function toMarkdown(): string {
  const lines: string[] = [translate(uiLang.value, 'logs.mdHeading')]
  lines.push(translateTemplate(uiLang.value, 'logs.total', { n: String(entries.value.length) }))
  for (const e of entries.value) {
    const count = e.count && e.count > 1 ? ` (*${e.count})` : ''
    lines.push(
      `- \`${fmtTime(e.ts)}\` **${e.level.toUpperCase()}** \`[${e.scope}]\` ${e.message}${count}`
    )
  }
  return lines.join('\n')
}

defineExpose({ toMarkdown })
</script>

<template>
  <div ref="rootRef" class="logs-root">
    <!-- 工具栏：宽屏一行（标题 · 条数 · 开关 · 级别 · 导出）；窄屏标题行带条数与导出图标，
         开关与级别下一行。控件统一 40px 高，级别下拉不用浮动标签（原来的 solo-filled 又高又宽）。 -->
    <div class="logs-toolbar mb-3" :class="{ 'logs-toolbar--compact': compact }">
      <div class="logs-title">
        <KitTitle>{{ t('logs.heading') }}</KitTitle>
        <KitCaption>{{ translateTemplate(uiLang, 'logs.caption', {}) }}</KitCaption>
      </div>
      <span class="logs-total text-caption on-surface-variant font-family-mono">
        {{ translateTemplate(uiLang, 'logs.total', { n: String(total) }) }}
      </span>
      <KitButton
        v-if="compact"
        class="logs-export-icon"
        icon="mdi-export"
        icon-only
        variant="tonal"
        size="sm"
        :loading="exporting"
        :aria-label="t('logs.export')"
        :title="t('logs.export')"
        @click="doExport"
      />
      <div class="logs-filters">
        <KitSwitch
          v-model="ignoreSelf"
          size="inline"
          class="logs-self"
          :label="t('logs.ignoreSelf')"
        />
        <KitSelect
          v-model="level"
          size="inline"
          :items="levelOptions"
          :aria-label="t('logs.levelFilter')"
          :title="t('logs.levelFilter')"
          class="logs-level"
        />
        <KitButton
          v-if="!compact"
          variant="tonal"
          size="sm"
          icon="mdi-export"
          :loading="exporting"
          @click="doExport"
        >
          {{ t('logs.export') }}
        </KitButton>
      </div>
    </div>

    <div v-if="hasOlder" class="d-flex justify-center mb-1">
      <KitButton variant="tonal" size="sm" :loading="busy" @click="loadOlder">
        {{ t('logs.loadOlder') }}
      </KitButton>
    </div>

    <div ref="scrollWrapRef" class="logs-scroll-wrap">
      <v-virtual-scroll
        ref="scrollEl"
        :items="entries"
        :height="scrollHeight"
        :item-height="28"
        class="logs-scroll"
      >
        <template #default="{ item }">
          <div class="log-row" :class="'log-row--' + item.level" :title="item.message">
            <span class="log-row__time">{{ fmtTime(item.ts) }}</span>
            <span class="log-row__level">{{ item.level }}</span>
            <span class="log-row__scope">{{ item.scope }}</span>
            <span class="log-row__msg">
              {{ item.message }}
              <span v-if="item.count && item.count > 1" class="log-row__count"
                >*{{ item.count }}</span
              >
            </span>
          </div>
        </template>
      </v-virtual-scroll>
    </div>

    <KitEmpty
      v-if="entries.length === 0"
      icon="mdi-text-box-outline"
      :title="t('logs.empty')"
      class="align-self-center mt-8"
    />

    <Teleport to="body">
      <div v-if="snackOpen" class="logs-toast kit-popover" role="status">
        <v-icon icon="mdi-check-circle-outline" size="18" color="success" />
        <span>{{ snackText }}</span>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.logs-toast {
  position: fixed;
  top: 20px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2600;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-radius: var(--kit-radius-md, 10px);
  color: rgb(var(--v-theme-on-surface));
  font-size: 0.875rem;
}
.logs-root {
  display: flex;
  flex-direction: column;
  /* 吃满外壳剩余高度：外壳容器只有 min-height（没有确定高度），height:100% 会塌成内容高度 */
  flex: 1 1 0;
  min-height: 240px;
}

.logs-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px 16px;
}

.logs-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1 1 auto;
  min-width: 0;
}

.logs-filters {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
}

.logs-self :deep(.v-label) {
  font-size: 0.875rem;
  white-space: nowrap;
}

.logs-level {
  width: 160px;
  flex: 0 0 auto;
}

/* 窄：标题 + 条数 + 导出图标一行，开关与级别另起一行铺满 */
.logs-toolbar--compact {
  gap: 8px 12px;
}

.logs-toolbar--compact .logs-filters {
  flex: 1 1 100%;
  justify-content: space-between;
}

.logs-toolbar--compact .logs-level {
  width: 150px;
}

.logs-scroll-wrap {
  flex: 1 1 0;
  min-height: 0;
  position: relative;
  overflow: hidden;
}

/* 绝对定位：滚动区不参与 wrap 的高度计算，wrap 高度只由 flex 决定，测量不会和自己形成反馈 */
.logs-scroll {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  border: 1px solid var(--kit-border);
  border-radius: var(--kit-radius-lg);
  background: rgba(var(--kit-surface), var(--kit-glass-alpha));
  backdrop-filter: blur(var(--kit-glass-blur)) saturate(var(--kit-glass-saturate, 1));
  -webkit-backdrop-filter: blur(var(--kit-glass-blur)) saturate(var(--kit-glass-saturate, 1));
}

.logs-scroll::-webkit-scrollbar {
  width: 8px;
}

.logs-scroll::-webkit-scrollbar-track {
  background: transparent;
}

.logs-scroll::-webkit-scrollbar-thumb {
  background: rgba(var(--v-theme-primary), 0.45);
  border-radius: 4px;
  border: 2px solid transparent;
  background-clip: padding-box;
}

.logs-scroll::-webkit-scrollbar-button {
  display: none;
}

.log-row {
  display: grid;
  grid-template-columns: 88px 52px 96px 1fr;
  gap: 8px;
  align-items: center;
  height: 28px;
  padding: 0 10px;
  font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
  font-size: 0.78rem;
  color: rgb(var(--v-theme-on-surface));
  border-bottom: 1px solid rgba(var(--v-theme-surface-bright), 0.06);
}

.log-row--warn {
  background: rgba(var(--v-theme-warning), 0.06);
}

.log-row--error {
  background: rgba(var(--v-theme-error), 0.08);
}

.log-row__time {
  color: rgba(var(--v-theme-on-surface-variant), 0.7);
}

.log-row__level {
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.log-row--debug .log-row__level {
  color: rgba(var(--v-theme-on-surface-variant), 0.8);
}

.log-row--info .log-row__level {
  color: rgb(var(--v-theme-info));
}

.log-row--warn .log-row__level {
  color: rgb(var(--v-theme-warning));
}

.log-row--error .log-row__level {
  color: rgb(var(--v-theme-error));
}

.log-row__scope {
  color: rgba(var(--v-theme-on-surface-variant), 0.85);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.log-row__msg {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.log-row__count {
  color: rgba(var(--v-theme-primary), 0.9);
  font-weight: 600;
  margin-left: 4px;
}

/* Narrow screens (≤720px): the 88+52+96px fixed tracks leave the message
   column a sliver, so the row becomes two lines — time/level/scope on the first
   row, the message takes the full width below it. Declared last on purpose:
   same specificity as the base rules above, winning only on source order. */
@media (max-width: 720px) {
  .log-row {
    grid-template-columns: auto auto minmax(0, 1fr);
    height: auto;
    min-height: 44px;
    align-items: center;
    gap: 2px 8px;
    padding-block: 6px;
  }

  .log-row__msg {
    grid-column: 1 / -1;
    white-space: normal;
    overflow: visible;
    overflow-wrap: anywhere;
  }
}
</style>
