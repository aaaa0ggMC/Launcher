<script setup lang="ts">
import { ref, shallowRef, computed, inject, watch, onMounted, onBeforeUnmount } from 'vue'
import type { Ref } from 'vue'
import type { BtOutputMessage, BtTaskInfo, BtStats, ChildWindowInfo } from '@shared/types'
import {
  KitButton,
  KitChip,
  KitDivider,
  KitEmpty,
  KitModal,
  KitSegmented,
  KitSelect,
  KitTextField,
  useKitSurface
} from '@ui/kit'
import { translate, translateTemplate } from '@ui/i18n'
import { scoreFields } from '@ui/composables/search'
import { resolveBtView } from '@ui/bt-views'
import { copyExportText, pickExportTarget } from '@ui/composables/export'
import BtWindowView from './BackgroundTaskViews/BtWindowView.vue'
import BtResourceView from './BackgroundTaskViews/BtResourceView.vue'

const activeTab = ref<'view' | 'resources'>('view')

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()

const uiLang = inject<Ref<string>>('cockpit:lang', ref('zh'))
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)
const te = (key: string, vars: Record<string, string>, fallback?: string): string =>
  translateTemplate(uiLang.value, key, vars, fallback)

const visible = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v)
})

// ---------------------------------------------------------------------------
// Task list state
// ---------------------------------------------------------------------------
const tasks = shallowRef<BtTaskInfo[]>([])
const windows = shallowRef<ChildWindowInfo[]>([])
const selectedId = ref<string | null>(null)
const messages = shallowRef<Record<string, BtOutputMessage[]>>({})
const MAX_MESSAGES = 2000
const searchText = ref('')
const statusFilter = ref<'' | BtTaskInfo['status'] | 'window'>('')

/** Display entry — a real task or a managed child window. */
type Entry = { type: 'task'; task: BtTaskInfo } | { type: 'window'; window: ChildWindowInfo }

const selected = computed<Entry | null>(() => {
  if (!selectedId.value) return null
  if (selectedId.value.startsWith(WINDOW_PREFIX)) {
    const id = selectedId.value.slice(WINDOW_PREFIX.length)
    const w = windows.value.find((x) => x.id === id)
    return w ? { type: 'window', window: w } : null
  }
  const task = tasks.value.find((x) => x.id === selectedId.value)
  return task ? { type: 'task', task } : null
})
const runningCount = computed(() => tasks.value.filter((x) => x.status === 'running').length)
const finishedCount = computed(() => tasks.value.filter((x) => x.status !== 'running').length)
const clearing = ref(false)

/** Window-entry id prefix, kept unique against task ids in the shared list. */
const WINDOW_PREFIX = 'win:'

/** Status filter options, matching the logs ability's level-select style.
 *  The trailing 「子窗口」 category narrows the list to managed child windows. */
const statusOptions = computed(() => [
  { title: t('bt.filterAll'), value: '' },
  { title: t('bt.status.running'), value: 'running' },
  { title: t('bt.status.exited'), value: 'exited' },
  { title: t('bt.status.stopped'), value: 'stopped' },
  { title: t('bt.status.error'), value: 'error' },
  { title: t('bt.status.cancelled'), value: 'cancelled' },
  { title: t('bt.filterWindows'), value: 'window' }
])

/**
 * Display order: running tasks first, then by name (case-insensitive).
 * A secondary sort by status keeps stopped/exited/error grouped cleanly.
 * Search is the shared weighted AND mechanism (name > description > command
 * > kind/pid); the status dropdown further narrows the set.
 */
const sortedTasks = computed<BtTaskInfo[]>(() => {
  const filter = statusFilter.value
  if (filter === 'window') return []
  return [...tasks.value]
    .filter(
      (t) =>
        scoreFields(searchText.value, [
          { text: t.name.toLowerCase(), weight: 3 },
          { text: (t.description ?? '').toLowerCase(), weight: 2 },
          { text: (t.command ?? '').toLowerCase(), weight: 2 },
          { text: t.kind.toLowerCase(), weight: 1 },
          { text: t.pid ? String(t.pid) : '', weight: 1 }
        ]) > 0 &&
        (!filter || t.status === filter)
    )
    .sort((a, b) => {
      const aRun = a.status === 'running' ? 0 : 1
      const bRun = b.status === 'running' ? 0 : 1
      if (aRun !== bRun) return aRun - bRun
      const byName = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      if (byName !== 0) return byName
      return a.status.localeCompare(b.status)
    })
})

