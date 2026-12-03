<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { KitButton, KitModal, KitProgress, KitTextField, useKitSurface } from '@ui/kit'
import { useI18n } from '@ui/i18n'
import type { Session } from '../types'

const props = defineProps<{
  /** 已按 updatedAt 倒序，分组只切段不重新排序 */
  sessions: Session[]
  activeSessionId: string | null
  /** 正在生成的会话 id，条目上显示脉冲点 */
  runningSessionIds: string[]
  /** 有多个助手时 = 当前助手名（显示「只看当前助手 / 全部助手」开关）；只有一个助手为 null */
  assistantFilter?: string | null
  /** 是否列出全部助手的会话 */
  showAllAssistants?: boolean
  /** 列出全部助手时，会话 id → 所属助手名 */
  assistantNames?: Record<string, string>
}>()

const emit = defineEmits<{
  (e: 'selectSession', id: string): void
  /** 搜索命中正文：打开会话并定位到命中的那条消息 */
  (e: 'openHit', sessionId: string, messageId: string): void
  (e: 'createSession'): void
  (e: 'deleteSession', id: string): void
  (e: 'renameSession', id: string, title: string): void
  (e: 'import'): void
  (e: 'toggleAllAssistants'): void
}>()

const lang = inject('cockpit:lang', ref('zh')) as Ref<string>
const { t, te } = useI18n(lang)

const search = ref('')
const deleteDialog = ref(false)
const sessionToDelete = ref<string | null>(null)

// 行内重命名：editingId = 正在编辑的会话 id（空 = 无编辑）
const editingId = ref<string | null>(null)
const editingTitle = ref('')

const openMenuId = ref<string | null>(null)
useKitSurface()

function toggleSessionMenu(id: string): void {
  openMenuId.value = openMenuId.value === id ? null : id
}
function onMenuDocPointerDown(e: PointerEvent): void {
  if (!openMenuId.value) return
  const target = e.target as HTMLElement | null
  if (!target?.closest('.session-menu-wrap')) openMenuId.value = null
}
function onMenuEsc(e: KeyboardEvent): void {
  if (e.key === 'Escape' && openMenuId.value) openMenuId.value = null
}

// 相对时间依赖时钟，列表存活期间定时刷新 now
const now = ref(Date.now())
let tickTimer: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  tickTimer = setInterval(() => {
    now.value = Date.now()
  }, 30_000)
  document.addEventListener('pointerdown', onMenuDocPointerDown)
  window.addEventListener('keydown', onMenuEsc)
})
onBeforeUnmount(() => {
  if (tickTimer !== null) clearInterval(tickTimer)
  document.removeEventListener('pointerdown', onMenuDocPointerDown)
  window.removeEventListener('keydown', onMenuEsc)
})

// v-text-field 聚焦后全选，方便直接覆盖输入
const vFocus = {
  mounted(el: HTMLElement): void {
    const input = el.querySelector('input')
    if (input instanceof HTMLInputElement) {
      input.focus()
      input.select()
    }
  }
}

// ---- 搜索：标题本地过滤 + 消息正文由主进程检索（防抖，≥ 2 个字符才查） ----
interface ContentHit {
  sessionId: string
  messageId: string
  role: 'user' | 'assistant'
  snippet: string
  matches: number
}
const contentHits = ref<Map<string, ContentHit>>(new Map())
const searching = ref(false)
let searchTimer: ReturnType<typeof setTimeout> | null = null
let searchSeq = 0
watch(search, (value) => {
  // 输入一变就作废正在执行的请求，而不是等下一次防抖回调才递增。
  const seq = ++searchSeq
  if (searchTimer) clearTimeout(searchTimer)
  contentHits.value = new Map()
  const q = (value ?? '').trim()
  if (q.length < 2) {
    searching.value = false
    return
  }
  searching.value = true
  searchTimer = setTimeout(async () => {
    try {
      const hits = (await window.cockpit.command('yaya.sessions-search', {
        query: q,
        limit: 50
      })) as ContentHit[]
      if (seq === searchSeq) contentHits.value = new Map(hits.map((h) => [h.sessionId, h]))
    } catch {
      if (seq === searchSeq) contentHits.value = new Map()
    } finally {
      if (seq === searchSeq) searching.value = false
    }
  }, 250)
})
onBeforeUnmount(() => {
  ++searchSeq
  if (searchTimer) clearTimeout(searchTimer)
})

const filteredSessions = computed(() => {
  const q = (search.value ?? '').trim().toLowerCase()
  if (!q) return props.sessions
  return props.sessions.filter(
    (s) => s.title.toLowerCase().includes(q) || contentHits.value.has(s.id)
  )
})