/** Window entries, searchable by id / view (no status — an open window). */
const windowEntries = computed<Entry[]>(() =>
  windows.value
    .filter(
      (w) =>
        scoreFields(searchText.value, [
          { text: w.id.toLowerCase(), weight: 3 },
          { text: w.view.toLowerCase(), weight: 2 }
        ]) > 0
    )
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { sensitivity: 'base' }))
    .map((w) => ({ type: 'window' as const, window: w }))
)

/** Merged list: windows show up under 「全部」 and 「子窗口」; a specific status
 *  filter narrows to matching tasks only. */
const entries = computed<Entry[]>(() => {
  const filter = statusFilter.value
  if (filter === 'window') return windowEntries.value
  const tasksEntries: Entry[] = sortedTasks.value.map((t) => ({ type: 'task' as const, task: t }))
  return filter === '' ? [...tasksEntries, ...windowEntries.value] : tasksEntries
})

/** Remove every stopped/finished task from the list at once. */
async function clearFinished(): Promise<void> {
  if (!finishedCount.value) return
  clearing.value = true
  try {
    const res = (await window.cockpit.btClearFinished()) as {
      ok?: boolean
      removed?: number
      error?: string
    } | null
    if (res && res.ok) {
      const removedIds = new Set(tasks.value.filter((x) => x.status !== 'running').map((x) => x.id))
      if (selectedId.value && removedIds.has(selectedId.value)) selectedId.value = null
    }
  } finally {
    clearing.value = false
  }
}

/** Append a batch of messages to a task's output buffer. */
function pushMessages(id: string, batch: BtOutputMessage[]): void {
  if (!batch.length) return
  // Always replace with a NEW array so child views watching by reference
  // re-render + scroll reliably (in-place push keeps the same identity).
  const next = [...(messages.value[id] ?? []), ...batch]
  if (next.length > MAX_MESSAGES) next.splice(0, next.length - MAX_MESSAGES)
  messages.value = { ...messages.value, [id]: next }
}

// ---------------------------------------------------------------------------
// Events from the framework service (cockpit:bt)
// ---------------------------------------------------------------------------
function onBtEvent(raw: unknown): void {
  try {
    const evt = raw as
      | { type: 'changed'; tasks: BtTaskInfo[] }
      | { type: 'output'; id: string; messages: BtOutputMessage[] }
      | { type: 'exit'; id: string; code: number | null }
    if (!evt || typeof evt.type !== 'string') return
    if (evt.type === 'changed') {
      tasks.value = evt.tasks
      // drop message buffers for tasks that no longer exist
      const alive = new Set(evt.tasks.map((x) => x.id))
      const stale = Object.keys(messages.value).filter((id) => !alive.has(id))
      if (stale.length) {
        const next = { ...messages.value }
        for (const id of stale) delete next[id]
        messages.value = next
      }
      if (selectedId.value && !evt.tasks.some((x) => x.id === selectedId.value)) {
        if (!selectedId.value.startsWith(WINDOW_PREFIX)) selectedId.value = null
      }
      return
    }
    if (evt.type === 'output') {
      // batched: main process coalesces messages into 100ms chunks
      if (evt.messages?.length) pushMessages(evt.id, evt.messages)
      return
    }
    if (evt.type === 'exit') {
      // the 'changed' event right after updates status; nothing extra needed
    }
  } catch {
    // never let a display bug re-enter the pipeline
  }
}

// ---------------------------------------------------------------------------
// Events from the window manager (cockpit:windows)
// ---------------------------------------------------------------------------
function onWindowsEvent(raw: unknown): void {
  try {
    const evt = raw as { type?: string; windows?: ChildWindowInfo[] } | null
    if (!evt || evt.type !== 'changed' || !Array.isArray(evt.windows)) return
    windows.value = evt.windows
    // a closed window leaves the panel: drop its selection
    if (selectedId.value?.startsWith(WINDOW_PREFIX)) {
      const id = selectedId.value.slice(WINDOW_PREFIX.length)
      if (!evt.windows.some((w) => w.id === id)) selectedId.value = null
    }
  } catch {
    // never let a display bug re-enter the pipeline
  }
}

// ---------------------------------------------------------------------------
// Detail area (renders the task's registered view)
// ---------------------------------------------------------------------------
const busy = ref(false)

const selectedMessages = computed(() => messages.value[selectedId.value ?? ''] ?? [])

/** Resolve the view for the selected task; a child window uses its dedicated
 *  BtWindowView (rendered directly, no console/view registry involved). */
const selectedView = computed(() => {
  const sel = selected.value
  if (!sel || sel.type !== 'task') return null
  return resolveBtView(sel.task)
})

async function selectEntry(id: string): Promise<void> {
  selectedId.value = id
  if (id.startsWith(WINDOW_PREFIX)) {
    activeTab.value = 'view'
    return // windows have no output buffer
  }
  // Backfill from the service ring buffer (covers messages emitted while the
  // panel was closed / before mount). Replace only when it's strictly longer,
  // so live messages that raced in are never lost.
  const res = (await window.cockpit.btOutput(id)) as {
    ok?: boolean
    messages?: BtOutputMessage[]
  } | null
  if (!res?.ok || !res.messages) return
  if ((res.messages.length ?? 0) >= (messages.value[id]?.length ?? 0)) {
    messages.value = { ...messages.value, [id]: [...res.messages] }
  }
}

function clearConsole(): void {
  void window.cockpit.command('background.clear-output', { id: selectedId.value })
}

const exporting = ref(false)
const exportSnackOpen = ref(false)
const exportSnackText = ref('')
let exportSnackTimer: ReturnType<typeof setTimeout> | null = null
useKitSurface()

function showExportSnack(text: string): void {
  exportSnackText.value = text
  exportSnackOpen.value = true
  if (exportSnackTimer !== null) clearTimeout(exportSnackTimer)
  exportSnackTimer = setTimeout(() => {
    exportSnackOpen.value = false
    exportSnackTimer = null
  }, 2500)
}

const tabOptions = computed(() => [
  { value: 'view', label: t('bt.tabConsole'), icon: 'mdi-console' },
  { value: 'resources', label: t('bt.tabResources'), icon: 'mdi-chart-box-outline' }
])

/** Export the selected task's full output to a text file via the native dialog. */
async function exportConsole(): Promise<void> {
  const id = selectedId.value
  if (!id) return
  const selName = selected.value?.type === 'task' ? selected.value.task.name : 'task'
  exporting.value = true
  try {
    const defaultName = `${selName.replace(/[^\w\u4e00-\u9fa5-]+/g, '_')}-${new Date()
      .toISOString()
      .slice(0, 19)
      .replace(/[:T]/g, '-')}.log`
    const target = await pickExportTarget({
      title: t('bt.exportTitle'),
      defaultPath: defaultName,
      filters: [{ name: 'Log', extensions: ['log', 'txt'] }]
    })
    if (!target) return
    if (target.kind === 'clipboard') {
      // 与 background.export 写进文件的内容相同
      const out = (await window.cockpit.btOutput(id)) as { messages?: BtOutputMessage[] } | null
      const body = (out?.messages ?? [])
        .map((m) => m.line ?? (m.data !== undefined ? JSON.stringify(m.data) : ''))
        .join('\n')
      await copyExportText(body)
      showExportSnack(te('bt.copied', { name: selName }))
      return
    }
    const path = target.path
    // CLI-first: export through the registered command (main process writes the
    // authoritative buffered output), like ft.export / logs.export.
    const res = (await window.cockpit.btExport(id, path)) as {
      ok?: boolean
      lines?: number
      error?: string
    } | null
    if (!res?.ok) throw new Error(res?.error ?? t('bt.exportFailed'))
    showExportSnack(te('bt.exported', { name: selName }))
  } catch (e) {
    showExportSnack(e instanceof Error ? e.message : String(e))
  } finally {
    exporting.value = false
  }
}