/** 片段按关键词切开，命中部分用 <mark>（纯文本拼接，不用 v-html） */
function highlight(text: string): { text: string; hit: boolean }[] {
  const q = (search.value ?? '').trim()
  if (!q) return [{ text, hit: false }]
  const out: { text: string; hit: boolean }[] = []
  const lower = text.toLowerCase()
  const needle = q.toLowerCase()
  let i = 0
  for (;;) {
    const at = lower.indexOf(needle, i)
    if (at < 0) break
    if (at > i) out.push({ text: text.slice(i, at), hit: false })
    out.push({ text: text.slice(at, at + q.length), hit: true })
    i = at + q.length
  }
  if (i < text.length) out.push({ text: text.slice(i), hit: false })
  return out
}

interface SessionGroup {
  label: string
  items: Session[]
}

const sessionGroups = computed<SessionGroup[]>(() => {
  const buckets: SessionGroup[] = [
    { label: t('yaya.sessions.group.today', '今天'), items: [] },
    { label: t('yaya.sessions.group.yesterday', '昨天'), items: [] },
    { label: t('yaya.sessions.group.week', '7 天内'), items: [] },
    { label: t('yaya.sessions.group.month', '30 天内'), items: [] },
    { label: t('yaya.sessions.group.earlier', '更早'), items: [] }
  ]
  const day = 86_400_000
  const today = startOfDay(now.value)
  const yesterday = today - day
  const week = today - 6 * day
  const month = today - 29 * day
  for (const s of filteredSessions.value) {
    const d = startOfDay(s.updatedAt)
    if (d >= today) buckets[0].items.push(s)
    else if (d >= yesterday) buckets[1].items.push(s)
    else if (d >= week) buckets[2].items.push(s)
    else if (d >= month) buckets[3].items.push(s)
    else buckets[4].items.push(s)
  }
  return buckets.filter((b) => b.items.length > 0)
})

const assistantToggleLabel = computed(() =>
  props.showAllAssistants
    ? t('yaya.sessions.showing_all', '正在显示全部助手的会话，点击只看当前助手')
    : te(
        'yaya.sessions.showing_one',
        { name: props.assistantFilter ?? '' },
        '只显示「{name}」的会话，点击显示全部助手'
      )
)