async function restartSelected(): Promise<void> {
  if (!selectedId.value) return
  busy.value = true
  try {
    await window.cockpit.btRestart(selectedId.value)
  } finally {
    busy.value = false
  }
}

async function stopSelected(): Promise<void> {
  if (!selectedId.value) return
  busy.value = true
  try {
    await window.cockpit.btStop(selectedId.value)
  } finally {
    busy.value = false
  }
}

async function killSelected(): Promise<void> {
  if (!selectedId.value) return
  await window.cockpit.btKill(selectedId.value)
}

async function removeSelected(): Promise<void> {
  if (!selectedId.value) return
  await window.cockpit.btRemove(selectedId.value)
  selectedId.value = null
}

// ---------------------------------------------------------------------------
// Status / stats helpers
// ---------------------------------------------------------------------------
function statusTone(
  s: BtTaskInfo['status']
): 'primary' | 'success' | 'error' | 'warning' | 'neutral' {
  switch (s) {
    case 'running':
      return 'primary'
    case 'exited':
      return 'success'
    case 'error':
      return 'error'
    case 'cancelled':
    case 'stopped':
      return 'warning'
    default:
      return 'neutral'
  }
}

function statusLabel(s: BtTaskInfo['status']): string {
  switch (s) {
    case 'running':
      return t('bt.status.running')
    case 'exited':
      return t('bt.status.exited')
    case 'error':
      return t('bt.status.error')
    case 'cancelled':
      return t('bt.status.cancelled')
    case 'stopped':
      return t('bt.status.stopped')
    default:
      return s
  }
}

function kindLabel(k: BtTaskInfo['kind']): string {
  return k === 'process' ? t('bt.kind.process') : t('bt.kind.job')
}

function fmtMem(mb?: number): string {
  if (mb === undefined) return '—'
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb} MB`
}

/** Elapsed time: frozen at endedAt for finished tasks, ticking for running ones. */
function fmtElapsed(startedAt: number, endedAt: number | undefined, nowVal: number): string {
  const end = endedAt ?? nowVal
  const s = Math.max(0, Math.floor((end - startedAt) / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${sec}s`
  return `${sec}s`
}

function statsChips(s: BtStats): { icon: string; text: string }[] {
  return [
    { icon: 'mdi-speedometer', text: s.cpu !== undefined ? `${s.cpu}%` : '—' },
    { icon: 'mdi-memory', text: fmtMem(s.mem) },
    { icon: 'mdi-video-input-component', text: s.gpu !== undefined ? `${s.gpu} MB` : '—' }
  ]
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------
let unsub: (() => void) | null = null
let winUnsub: (() => void) | null = null
let clockTimer: ReturnType<typeof setInterval> | null = null
const now = ref(Date.now())

async function refresh(): Promise<void> {
  tasks.value = await window.cockpit.btList()
}

function refreshWindows(): void {
  void window.cockpit.listWindows().then((list) => {
    windows.value = (list as ChildWindowInfo[]) ?? []
  })
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      void refresh()
      refreshWindows()
      clockTimer = setInterval(() => (now.value = Date.now()), 1000)
    } else if (clockTimer) {
      clearInterval(clockTimer)
      clockTimer = null
    }
  }
)

// subscribe once at mount so live output is never missed even while closed
onMounted(() => {
  unsub = window.cockpit.on('cockpit:bt', onBtEvent)
  winUnsub = window.cockpit.on('cockpit:windows', onWindowsEvent)
  void refresh()
  refreshWindows()
})
onBeforeUnmount(() => {
  unsub?.()
  winUnsub?.()
  if (clockTimer) clearInterval(clockTimer)
  if (exportSnackTimer !== null) clearTimeout(exportSnackTimer)
})
</script>