function startOfDay(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

function formatRelative(ts: number): string {
  const diff = Math.max(0, now.value - ts)
  if (diff < 60_000) return t('yaya.sessions.time.now', '刚刚')
  if (diff < 3_600_000) {
    return te('yaya.sessions.time.minutes', { n: String(Math.floor(diff / 60_000)) }, '{n} 分钟前')
  }
  if (diff < 86_400_000) {
    return te('yaya.sessions.time.hours', { n: String(Math.floor(diff / 3_600_000)) }, '{n} 小时前')
  }
  const d = new Date(ts)
  return te(
    'yaya.sessions.time.date',
    { m: String(d.getMonth() + 1), d: String(d.getDate()) },
    '{m}/{d}'
  )
}

function isRunning(id: string): boolean {
  return props.runningSessionIds.includes(id)
}

function onItemClick(s: Session): void {
  if (editingId.value === s.id) return
  if (editingId.value) commitRename()
  const hit = contentHits.value.get(s.id)
  if (hit) emit('openHit', s.id, hit.messageId)
  else emit('selectSession', s.id)
}

function startRename(s: Session): void {
  openMenuId.value = null
  editingId.value = s.id
  editingTitle.value = s.title
}

function commitRename(): void {
  const id = editingId.value
  const title = editingTitle.value.trim()
  editingId.value = null
  if (!id || !title) return
  if (props.sessions.find((s) => s.id === id)?.title === title) return
  emit('renameSession', id, title)
}

function cancelRename(): void {
  editingId.value = null
}

function confirmDelete(id: string): void {
  openMenuId.value = null
  sessionToDelete.value = id
  deleteDialog.value = true
}

function doDelete(): void {
  const id = sessionToDelete.value
  sessionToDelete.value = null
  deleteDialog.value = false
  if (id) emit('deleteSession', id)
}
</script>

<template>
  <div class="session-drawer-content d-flex flex-column h-100 pa-2.5">
    <!-- 头部：标题 + 导入 / 新建 -->
    <div class="d-flex align-center ga-1.5 flex-shrink-0 pb-2">
      <span class="text-subtitle-2 font-weight-bold">{{ t('yaya.sessions.title', '会话') }}</span>
      <div class="flex-grow-1" />
      <KitButton
        icon-only
        size="sm"
        variant="ghost"
        icon="mdi-import"
        :title="
          t('yaya.sessions.import_any', '导入聊天记录（ChatGPT / Claude / DeepSeek / Rikkahub）')
        "
        :aria-label="
          t('yaya.sessions.import_any', '导入聊天记录（ChatGPT / Claude / DeepSeek / Rikkahub）')
        "
        @click="emit('import')"
      />
      <KitButton
        v-if="assistantFilter"
        icon-only
        size="sm"
        :variant="showAllAssistants ? 'tonal' : 'ghost'"
        :icon="showAllAssistants ? 'mdi-account-multiple' : 'mdi-account-filter-outline'"
        :active="!!showAllAssistants"
        :title="assistantToggleLabel"
        :aria-label="assistantToggleLabel"
        :aria-pressed="!!showAllAssistants"
        @click="emit('toggleAllAssistants')"
      />
      <KitButton size="sm" variant="tonal" icon="mdi-plus" @click="emit('createSession')">
        {{ t('yaya.sessions.new', '新建') }}
      </KitButton>
    </div>

    <!-- 搜索框 -->
    <div class="session-search-wrap flex-shrink-0 mb-2">
      <KitTextField
        v-model="search"
        size="sm"
        class="session-search"
        prefix-icon="mdi-magnify"
        :placeholder="t('yaya.sessions.search_content', '搜索标题或内容…')"
        clearable
      />
      <KitProgress v-if="searching" indeterminate :height="3" class="mt-1" />
    </div>

    <!-- 按时间分组的会话列表，只有这一区滚动 -->
    <div class="session-scroll-list flex-grow-1 overflow-y-auto">
      <div class="session-list">
        <template v-for="(group, gi) in sessionGroups" :key="group.label">
          <div
            class="session-group-label text-caption font-weight-medium text-medium-emphasis"
            :class="{ 'session-group-first': gi === 0 }"
          >
            {{ group.label }}
          </div>

          <div
            v-for="s in group.items"
            :key="s.id"
            class="session-item"
            :class="{ 'is-active': s.id === activeSessionId }"
            @click="onItemClick(s)"
          >
            <div class="session-item-body">
              <template v-if="editingId === s.id">
                <KitTextField
                  v-model="editingTitle"
                  v-focus
                  size="sm"
                  class="session-rename-field"
                  :placeholder="t('yaya.sessions.renamePlaceholder', '会话标题')"
                  @keyup.enter="commitRename"
                  @keyup.esc="cancelRename"
                  @blur="commitRename"
                  @click.stop
                />
              </template>
              <template v-else>
                <div class="session-item-title text-body-2 font-weight-medium text-truncate">
                  {{ s.title }}
                </div>
                <div v-if="contentHits.get(s.id)" class="session-hit text-medium-emphasis">
                  <span
                    v-for="(part, pi) in highlight(contentHits.get(s.id)!.snippet)"
                    :key="pi"
                    :class="{ 'hit-mark': part.hit }"
                    >{{ part.text }}</span
                  >
                </div>
                <div
                  class="session-item-sub text-caption text-medium-emphasis d-flex align-center ga-1"
                >
                  <span
                    v-if="isRunning(s.id)"
                    class="session-running-dot"
                    :title="t('yaya.sessions.running', '生成中')"
                    :aria-label="t('yaya.sessions.running', '生成中')"
                  />
                  <span>{{ formatRelative(s.updatedAt) }}</span>
                  <span v-if="assistantNames?.[s.id]" class="session-assistant text-truncate">
                    · {{ assistantNames[s.id] }}
                  </span>
                  <span v-if="isRunning(s.id)">{{ t('yaya.sessions.running', '生成中') }}</span>
                  <span v-if="(contentHits.get(s.id)?.matches ?? 0) > 1">
                    ·
                    {{
                      te(
                        'yaya.sessions.matches',
                        { n: String(contentHits.get(s.id)!.matches) },
                        '{n} 处匹配'
                      )
                    }}
                  </span>
                </div>
              </template>
            </div>

            <div v-if="editingId !== s.id" class="session-menu-wrap" @click.stop>
              <KitButton
                icon-only
                size="sm"
                variant="ghost"
                icon="mdi-dots-vertical"
                class="session-menu-btn"
                :aria-expanded="openMenuId === s.id"
                :title="t('yaya.sessions.menu', '会话操作')"
                :aria-label="t('yaya.sessions.menu', '会话操作')"
                @click="toggleSessionMenu(s.id)"
              />
              <div v-if="openMenuId === s.id" class="session-menu-pop kit-popover" role="menu">
                <button
                  type="button"
                  class="session-menu-item"
                  role="menuitem"
                  @click="startRename(s)"
                >
                  <v-icon icon="mdi-pencil-outline" size="18" />
                  <span>{{ t('yaya.sessions.rename', '重命名') }}</span>
                </button>
                <button
                  type="button"
                  class="session-menu-item is-danger"
                  role="menuitem"
                  @click="confirmDelete(s.id)"
                >
                  <v-icon icon="mdi-delete-outline" size="18" />
                  <span>{{ t('yaya.sessions.delete', '删除') }}</span>
                </button>
              </div>
            </div>
          </div>
        </template>
      </div>

      <!-- 空状态：整个列表为空 / 搜索无结果 -->
      <div
        v-if="sessions.length === 0"
        class="session-empty text-caption text-medium-emphasis text-center"
      >
        <v-icon icon="mdi-chat-plus-outline" size="28" class="mb-2" />
        <div v-if="assistantFilter && !showAllAssistants">
          {{
            te(
              'yaya.sessions.empty_assistant',
              { name: assistantFilter },
              '「{name}」还没有会话，点右上角「新建」开始对话'
            )
          }}
        </div>
        <div v-else>{{ t('yaya.sessions.empty', '暂无会话，点右上角「新建」开始对话') }}</div>
      </div>
      <div
        v-else-if="sessionGroups.length === 0"
        class="session-empty text-caption text-medium-emphasis text-center"
      >
        <v-icon icon="mdi-magnify" size="28" class="mb-2" />
        <div>{{ t('yaya.sessions.emptySearch', '没有匹配的会话') }}</div>
      </div>
    </div>

    <!-- 删除确认 -->
    <KitModal
      v-model="deleteDialog"
      :max-width="400"
      :title="t('yaya.sessions.deleteTitle', '删除会话')"
    >
      <div class="text-body-2 text-medium-emphasis">
        {{ t('yaya.sessions.deleteBody', '确定要彻底删除该会话及其所有分支吗？此操作不可恢复。') }}
      </div>
      <template #footer>
        <KitButton variant="ghost" @click="deleteDialog = false">
          {{ t('yaya.sessions.cancel', '取消') }}
        </KitButton>
        <KitButton variant="danger" @click="doDelete">
          {{ t('yaya.sessions.delete', '删除') }}
        </KitButton>
      </template>
    </KitModal>
  </div>
</template>

<style scoped>
.session-drawer-content {
  /* 底色由外层抽屉提供，这里保持全透明 */
  background: transparent;
}

/* Vuetify 的 .v-input 自带 flex: 1 1 auto，放在纵向 flex 列里会被撑满整列 */
.session-search {
  flex: 0 0 auto !important;
}
.session-hit {
  font-size: 0.78rem;
  line-height: 1.4;
  margin: 2px 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}
.hit-mark {
  color: rgb(var(--v-theme-primary));
  font-weight: 600;
}
.session-search :deep(.v-field) {
  border-radius: 8px;
}

.session-scroll-list {
  min-height: 0;
}

.session-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.session-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--kit-radius-md, 8px);
  cursor: pointer;
  transition: background-color 0.15s ease;
}
.session-item:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.session-item.is-active {
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
}
.session-item-body {
  flex: 1 1 auto;
  min-width: 0;
}
.session-menu-wrap {
  position: relative;
  flex: 0 0 auto;
}
.session-menu-pop {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 40;
  min-width: 176px;
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.session-menu-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 12px;
  border: 0;
  border-radius: var(--kit-radius-sm, 6px);
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  font: inherit;
  font-size: 0.875rem;
  text-align: left;
  cursor: pointer;
}
.session-menu-item:hover {
  background: rgba(var(--v-theme-on-surface), 0.08);
}
.session-menu-item.is-danger {
  color: rgb(var(--v-theme-error));
}

.session-group-label {
  padding: 14px 4px 4px;
}

.session-group-first {
  padding-top: 2px;
}

/* 生成中会话的脉冲指示点 */
.session-assistant {
  min-width: 0;
}

.session-running-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: rgb(var(--v-theme-primary));
  animation: session-dot-pulse 1.4s ease-in-out infinite;
  flex-shrink: 0;
}

@keyframes session-dot-pulse {
  0%,
  100% {
    opacity: 0.4;
    transform: scale(0.8);
  }
  50% {
    opacity: 1;
    transform: scale(1.2);
  }
}

@media (prefers-reduced-motion: reduce) {
  .session-running-dot {
    animation: none;
    opacity: 1;
  }
}

/* 手机抽屉约 85vw：加大行高与菜单热区，别挤 */
@media (max-width: 720px) {
  .session-item {
    min-height: 56px;
  }

  .session-menu-btn {
    width: 40px !important;
    height: 40px !important;
  }
}
</style>