<template>
  <KitModal v-model="visible" :max-width="1080" :title="t('bt.dialogTitle')" icon="mdi-tray-full">
    <template #header>
      <div class="d-flex align-center ga-2 flex-wrap">
        <v-icon size="19" color="primary">mdi-tray-full</v-icon>
        <span class="text-subtitle-1 font-weight-semibold">{{ t('bt.dialogTitle') }}</span>
        <KitChip v-if="runningCount" size="inline" tone="primary" class="bt-title-chip">
          {{ te('bt.runningCount', { n: String(runningCount) }) }}
        </KitChip>
        <v-tooltip v-if="finishedCount > 0" :text="t('bt.clearFinishedTip')" location="bottom">
          <template #activator="{ props: tp }">
            <span v-bind="tp">
              <KitButton
                variant="tonal"
                size="sm"
                icon="mdi-archive-off-outline"
                :disabled="clearing"
                @click="clearFinished"
              >
                {{ te('bt.clearFinished', { n: String(finishedCount) }) }}
              </KitButton>
            </span>
          </template>
        </v-tooltip>
      </div>
    </template>

    <div class="bt-body" :class="{ 'bt-body--detail': !!selected }">
      <!-- Task list -->
      <div class="bt-list">
        <div class="px-3 pt-1 pb-2 d-flex align-center ga-2">
          <KitTextField
            v-model="searchText"
            size="sm"
            prefix-icon="mdi-magnify"
            :placeholder="t('bt.searchPlaceholder')"
            clearable
            class="flex-grow-1"
            @clear="searchText = ''"
          />
          <KitSelect v-model="statusFilter" size="sm" :items="statusOptions" class="bt-filter" />
        </div>
        <div v-if="entries.length" class="bt-entry-list pa-2">
          <template
            v-for="entry in entries"
            :key="entry.type === 'task' ? entry.task.id : 'win:' + entry.window.id"
          >
            <button
              v-if="entry.type === 'task'"
              type="button"
              class="bt-entry"
              :class="{ 'is-active': selectedId === entry.task.id }"
              @click="selectEntry(entry.task.id)"
            >
              <div class="bt-entry__main">
                <div class="bt-entry__head">
                  <span class="text-truncate font-weight-medium">{{ entry.task.name }}</span>
                  <KitChip
                    size="inline"
                    :tone="statusTone(entry.task.status)"
                    class="ml-auto bt-status-chip"
                  >
                    {{ statusLabel(entry.task.status) }}
                  </KitChip>
                </div>
                <div
                  v-if="entry.task.description"
                  class="text-caption on-surface-variant text-truncate mt-1"
                >
                  {{ entry.task.description }}
                </div>
                <div class="d-flex align-center ga-2 mt-1">
                  <span class="text-caption on-surface-variant">{{
                    kindLabel(entry.task.kind)
                  }}</span>
                  <span
                    v-if="entry.task.pid"
                    class="text-caption on-surface-variant font-family-mono"
                  >
                    pid {{ entry.task.pid }}
                  </span>
                  <span class="text-caption on-surface-variant ml-auto">{{
                    fmtElapsed(entry.task.startedAt, entry.task.endedAt, now)
                  }}</span>
                </div>
              </div>
              <div
                v-if="entry.task.status === 'running' && statsChips(entry.task.stats).length"
                class="d-flex flex-column align-end ga-1 flex-shrink-0"
              >
                <KitChip
                  v-for="c in statsChips(entry.task.stats)"
                  :key="c.icon"
                  size="inline"
                  :icon="c.icon"
                  class="bt-stat-chip"
                >
                  {{ c.text }}
                </KitChip>
              </div>
            </button>

            <button
              v-else
              type="button"
              class="bt-entry"
              :class="{ 'is-active': selectedId === 'win:' + entry.window.id }"
              @click="selectEntry('win:' + entry.window.id)"
            >
              <div class="bt-entry__main">
                <div class="bt-entry__head">
                  <v-icon size="small" class="on-surface-variant">mdi-apps</v-icon>
                  <span class="text-truncate font-weight-medium">{{ entry.window.id }}</span>
                  <KitChip size="inline" tone="info" class="ml-auto bt-status-chip">
                    {{ t('bt.kind.window') }}
                  </KitChip>
                </div>
                <div class="d-flex align-center ga-2 mt-1">
                  <span class="text-caption on-surface-variant">{{ entry.window.view }}</span>
                  <span class="text-caption on-surface-variant ml-auto"
                    >{{ entry.window.width }}×{{ entry.window.height }}</span
                  >
                </div>
              </div>
            </button>
          </template>
        </div>
        <KitEmpty
          v-if="statusFilter === 'window' && windows.length === 0"
          icon="mdi-apps"
          :title="t('bt.noWindows')"
          :description="t('bt.noWindowsText')"
          class="mt-8"
        />
        <KitEmpty
          v-else-if="tasks.length === 0 && windows.length === 0"
          icon="mdi-tray-full"
          :title="t('bt.empty')"
          :description="t('bt.emptyText')"
          class="mt-8"
        />
        <KitEmpty
          v-else-if="entries.length === 0"
          icon="mdi-magnify-close"
          :title="t('bt.noMatch')"
          :description="t('bt.noMatchText')"
          class="mt-8"
        />
      </div>

      <KitDivider vertical class="bt-vdivider" />

      <!-- Detail: console + interaction -->
      <div class="bt-detail">
        <!-- 窄屏主从布局：选中后只显示详情，这里是回列表的入口（宽屏隐藏） -->
        <div v-if="selected" class="bt-back px-2 pt-2">
          <KitButton variant="ghost" icon="mdi-arrow-left" @click="selectedId = null">
            {{ t('bt.back', '返回列表') }}
          </KitButton>
        </div>
        <template v-if="selected">
          <template v-if="selected.type === 'task'">
            <div class="bt-toolbar d-flex align-center ga-2 px-4 pt-3 pb-3 flex-wrap">
              <span class="text-subtitle-2 font-weight-medium">{{ selected.task.name }}</span>
              <KitChip size="inline" :tone="statusTone(selected.task.status)">
                {{ statusLabel(selected.task.status) }}
              </KitChip>

              <!-- Sub-page switcher for process tasks: 控制台 / 资源监控 -->
              <KitSegmented
                v-if="selected.task.kind === 'process'"
                v-model="activeTab"
                :options="tabOptions"
                size="sm"
                class="ml-2"
              />

              <div class="flex-grow-1" />

              <!-- view tools (icon-only, compact) - on console/view sub-page -->
              <div v-if="activeTab === 'view'" class="d-flex align-center ga-1">
                <v-tooltip :text="t('bt.clear')" location="bottom">
                  <template #activator="{ props: tp }">
                    <span v-bind="tp">
                      <KitButton
                        icon-only
                        size="sm"
                        variant="ghost"
                        icon="mdi-broom"
                        @click="clearConsole"
                      />
                    </span>
                  </template>
                </v-tooltip>
                <v-tooltip :text="t('bt.export')" location="bottom">
                  <template #activator="{ props: tp }">
                    <span v-bind="tp">
                      <KitButton
                        icon-only
                        size="sm"
                        variant="ghost"
                        icon="mdi-export"
                        :loading="exporting"
                        @click="exportConsole"
                      />
                    </span>
                  </template>
                </v-tooltip>
              </div>

              <!-- lifecycle actions (text buttons, separated) -->
              <div class="bt-actions d-flex align-center ga-2 flex-wrap">
                <KitButton
                  v-if="selected.task.kind === 'process'"
                  variant="tonal"
                  icon="mdi-restart"
                  :loading="busy"
                  @click="restartSelected"
                >
                  {{ t('bt.restart') }}
                </KitButton>
                <KitButton
                  v-if="selected.task.status === 'running'"
                  variant="tonal"
                  icon="mdi-stop-circle-outline"
                  :loading="busy"
                  @click="stopSelected"
                >
                  {{ selected.task.kind === 'job' ? t('bt.cancel') : t('bt.stop') }}
                </KitButton>
                <KitButton
                  v-if="selected.task.kind === 'process' && selected.task.status === 'running'"
                  variant="danger"
                  icon="mdi-close-octagon-outline"
                  @click="killSelected"
                >
                  {{ t('bt.kill') }}
                </KitButton>
                <KitButton
                  v-if="selected.task.status !== 'running'"
                  variant="tonal"
                  icon="mdi-archive-arrow-up-outline"
                  @click="removeSelected"
                >
                  {{ t('bt.remove') }}
                </KitButton>
              </div>
            </div>

            <div v-if="activeTab === 'view' && selected.task.command" class="px-4 pb-3">
              <span class="text-caption on-surface-variant font-family-mono bt-cmd">{{
                selected.task.command
              }}</span>
            </div>

            <KitDivider />

            <!-- Task view: resolved from the task's `view` id (default: log console).
                 Wrapped in a flex:1 min-height:0 container so the view fills the
                 remaining detail area without overflowing the dialog. -->
            <div v-if="selectedView && selected" class="bt-view">
              <!-- 1. Console / Custom View -->
              <component
                :is="selectedView.component"
                v-if="activeTab === 'view' || selected.task.kind !== 'process'"
                :key="selected.task.id"
                :task="selected.task"
                :messages="selectedMessages"
                v-bind="selectedView.props ?? {}"
              />
              <!-- 2. Resources Sub-Page View -->
              <BtResourceView
                v-else-if="activeTab === 'resources' && selected.task.kind === 'process'"
                :key="'res-' + selected.task.id"
                :task="selected.task"
              />
            </div>
          </template>

          <!-- Child window: its own management view (pin / frameless / rounded /
               minimize / maximize / close) replaces the task toolbar + console. -->
          <div v-else class="bt-winview">
            <BtWindowView :window="selected.window" />
          </div>
        </template>

        <div v-else class="d-flex flex-column align-center justify-center h-100 ga-2">
          <v-icon size="48" class="on-surface-variant">mdi-tray-full</v-icon>
          <span class="text-caption on-surface-variant">{{ t('bt.noSelect') }}</span>
        </div>
      </div>
    </div>

    <Teleport to="body">
      <div v-if="exportSnackOpen" class="bt-export-toast kit-popover" role="status">
        <v-icon icon="mdi-check-circle-outline" size="18" color="success" />
        <span>{{ exportSnackText }}</span>
      </div>
    </Teleport>
  </KitModal>
</template>

<style scoped>
.bt-export-toast {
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
.bt-body {
  height: min(620px, calc(var(--app-vh, 100vh) - 180px));
  min-height: 0;
  display: flex;
}
.bt-list {
  width: 320px;
  flex-shrink: 0;
  overflow-y: auto;
  border-right: 1px solid rgba(var(--v-theme-surface-bright), 0.12);
}
.bt-entry-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.bt-entry {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--kit-radius-md, 8px);
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease;
}
.bt-entry:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.bt-entry.is-active {
  background: rgba(var(--v-theme-primary), 0.14);
}
.bt-entry__main {
  flex: 1 1 auto;
  min-width: 0;
}
.bt-entry__head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.bt-detail {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.bt-back {
  display: none;
}
.bt-heading,
.bt-toolbar {
  flex-shrink: 0;
}
.bt-toolbar > .text-subtitle-2 {
  min-width: 0;
  overflow-wrap: anywhere;
}
/* 窄屏（手机 / 缩小的窗口）：主从布局——没选任务时只显示列表，选中后只显示详情 + 「返回列表」 */
@media (max-width: 720px) {
  .bt-heading {
    padding-inline: 12px !important;
    gap: 8px !important;
  }
  .bt-body {
    flex-direction: column;
  }
  .bt-list {
    width: 100%;
    flex: 1 1 auto;
    min-height: 0;
    border-right: 0;
  }
  .bt-vdivider {
    display: none;
  }
  .bt-body--detail .bt-list {
    display: none;
  }
  .bt-body:not(.bt-body--detail) .bt-detail {
    display: none;
  }
  .bt-back {
    display: block;
    flex-shrink: 0;
  }
}
/* The view container hands the task's view component a definite, bounded area:
   flex:1 fills the remaining detail height, min-height:0 lets it shrink, and
   overflow:hidden guarantees no view can ever push the whole dialog/page to
   scroll. The view component is responsible for scrolling its own content
   inside this box (a root with height:100% + internal overflow-y:auto), so
   any view — flex-rooted or plain block — adapts safely here. */
.bt-view {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
/* Same bounded container for the child-window management view. */
.bt-winview {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.bt-cmd {
  word-break: break-all;
}
.bt-console-wrap {
  flex: 1;
  min-height: 0;
  position: relative;
  margin: 0 16px 0 16px;
}
.bt-console {
  height: 100%;
  overflow-y: auto;
  background: rgba(var(--v-theme-surface), 0.35);
  border: 1px solid rgba(var(--v-theme-surface-bright), 0.16);
  border-radius: 12px;
  padding: 8px 10px;
  font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
  font-size: 0.8rem;
  line-height: 1.5;
}
.bt-line {
  color: rgba(var(--v-theme-on-surface), 0.92);
  white-space: pre-wrap;
  word-break: break-all;
}
.bt-line--err {
  color: rgb(var(--v-theme-error));
}
.bt-input-row {
  border-top: 1px solid rgba(var(--v-theme-surface-bright), 0.12);
}
.bt-stat-chip {
  max-width: 130px;
}
/* Chips in this panel get comfortable vertical padding — the default x-small
   density crams the label against the chip top/bottom. */
.bt-status-chip,
.bt-stat-chip,
.bt-title-chip {
  padding-block: 4px;
  min-height: 24px;
}
.bt-stat-chip {
  padding-inline: 8px;
}
.bt-filter {
  width: 96px;
  min-width: 96px;
  max-width: 96px;
  flex-shrink: 0;
}
.bt-filter :deep(.v-field) {
  min-height: 32px;
}
.bt-filter :deep(.v-field__field) {
  min-height: 32px;
}
.bt-filter :deep(.v-field__input) {
  justify-content: center;
  align-items: center;
  text-align: center;
  font-size: 0.85rem;
  line-height: 1;
}
.bt-filter :deep(.v-field__input input) {
  font-size: 0.85rem;
}
.bt-filter :deep(.v-field__append-inner .v-icon) {
  font-size: 0.85rem;
  opacity: 0.6;
}
.bt-filter :deep(.v-list-item__content) {
  text-align: center;
}
</style>

<!-- Global styles: the filter dropdown menu teleports to body (attach), so its
     item sizing must live outside the scoped scope. Compact so it never
     dominates the panel. -->
<style>
.bt-filter-menu {
  max-width: 120px;
  min-width: 96px;
}
.bt-filter-menu .v-list-item {
  min-height: 28px;
}
.bt-filter-menu .v-list-item-title {
  font-size: 0.78rem;
}
</style>

<!-- Global styles: v-dialog content teleports to <body>, so its overlay slot
     must be sized outside the scoped scope. The panel fills ~92% of the page.
     !important beats Vuetify's `.v-dialog > .v-overlay__content` max-height. -->
<style>
/* 高度用 --app-vh（手机上 100vh 比可见区域高，面板顶部会被顶出屏幕） */
.v-dialog > .bt-overlay {
  width: 90% !important;
  max-width: 1600px !important;
  height: calc(var(--app-vh, 100vh) * 0.92) !important;
  max-height: calc(var(--app-vh, 100vh) * 0.92) !important;
}
@media (max-width: 720px) {
  .v-dialog > .bt-overlay {
    margin: 12px 8px !important;
    width: calc(100% - 16px) !important;
    max-width: calc(100% - 16px) !important;
    height: calc(var(--app-vh, 100vh) - 24px) !important;
    max-height: calc(var(--app-vh, 100vh) - 24px) !important;
  }
}
</style>
