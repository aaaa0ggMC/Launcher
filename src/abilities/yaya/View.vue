<script setup lang="ts">
import {
  computed,
  inject,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onMounted,
  ref,
  watch
} from 'vue'
import { KitButton, KitDivider, KitModal, useKitSurface } from '@ui/kit'
import { useI18n } from '../../main/ui/i18n'
import { useSettings } from '../../main/ui/composables/settings'
import { DrawerSwipe } from '../../main/ui/composables/drawer-swipe'
import { copyExportText, pickExportTarget } from '../../main/ui/composables/export'
import './components/pop.css'
import type {
  Session,
  MessageNode,
  ApprovalScope,
  MessageAttachment,
  ReasoningEffort,
  SearchMode,
  YayaAssistant,
  YayaConfig,
  WorkflowInfo
} from './types'
import type { WorkflowSnapshot } from './services/loop/types'
import { buildTurnsReusing, mergeNodes, type Turn } from './components/turns'
import ChatSessionList from './components/ChatSessionList.vue'
import TtsPlayer from './plugins/speech/TtsPlayer.vue'
import { tts } from './plugins/speech/player'
import UserMessage from './components/UserMessage.vue'
import AssistantTurn from './components/AssistantTurn.vue'
import ChatInputBox from './components/ChatInputBox.vue'
import ModelSelectDialog from './components/ModelSelectDialog.vue'
import MessageMenu from './components/MessageMenu.vue'
import UsageDialog from './components/UsageDialog.vue'
import ConversationTree from './components/tree/ConversationTree.vue'
import SelectTextDialog from './components/SelectTextDialog.vue'
import type { TreeTurn } from './types'
import type { ContextState } from './services/context'
import ContextMarker from './components/ContextMarker.vue'
import AvatarBadge from './components/AvatarBadge.vue'
import { modelMonogram } from './profile'
import { normalizeSearchMode } from './services/search-mode'
import { supportsBuiltinSearch } from './services/providers/builtin-search'
import {
  bottomStrips,
  ensurePluginMap,
  messageActions,
  setPluginAssistant
} from './components/plugin-ui-registry'
import {
  assistantConfig,
  DEFAULT_ASSISTANT_ID,
  findAssistant,
  sessionAssistantId,
  sessionOwnerId
} from './assistants'
import type { MessageMenuItem, MessageMenuRequest } from './components/message-menu'
import type { MessageAction, MessageActionContext } from './components/plugin-ui'

// 名字必须与 App.vue keep-alive 的 include（`cockpit-<能力 id>`）一致——
// 以前叫 cockpit-yaya-view 匹配不上，YAYA 从不进缓存：每次进页都重新挂载、
// 整个会话重载一次（B1「每次都加载」与 B2「返回按钮刷新」同根）
defineOptions({ name: 'cockpit-yaya' })

const lang = inject('cockpit:lang', ref('zh'))
const { t, te } = useI18n(lang)
const settings = useSettings()

/** 原始配置（含助手列表）；页面读的 `config` 是当前会话的助手叠加后的生效配置 */
const rawConfig = ref<YayaConfig | null>(null)
const sessions = ref<Session[]>([])
/** null = 新对话草稿（首次发送 / 添加附件时才真正创建会话，避免空会话堆积） */
const activeSessionId = ref<string | null>(null)
const messages = ref<MessageNode[]>([])
const runningIds = ref<string[]>([])
const snapshot = ref<WorkflowSnapshot | null>(null)
const draft = ref('')
const showModelSelect = ref(false)
const showUsage = ref(false)
const showTree = ref(false)
/** 「选择文字」弹窗（手机上长按被菜单占用，在这里自由选择一段复制） */
const selectText = ref<{ text: string; fullText?: string } | null>(null)
const loadingMessages = ref(false)
const notice = ref<{ text: string; error?: boolean } | null>(null)
const workflows = ref<WorkflowInfo[]>([])
/** 新对话草稿里选的工作流（会话创建时带上） */
const draftWorkflow = ref<string | null>(null)
const draftReasoning = ref<ReasoningEffort | null>(null)
const draftSearch = ref<SearchMode | null>(null)
const composerExpanded = ref(false)
const menuRequest = ref<MessageMenuRequest | null>(null)
/** 正在编辑的已发送消息：内容载入底部输入框，发送时从它的父节点开新分支 */
const editTarget = ref<MessageNode | null>(null)
const pendingDelete = ref<{ messageId: string; kind: 'user' | 'assistant' } | null>(null)

const shellEl = ref<HTMLElement | null>(null)
const scrollEl = ref<HTMLElement | null>(null)
const inputRef = ref<{
  focus: () => void
  acceptShare: (share: { paths?: string[]; text?: string; error?: string }) => Promise<void>
  loadForEdit: (message: {
    text: string
    attachments: MessageAttachment[]
    mentions: { ref: string; label: string; kind: string }[]
  }) => void
} | null>(null)

// ---- 布局：按容器宽度（不是窗口宽度）决定侧栏常驻还是弹出 ----
const shellWidth = ref(1200)
const wide = computed(() => shellWidth.value >= 900)
const sidebarPinned = ref(true)
const drawerOpen = ref(false)
const sidebarVisible = computed(() => (wide.value ? sidebarPinned.value : drawerOpen.value))
let ro: ResizeObserver | null = null

function toggleSidebar(): void {
  if (wide.value) sidebarPinned.value = !sidebarPinned.value
  else drawerOpen.value = !drawerOpen.value
}

// ---- 窄屏弹出侧栏：单指向左划收回（与外壳侧栏同一套手势判定，竖向滚动不受影响） ----
// 手势挂在抽屉和遮罩两处：遮罩盖住的主区（屏幕右侧）也要能左划收回，
// 不然只有抽屉本体那一长条能划，别处划不动。
const drawerSwipe = new DrawerSwipe()
const drawerDragX = ref(0)
const drawerDragging = ref(false)
const drawerWidth = ref(1)
const asideEl = ref<HTMLElement | null>(null)
let drawerBlockClick = false

function resetDrawerSwipe(): void {
  drawerSwipe.reset()
  drawerDragX.value = 0
  drawerDragging.value = false
}

function onDrawerPointerDown(e: PointerEvent): void {
  if (wide.value || !drawerOpen.value || e.button !== 0) return
  if ((e.target as Element).closest('input, textarea, [contenteditable="true"]')) return
  drawerBlockClick = false
  // 测量一律以抽屉为准（遮罩也走这套处理，宽度语义不能跟着变）
  const el = asideEl.value
  if (!el) return
  const width = el.getBoundingClientRect().width
  drawerWidth.value = el.offsetWidth || 1
  drawerSwipe.down(e.pointerId, e.clientX, e.clientY, width, e.timeStamp)
  drawerDragging.value = false
  drawerDragX.value = 0
}

function onDrawerPointerMove(e: PointerEvent): void {
  const state = drawerSwipe.move(e.pointerId, e.clientX, e.clientY)
  if (!state) return
  const el = asideEl.value
  if (!el) return
  const width = el.getBoundingClientRect().width
  // 页面可能被缩放：屏幕位移换回元素自身坐标
  const scale = width > 0 ? el.offsetWidth / width : 1
  drawerDragging.value = state.dragging
  drawerDragX.value = state.offset * scale
  if (state.dragging) {
    drawerBlockClick = true
    e.preventDefault()
    const target = e.currentTarget as HTMLElement
    if (!target.hasPointerCapture(e.pointerId)) target.setPointerCapture(e.pointerId)
  }
}

function onDrawerPointerEnd(e: PointerEvent): void {
  // 子元素被夺走捕获时也会冒泡一个 lostpointercapture，我们自己的捕获还在
  if (e.type === 'lostpointercapture' && e.target !== e.currentTarget) return
  const result = drawerSwipe.end(e.pointerId, e.timeStamp, e.type !== 'pointerup')
  drawerDragging.value = false
  drawerDragX.value = 0
  if (result.close) drawerOpen.value = false
}

/** 划过之后吞掉随后的 click，免得松手时点开了手指下的会话 */
function onDrawerClick(e: MouseEvent): void {
  if (!drawerBlockClick || e.detail === 0) return
  drawerBlockClick = false
  e.preventDefault()
  e.stopImmediatePropagation()
}

const drawerStyle = computed(() =>
  drawerDragging.value
    ? { transform: `translateX(${drawerDragX.value}px)`, transition: 'none' }
    : undefined
)
/** 遮罩跟着手指变淡 */
const scrimStyle = computed(() =>
  drawerDragging.value
    ? {
        opacity: String(Math.max(0, 1 + drawerDragX.value / drawerWidth.value)),
        transition: 'none'
      }
    : undefined
)

watch([drawerOpen, wide], resetDrawerSwipe)

// ---- 窄屏：快速右划打开会话侧栏 ----
// 全区判定（抽屉开着才是左划收回，关着才认右划开），两个避让：
//   1. 最左 OPEN_EDGE_MARGIN px 留给外壳侧栏的边缘手势，不抢；
//   2. 正在划文字选择时让位——选择会被滑动延长，检查按下时与触发时各一次。
// 慢划 / 快甩都要能触发：横划交给 JS 之前，浏览器会在 ~20px 处把手势当成滚动
// 接管掉（pointercancel，见下方 .yaya-shell 的 touch-action），44px 的门槛根本攒不到，
// 于是只有「一步跨过 44px」的快甩才碰巧能开。门槛与角度放宽到日常手划的范围。
const OPEN_EDGE_MARGIN = 24
const OPEN_TRIGGER_PX = 32
let openSwipeId: number | null = null
let openSwipeX = 0
let openSwipeY = 0
let openSwipeFired = false
let openBlockClick = false

function selectingText(): boolean {
  const sel = window.getSelection?.()
  return !!sel && !sel.isCollapsed && sel.toString().length > 0
}

function onShellPointerDown(e: PointerEvent): void {
  if (e.pointerType === 'mouse' || wide.value || drawerOpen.value || e.button !== 0) return
  if (e.clientX < OPEN_EDGE_MARGIN) return
  if ((e.target as Element).closest('input, textarea, [contenteditable="true"]')) return
  if (selectingText()) return
  openSwipeId = e.pointerId
  openSwipeX = e.clientX
  openSwipeY = e.clientY
  openSwipeFired = false
}

function onShellPointerMove(e: PointerEvent): void {
  if (openSwipeId !== e.pointerId || openSwipeFired) return
  const dx = e.clientX - openSwipeX
  const dy = Math.abs(e.clientY - openSwipeY)
  // 横向主导才算划屏（竖向留给消息列表滚动——那种手势浏览器自己接管并发 pointercancel）
  if (dx < OPEN_TRIGGER_PX || dx < dy * 1.25) return
  // 触发前再查一次：滑到一半开始/正在进行文字选择就放弃
  if (selectingText()) {
    openSwipeId = null
    return
  }
  openSwipeFired = true
  openBlockClick = true
  drawerOpen.value = true
}

function onShellPointerEnd(e: PointerEvent): void {
  if (openSwipeId !== e.pointerId) return
  openSwipeId = null
}

/** 手势开栏后吞掉随后补发的 click，免得点开手指下的建议 / 消息 */
function onShellClick(e: MouseEvent): void {
  if (!openBlockClick || e.detail === 0) return
  openBlockClick = false
  e.preventDefault()
  e.stopImmediatePropagation()
}

// 这个标志只对「手势开栏后紧跟的那次 click」有效：抽屉一关就作废。左划收回 /
// 程序化关闭时并没有 click 经过这里（程序化 .click() 还因 detail===0 直接放过），
// 标志挂着会让用户下一次真实点按被白吃一次（表现为「关掉后第一次点没反应」）。
watch(drawerOpen, (open) => {
  if (!open) openBlockClick = false
})

// ---- 派生状态 ----
const activeSession = computed(() => sessions.value.find((s) => s.id === activeSessionId.value))
/** 当前会话的助手；新对话 = 活动助手 */
const currentAssistantId = computed(() =>
  activeSession.value
    ? sessionAssistantId(activeSession.value)
    : rawConfig.value?.activeAssistantId || DEFAULT_ASSISTANT_ID
)
const currentAssistant = computed(() =>
  rawConfig.value ? findAssistant(rawConfig.value, currentAssistantId.value) : undefined
)
const config = computed<YayaConfig | null>(() =>
  rawConfig.value ? assistantConfig(rawConfig.value, currentAssistantId.value) : null
)
const assistantName = computed(() => config.value?.assistantName?.trim() || 'YAYA')

// ---- 会话列表按助手过滤：默认只列当前助手的会话，开关打开后列出全部助手的 ----
const ALL_ASSISTANTS_KEY = 'yaya-sessions-all-assistants'
function readAllAssistants(): boolean {
  try {
    return localStorage.getItem(ALL_ASSISTANTS_KEY) === '1'
  } catch {
    return false
  }
}
const showAllAssistants = ref(readAllAssistants())
function toggleAllAssistants(): void {
  showAllAssistants.value = !showAllAssistants.value
  try {
    localStorage.setItem(ALL_ASSISTANTS_KEY, showAllAssistants.value ? '1' : '0')
  } catch {
    /* 存不了就只在本次生效 */
  }
}
const multiAssistant = computed(() => (rawConfig.value?.assistants?.length ?? 0) > 1)
/** 过滤用的助手 id（被删的助手已退回第一个，与会话归属同一口径） */
const filterAssistantId = computed(() =>
  rawConfig.value ? (findAssistant(rawConfig.value, currentAssistantId.value)?.id ?? null) : null
)
// 插件开关按助手生效：朗读按钮、输入框扩展等界面门控跟着当前会话的助手走
watch(filterAssistantId, (id) => setPluginAssistant(id), { immediate: true })
const visibleSessions = computed(() => {
  const cfg = rawConfig.value
  if (!cfg || !multiAssistant.value || showAllAssistants.value) return sessions.value
  return sessions.value.filter((s) => sessionOwnerId(cfg, s) === filterAssistantId.value)
})
/** 列出全部助手时，每个会话条目标上所属助手名 */
const sessionAssistantNames = computed<Record<string, string>>(() => {
  const cfg = rawConfig.value
  if (!cfg || !multiAssistant.value || !showAllAssistants.value) return {}
  const out: Record<string, string> = {}
  for (const s of sessions.value) {
    out[s.id] = findAssistant(cfg, sessionOwnerId(cfg, s))?.assistantName?.trim() || 'YAYA'
  }
  return out
})

// 外壳 App bar 标题 / 侧栏条目跟随助手名（默认名就恢复能力原名）
const setShellTitle = inject<(id: string, title: string | null) => void>(
  'cockpit:set-title',
  () => {}
)
watch(assistantName, (name) => setShellTitle('yaya', name === 'YAYA' ? null : name))
/** 上下文管理的切点（设置里关掉时不显示） */
const contextBoundary = computed<ContextState | null>(() => {
  if (!config.value?.context?.mode || config.value.context.mode === 'off') return null
  const st = (activeSession.value?.meta as { context?: ContextState } | undefined)?.context
  return st?.boundaryId ? st : null
})
async function resetContext(): Promise<void> {
  const id = activeSessionId.value
  if (!id) return
  try {
    await window.cockpit.command('yaya.context-reset', { session: id })
  } catch (e) {
    console.warn('[yaya] context reset failed', e)
  }
}
const isRunning = computed(
  () => !!activeSessionId.value && runningIds.value.includes(activeSessionId.value)
)
// 复用未变化的轮次对象：刷新时只有真正变化的轮次重渲染
let prevTurns: Turn[] = []
const turns = computed(() => (prevTurns = buildTurnsReusing(messages.value, prevTurns)))
const lastTurnKey = computed(() => turns.value[turns.value.length - 1]?.key)
/** 用户在标题栏头像上暂停了本会话的运行 */
const isPaused = computed(() => isRunning.value && snapshot.value?.status === 'paused')
/** 模型请求出错、等待自动重试：倒计时每半秒刷新一次（只在有重试时跑） */
const retry = computed(() => (isRunning.value ? (snapshot.value?.retry ?? null) : null))
const retryNow = ref(Date.now())
let retryTicker = 0
watch(
  retry,
  (r) => {
    window.clearInterval(retryTicker)
    retryTicker = 0
    retryNow.value = Date.now()
    if (r) retryTicker = window.setInterval(() => (retryNow.value = Date.now()), 500)
  },
  { immediate: true }
)
const retryText = computed(() => {
  const r = retry.value
  if (!r) return ''
  const left = Math.ceil((r.at - retryNow.value) / 1000)
  const vars = { n: String(r.attempt), max: String(r.max), s: String(left) }
  return left > 0
    ? te('yaya.retry_wait', vars, '请求出错，{s} 秒后自动重试（{n}/{max}）')
    : te('yaya.retry_now', vars, '正在重试（{n}/{max}）…')
})
async function controlRun(action: 'pause' | 'resume' | 'stop'): Promise<void> {
  if (!activeSessionId.value) return
  const session = activeSessionId.value
  if (action === 'stop') await window.cockpit.command('yaya.workflow-abort', { session })
  else await window.cockpit.command('yaya.workflow-control', { session, action })
}

const pendingApprovalId = computed(() =>
  isRunning.value && snapshot.value?.status === 'waiting_approval'
    ? (snapshot.value.pendingApprovalTool?.id ?? null)
    : null
)
const currentModel = computed(() => activeSession.value?.model || config.value?.activeModel || '')
const currentProviderId = computed(
  () => activeSession.value?.providerId || config.value?.activeProviderId || ''
)
const currentProviderName = computed(
  () => config.value?.providers.find((p) => p.id === currentProviderId.value)?.name ?? ''
)
const sessionTitle = computed(() => activeSession.value?.title || t('yaya.new_chat', '新对话'))

/** 过程卡片收起时预览的步数（设置项「收起时显示最近几步」，0 = 完全折叠） */
const processPreviewSteps = computed(() => {
  const v = config.value?.processPreviewSteps
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(5, Math.max(0, Math.round(v))) : 1
})

/**
 * 当前会话的工作流：会话自己的选择 → 草稿选择 → 助手的默认 → 全局默认 → agent。
 * 列表已加载时跳过不可用的（插件工作流的插件被关了），与运行时的回落一致。
 */
const currentWorkflowId = computed({
  get: () => {
    const chain = [
      activeSession.value?.meta?.workflow as string | undefined,
      draftWorkflow.value,
      config.value?.defaultWorkflow,
      rawConfig.value?.defaultWorkflow,
      'agent'
    ].filter((x): x is string => !!x)
    if (!workflows.value.length) return chain[0]
    return chain.find((id) => workflows.value.some((w) => w.id === id)) ?? 'agent'
  },
  set: (id: string) => {
    const s = activeSession.value
    if (!s) {
      draftWorkflow.value = id
      return
    }
    s.meta = { ...(s.meta ?? {}), workflow: id }
    window.cockpit.command('yaya.session-update', { id: s.id, workflow: id }).catch((e) => {
      showNotice(errText(e), true)
    })
  }
})

/** 当前会话的思考强度：会话自己的选择 → 草稿选择 → 设置里的默认 → default（不发参数） */
const currentReasoning = computed<ReasoningEffort>({
  get: () =>
    (activeSession.value?.meta?.reasoning as ReasoningEffort | undefined) ||
    draftReasoning.value ||
    config.value?.reasoningEffort ||
    'default',
  set: (v: ReasoningEffort) => {
    const s = activeSession.value
    if (!s) {
      draftReasoning.value = v
      return
    }
    s.meta = { ...(s.meta ?? {}), reasoning: v }
    window.cockpit.command('yaya.session-update', { id: s.id, reasoning: v }).catch((e) => {
      showNotice(errText(e), true)
    })
  }
})

/** 联网搜索：会话自己的选择 → 草稿选择 → 助手 / 设置里的默认 → generic（GenericSearch 插件） */
const currentSearchMode = computed<SearchMode>({
  get: () =>
    normalizeSearchMode(
      activeSession.value?.meta?.search ?? draftSearch.value ?? config.value?.searchMode
    ),
  set: (v: SearchMode) => {
    const s = activeSession.value
    if (!s) {
      draftSearch.value = v
      return
    }
    s.meta = { ...(s.meta ?? {}), search: v }
    window.cockpit.command('yaya.session-update', { id: s.id, search: v }).catch((e) => {
      showNotice(errText(e), true)
    })
  }
})
/** 当前模型有没有自带搜索（没有就不显示切换，照旧用 GenericSearch） */
const builtinSearchAvailable = computed(() =>
  supportsBuiltinSearch(
    config.value?.providers.find((p) => p.id === currentProviderId.value),
    currentModel.value
  )
)

// ---- 滚动：贴底时跟随，用户上翻后不打扰 ----
// 按「方向」判断用户意图，而不是按离底部的距离：流式输出时每帧都在把视图拉回底部，
// 手指刚往上拖几十像素（还在 80px 阈值内）就会被下一帧拉回去，永远翻不上去。
const stickToBottom = ref(true)
let lastScrollTop = 0
function onScroll(): void {
  const el = scrollEl.value
  if (!el) return
  const dist = el.scrollHeight - el.scrollTop - el.clientHeight
  if (dist < 4) stickToBottom.value = true
  else if (el.scrollTop < lastScrollTop - 1) stickToBottom.value = false
  else if (dist < 80 && el.scrollTop > lastScrollTop) stickToBottom.value = true
  lastScrollTop = el.scrollTop
  if (el.scrollTop < 400) void loadOlder()
}
/** 鼠标滚轮向上：立即停止跟随（内容还不够长、不会触发 scroll 时也生效） */
function onWheel(ev: WheelEvent): void {
  if (ev.deltaY < 0) stickToBottom.value = false
}
let scrollFrame = 0
async function scrollToBottom(force = false): Promise<void> {
  if (force) stickToBottom.value = true
  await nextTick()
  if (scrollFrame) return
  // 同一帧里的多次请求（每个 token 一次）合并成一次布局
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0
    const el = scrollEl.value
    if (el && stickToBottom.value) {
      el.scrollTop = el.scrollHeight
      lastScrollTop = el.scrollTop
    }
  })
}

/**
 * 滚动容器尺寸变化（键盘弹出 / 收起、窗口缩放）时重新贴底（B6）：
 * 用户本来就在底部，视口被挤压后滚动位置不会自己跟随——底部内容会被推出视野，
 * 「出现滚动条却没滚到底」。只在贴底状态下跟随，用户上翻时绝不打扰。
 */
let scrollRO: ResizeObserver | null = null
watch(
  scrollEl,
  (el) => {
    scrollRO?.disconnect()
    scrollRO = null
    if (!el) return
    scrollRO = new ResizeObserver(() => {
      if (stickToBottom.value) void scrollToBottom()
    })
    scrollRO.observe(el)
  },
  { immediate: true }
)

// ---- 数据加载 ----
async function loadConfig(): Promise<void> {
  try {
    rawConfig.value = (await window.cockpit.command('yaya.config-get')) as YayaConfig
  } catch (e) {
    console.error('[yaya] load config failed', e)
  }
}

/** 工作流列表按当前助手过滤（插件注入的工作流只在插件对这个助手启用时出现） */
let workflowsSeq = 0
async function loadWorkflows(): Promise<void> {
  const seq = ++workflowsSeq
  try {
    const list = (await window.cockpit.command('yaya.workflows-list', {
      assistant: currentAssistantId.value
    })) as WorkflowInfo[]
    if (seq === workflowsSeq) workflows.value = list
  } catch {
    if (seq === workflowsSeq) workflows.value = []
  }
}
watch(currentAssistantId, () => void loadWorkflows())

async function loadSessions(): Promise<void> {
  try {
    sessions.value = (await window.cockpit.command('yaya.sessions', {
      activeSession: activeSessionId.value || undefined
    })) as Session[]
    if (activeSessionId.value && !activeSession.value) activeSessionId.value = null
  } catch (e) {
    console.error('[yaya] load sessions failed', e)
  }
}

// ---- 长会话滑动窗口：只加载最后若干轮，滚到顶部再往前加载 ----
/** 首次加载 / 向上翻页的轮数（按用户消息计） */
const WINDOW_TURNS = 20
const hasMore = ref(false)
const loadingOlder = ref(false)

interface BranchWindow {
  messages: MessageNode[]
  hasMore: boolean
}
function fetchWindow(
  session: string,
  limit: number,
  before?: string,
  include?: string
): Promise<BranchWindow> {
  return window.cockpit.command('yaya.messages-branch', {
    session,
    limit,
    ...(before ? { before } : {}),
    ...(include ? { include } : {})
  }) as Promise<BranchWindow>
}
function userTurnCount(): number {
  return messages.value.reduce((n, m) => (m.role === 'user' ? n + 1 : n), 0)
}

let loadSeq = 0
/** 整个窗口重新加载（切会话 / 切分支 / 删除后）；同一会话里保留已经翻出来的轮数 */
async function loadMessages(): Promise<void> {
  const id = activeSessionId.value
  if (!id) {
    messages.value = []
    hasMore.value = false
    return
  }
  const seq = ++loadSeq
  flushChunks()
  try {
    const limit = Math.max(WINDOW_TURNS, userTurnCount())
    const win = await fetchWindow(id, limit)
    if (seq !== loadSeq || id !== activeSessionId.value) return
    messages.value = mergeNodes(messages.value, win.messages)
    hasMore.value = win.hasMore
    void scrollToBottom()
    void fillViewport()
  } catch (e) {
    console.error('[yaya] load messages failed', e)
  }
}

/**
 * 运行中的增量刷新：只重新拉最后两轮，拼回窗口末尾（未变化的节点复用旧对象）。
 * 拼不上（分支变了）就整窗重载。
 */
async function refreshTail(): Promise<void> {
  const id = activeSessionId.value
  if (!id) return
  if (!messages.value.length) return loadMessages()
  const seq = ++loadSeq
  flushChunks()
  try {
    const win = await fetchWindow(id, 2)
    if (seq !== loadSeq || id !== activeSessionId.value) return
    const first = win.messages[0]
    const at = first ? messages.value.findIndex((m) => m.id === first.id) : -1
    if (at < 0) {
      void loadMessages()
      return
    }
    messages.value = [
      ...messages.value.slice(0, at),
      ...mergeNodes(messages.value.slice(at), win.messages)
    ]
    void scrollToBottom()
  } catch (e) {
    console.error('[yaya] refresh failed', e)
  }
}

/** 向上翻页：保持当前看到的内容不跳 */
async function loadOlder(): Promise<void> {
  const id = activeSessionId.value
  const first = messages.value[0]
  if (!id || !first || !hasMore.value || loadingOlder.value) return
  loadingOlder.value = true
  try {
    const win = await fetchWindow(id, WINDOW_TURNS, first.id)
    if (id !== activeSessionId.value || messages.value[0]?.id !== first.id) return
    const el = scrollEl.value
    const fromBottom = el ? el.scrollHeight - el.scrollTop : 0
    messages.value = [...win.messages, ...messages.value]
    hasMore.value = win.hasMore
    await nextTick()
    // 浏览器的滚动锚定可能已经补偿过：按「离底部的距离不变」写回，两种情况都对
    if (el) {
      el.scrollTop = el.scrollHeight - fromBottom
      lastScrollTop = el.scrollTop
    }
  } catch (e) {
    console.error('[yaya] load older failed', e)
  } finally {
    loadingOlder.value = false
  }
  void fillViewport()
}

// ---- 跳转到某条消息（搜索命中 / 用量统计）：目标在窗口外就把窗口往前扩到它 ----
/** 重新加载窗口并保证包含目标；返回目标是否在当前分支上 */
async function loadAround(messageId: string): Promise<boolean> {
  const id = activeSessionId.value
  if (!id) return false
  const seq = ++loadSeq
  flushChunks()
  const win = await fetchWindow(id, Math.max(WINDOW_TURNS, userTurnCount()), undefined, messageId)
  if (seq !== loadSeq || id !== activeSessionId.value) return false
  messages.value = mergeNodes(messages.value, win.messages)
  hasMore.value = win.hasMore
  return win.messages.some((m) => m.id === messageId)
}

function turnHas(turn: Turn, id: string): boolean {
  if (turn.kind === 'user') return turn.message.id === id
  return turn.steps.some((m) => m.id === id) || turn.orphanResults.some((m) => m.id === id)
}

let flashTimer = 0
async function jumpToMessage(sessionId: string, messageId: string): Promise<void> {
  try {
    if (sessionId !== activeSessionId.value) await selectSession(sessionId)
    else drawerOpen.value = false
    if (activeSessionId.value !== sessionId) return
    if (!messages.value.some((m) => m.id === messageId) && !(await loadAround(messageId))) {
      // 不在当前分支：切到它所在的分支（走到该分支最新的进展）再加载
      await window.cockpit.command('yaya.session-switch-leaf', {
        session: sessionId,
        leaf: messageId
      })
      if (!(await loadAround(messageId))) {
        showNotice(t('yaya.jump_not_found', '找不到这条消息，可能已被删除'), true)
        return
      }
    }
  } catch (e) {
    showNotice(errText(e), true)
    return
  }
  await nextTick()
  const turn = turns.value.find((x) => turnHas(x, messageId))
  const el = turn
    ? scrollEl.value?.querySelector<HTMLElement>(`[data-turn-key="${CSS.escape(turn.key)}"]`)
    : null
  if (!el) return
  stickToBottom.value = false
  el.scrollIntoView({ block: 'center' })
  // content-visibility: auto 的轮次先按估计高度排版，渲染后位置会变：下一帧再对一次
  requestAnimationFrame(() => {
    el.scrollIntoView({ block: 'center' })
    lastScrollTop = scrollEl.value?.scrollTop ?? 0
  })
  el.classList.remove('jump-flash')
  void el.offsetWidth
  el.classList.add('jump-flash')
  window.clearTimeout(flashTimer)
  flashTimer = window.setTimeout(() => el.classList.remove('jump-flash'), 2200)
}

/** 内容还撑不满一屏时（不会触发滚动事件）继续往前加载 */
async function fillViewport(): Promise<void> {
  await nextTick()
  const el = scrollEl.value
  if (el && hasMore.value && el.scrollHeight <= el.clientHeight + 400) void loadOlder()
}

let reloadTimer: ReturnType<typeof setTimeout> | null = null
function scheduleReload(): void {
  if (reloadTimer) return
  reloadTimer = setTimeout(() => {
    reloadTimer = null
    void refreshTail()
  }, 120)
}

/** 断线重连 / 页面回到前台：重新同步运行状态与消息（期间错过的推送不会补发） */
async function resync(): Promise<void> {
  try {
    runningIds.value = ((await window.cockpit.command('yaya.workflow-running')) ?? []) as string[]
  } catch {
    /* 下次事件再同步 */
  }
  await Promise.all([refreshTail(), refreshSnapshot()])
}

let snapshotSeq = 0
async function refreshSnapshot(): Promise<void> {
  const seq = ++snapshotSeq
  const id = activeSessionId.value
  if (!id) {
    snapshot.value = null
    return
  }
  try {
    const result = (await window.cockpit.command('yaya.workflow-snapshot', {
      session: id
    })) as WorkflowSnapshot | null
    if (seq === snapshotSeq && id === activeSessionId.value) snapshot.value = result
  } catch {
    if (seq === snapshotSeq && id === activeSessionId.value) snapshot.value = null
  }
}

async function selectSession(id: string): Promise<void> {
  drawerOpen.value = false
  if (id === activeSessionId.value) return
  activeSessionId.value = id
  snapshot.value = null
  messages.value = []
  hasMore.value = false
  pendingChunks.clear()
  loadingMessages.value = true
  await Promise.all([loadMessages(), refreshSnapshot()])
  if (id !== activeSessionId.value) return
  loadingMessages.value = false
  void scrollToBottom(true)
}

function assistantAvatar(a: YayaAssistant): {
  image: string
  monogram: { text: string; hue: number } | null
} {
  const mode = a.profile?.assistantAvatarMode
  return {
    image: mode === 'custom' ? a.profile?.assistantAvatar || '' : '',
    monogram:
      mode === 'model' ? modelMonogram(a.activeModel || rawConfig.value?.activeModel || '') : null
  }
}

/**
 * 切换助手：记成新对话默认用的助手，并开一个新对话
 * （对话一旦开始就固定用它的助手，旧对话不受影响）
 */
async function switchAssistant(id: string): Promise<void> {
  if (!rawConfig.value) return
  if (activeSession.value) newChat()
  if (rawConfig.value.activeAssistantId !== id) {
    rawConfig.value.activeAssistantId = id
    await saveConfig()
  }
}

function newChat(): void {
  ++loadSeq
  ++snapshotSeq
  drawerOpen.value = false
  activeSessionId.value = null
  messages.value = []
  hasMore.value = false
  snapshot.value = null
  loadingMessages.value = false
  draftWorkflow.value = null
  // 触屏上不自动聚焦：会立刻弹出键盘、整页重排，用户想打字自己点输入框
  if (!matchMedia('(pointer: coarse)').matches) void nextTick(() => inputRef.value?.focus())
}

async function ensureSession(): Promise<string> {
  if (activeSessionId.value) return activeSessionId.value
  const s = (await window.cockpit.command('yaya.session-create', {
    title: t('yaya.new_chat', '新对话'),
    assistant: currentAssistantId.value,
    model: config.value?.activeModel,
    provider: config.value?.activeProviderId,
    workflow: draftWorkflow.value || undefined,
    reasoning: draftReasoning.value || undefined,
    search: draftSearch.value || undefined
  })) as Session
  sessions.value.unshift(s)
  activeSessionId.value = s.id
  return s.id
}

// ---- 发送 / 控制 ----
async function handleSend(
  prompt: string,
  attachments: MessageAttachment[],
  mentions: string[] = []
): Promise<void> {
  if (editTarget.value) return sendEdit(editTarget.value, prompt, attachments, mentions)
  try {
    const firstMessage = !activeSessionId.value || messages.value.length === 0
    const id = await ensureSession()
    if (firstMessage) {
      // #Secret("…") 的内容不能进标题（标题是明文存的）
      const title = (
        prompt
          .replace(/#Secret\(\s*("(?:[^"\\]|\\.)*"|“[^”]*”|'(?:[^'\\]|\\.)*')\s*\)/g, '🔒')
          .replace(/#Secret\(.*/g, '🔒') ||
        attachments[0]?.name ||
        ''
      )
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 40)
      if (title) {
        await window.cockpit.command('yaya.session-update', { id, title })
        const s = sessions.value.find((x) => x.id === id)
        if (s) s.title = title
      }
    }
    await window.cockpit.command('yaya.workflow-start', {
      session: id,
      prompt,
      attachments,
      ...(mentions.length ? { mentions } : {})
    })
    markRunning(id)
    await refreshTail()
    void scrollToBottom(true)
  } catch (e) {
    showNotice(te('yaya.send_failed', { error: errText(e) }, '发送失败：{error}'), true)
  }
}

/** 编辑：把消息的文字 / 附件 / 点名载入底部输入框，在那里改完再发 */
function startEdit(message: MessageNode): void {
  if (isRunning.value || !inputRef.value) return
  editTarget.value = message
  inputRef.value.loadForEdit({
    text: message.content,
    attachments: JSON.parse(JSON.stringify(message.attachments ?? [])),
    mentions: messageMentionRecords(message)
  })
}

async function sendEdit(
  message: MessageNode,
  prompt: string,
  attachments: MessageAttachment[],
  mentions: string[]
): Promise<void> {
  if (!activeSessionId.value) return
  editTarget.value = null
  try {
    await window.cockpit.command('yaya.workflow-start', {
      session: activeSessionId.value,
      prompt,
      attachments,
      parent: message.parentId,
      ...(mentions.length ? { mentions } : {})
    })
    markRunning(activeSessionId.value)
    await loadMessages()
    void scrollToBottom(true)
  } catch (e) {
    showNotice(te('yaya.send_failed', { error: errText(e) }, '发送失败：{error}'), true)
  }
}

watch(activeSessionId, () => (editTarget.value = null))

async function handleRegenerate(fromMessageId: string): Promise<void> {
  if (!activeSessionId.value) return
  try {
    await window.cockpit.command('yaya.workflow-regenerate', {
      session: activeSessionId.value,
      message: fromMessageId
    })
    markRunning(activeSessionId.value)
    await loadMessages()
    void scrollToBottom(true)
  } catch (e) {
    showNotice(errText(e), true)
  }
}

async function handleAbort(): Promise<void> {
  if (!activeSessionId.value) return
  await window.cockpit.command('yaya.workflow-abort', { session: activeSessionId.value })
  runningIds.value = runningIds.value.filter((x) => x !== activeSessionId.value)
  await refreshTail()
}

async function handleApprove(
  approved: boolean,
  reason?: string,
  scope?: ApprovalScope
): Promise<void> {
  if (!activeSessionId.value) return
  await window.cockpit.command('yaya.workflow-approve', {
    session: activeSessionId.value,
    approved,
    ...(reason ? { reason } : {}),
    ...(scope ? { scope } : {})
  })
}

function messageMentionRecords(
  message: MessageNode
): { ref: string; label: string; kind: string }[] {
  const list = message.meta?.mentions
  if (!Array.isArray(list)) return []
  return list
    .map((m) => m as { ref?: unknown; label?: unknown; kind?: unknown })
    .filter((m): m is { ref: string; label?: unknown; kind?: unknown } => typeof m.ref === 'string')
    .map((m) => ({
      ref: m.ref,
      label: typeof m.label === 'string' ? m.label : m.ref,
      kind: typeof m.kind === 'string' ? m.kind : 'builtin'
    }))
}

/** 本对话被 @ 点名强制启用的插件 / 工具 */
const sessionMentionList = computed(() => {
  const list = activeSession.value?.meta?.mentions
  return Array.isArray(list) ? (list as { ref: string; label: string }[]) : []
})

const assistantMenuOpen = ref(false)
const moreMenuOpen = ref(false)
const sessionMentionsOpen = ref(false)
useKitSurface()

function toggleYayaMenu(which: 'assistant' | 'more'): void {
  assistantMenuOpen.value = which === 'assistant' ? !assistantMenuOpen.value : false
  moreMenuOpen.value = which === 'more' ? !moreMenuOpen.value : false
  if (!moreMenuOpen.value) sessionMentionsOpen.value = false
}
function pickYayaAssistant(id: string): void {
  assistantMenuOpen.value = false
  void switchAssistant(id)
}
function openAssistantSettings(): void {
  assistantMenuOpen.value = false
  settings.open('yaya')
}
function runMoreAction(fn: () => void): void {
  moreMenuOpen.value = false
  fn()
}
function onYayaDocDown(e: PointerEvent): void {
  if (!assistantMenuOpen.value && !moreMenuOpen.value) return
  const target = e.target as HTMLElement | null
  if (!target?.closest('.yaya-pop-wrap')) {
    assistantMenuOpen.value = false
    moreMenuOpen.value = false
  }
}
function onYayaMenuEsc(e: KeyboardEvent): void {
  if (e.key === 'Escape' && (assistantMenuOpen.value || moreMenuOpen.value)) {
    assistantMenuOpen.value = false
    moreMenuOpen.value = false
  }
}

async function removeSessionMention(ref: string): Promise<void> {
  const s = activeSession.value
  if (!s) return
  const list = (await window.cockpit.command('yaya.session-mentions', {
    id: s.id,
    remove: ref
  })) as unknown[]
  s.meta = { ...(s.meta ?? {}), mentions: list }
}

/** 本对话「都允许」免确认的工具 */
const approvedTools = computed(() => {
  const list = activeSession.value?.meta?.approvedTools
  return Array.isArray(list) ? (list as string[]) : []
})
async function clearApprovedTools(): Promise<void> {
  const s = activeSession.value
  if (!s) return
  await window.cockpit.command('yaya.session-approved-tools', { id: s.id, clear: true })
  s.meta = { ...(s.meta ?? {}), approvedTools: [] }
  showNotice(t('yaya.approved_cleared', '已撤销本对话的免确认，之后会重新询问'))
}

async function handleSwitchBranch(messageId: string): Promise<void> {
  if (!activeSessionId.value) return
  try {
    await window.cockpit.command('yaya.session-switch-leaf', {
      session: activeSessionId.value,
      leaf: messageId
    })
    await loadMessages()
  } catch (e) {
    showNotice(errText(e), true)
  }
}

/** 对话树：查看某条分支（走到它最新的进展） */
async function treeView(turn: TreeTurn): Promise<void> {
  await handleSwitchBranch(turn.endId)
  void scrollToBottom(true)
}

/**
 * 对话树：从某个节点开新分支。回答 → 停在这轮回答末尾（下一条消息接在后面）；
 * 提问 → 回到它之前，并把原问题放回输入框（改完再发 = 新分支）。原来的对话都保留。
 */
async function treeBranch(turn: TreeTurn, parentEnd: string | null): Promise<void> {
  const session = activeSessionId.value
  if (!session) return
  try {
    let prefill: string | null = null
    if (turn.kind === 'user') {
      const msg = (await window.cockpit.command('yaya.message-get', {
        session,
        id: turn.id
      })) as { content: string }
      prefill = msg.content
    }
    await window.cockpit.command('yaya.session-switch-leaf', {
      session,
      leaf: turn.kind === 'user' ? (parentEnd ?? 'root') : turn.endId,
      exact: true
    })
    messages.value = []
    hasMore.value = false
    await loadMessages()
    void scrollToBottom(true)
    if (prefill !== null) {
      draft.value = prefill
      if (!matchMedia('(pointer: coarse)').matches) inputRef.value?.focus()
    }
    showNotice(
      t(
        'yaya.tree.branched',
        '已回到这里：接下来发送的消息会开一条新分支，原来的对话保留在对话树里'
      )
    )
  } catch (e) {
    showNotice(errText(e), true)
  }
}

async function handleDelete(id: string): Promise<void> {
  await window.cockpit.command('yaya.session-delete', { id })
  sessions.value = sessions.value.filter((s) => s.id !== id)
  if (activeSessionId.value === id) newChat()
}

async function handleRename(id: string, title: string): Promise<void> {
  await window.cockpit.command('yaya.session-update', { id, title })
  const s = sessions.value.find((x) => x.id === id)
  if (s) s.title = title
}

async function handleImport(): Promise<void> {
  const path = await window.cockpit.pickFile({
    title: t(
      'yaya.import_title_any',
      '选择要导入的文件（ChatGPT / Claude / DeepSeek 导出，Rikkahub 备份）'
    ),
    filters: [
      { name: t('yaya.import_filter', '聊天记录导出'), extensions: ['json', 'zip', 'db'] },
      { name: 'JSON', extensions: ['json'] }
    ]
  })
  if (!path) return
  try {
    await window.cockpit.command('yaya.import', { path })
    showNotice(t('yaya.import_started', '已开始导入，进度见后台任务面板'))
  } catch (e) {
    showNotice(errText(e), true)
  }
}

async function exportSession(format: 'md' | 'jsonl'): Promise<void> {
  if (!activeSessionId.value) return
  const ext = format === 'md' ? 'md' : 'jsonl'
  const base = (activeSession.value?.title || 'chat').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60)
  const target = await pickExportTarget({
    title: t('yaya.export_title', '导出会话'),
    defaultPath: `${base}.${ext}`,
    filters: [{ name: ext.toUpperCase(), extensions: [ext] }]
  })
  if (!target) return
  try {
    if (target.kind === 'clipboard') {
      const res = (await window.cockpit.command('yaya.session-export', {
        session: activeSessionId.value,
        format
      })) as { ok: boolean; content?: string; error?: string }
      if (!res.ok) throw new Error(res.error)
      await copyExportText(res.content ?? '')
      showNotice(t('yaya.exported_clipboard', '已复制到剪贴板'))
      return
    }
    await window.cockpit.command('yaya.session-export-file', {
      session: activeSessionId.value,
      format,
      out: target.path
    })
    showNotice(te('yaya.exported', { path: target.path }, '已导出到 {path}'))
  } catch (e) {
    showNotice(errText(e), true)
  }
}

async function handleModelSelect(payload: { model: string; providerId: string }): Promise<void> {
  const { model, providerId } = payload
  if (activeSessionId.value) {
    await window.cockpit.command('yaya.session-update', {
      id: activeSessionId.value,
      model,
      provider: providerId
    })
    const s = sessions.value.find((x) => x.id === activeSessionId.value)
    if (s) {
      s.model = model
      s.providerId = providerId
    }
  }
  // 同时作为这个助手之后新对话的模型
  const assistant = currentAssistant.value
  if (assistant) {
    assistant.activeModel = model
    assistant.activeProviderId = providerId
    await saveConfig()
  }
}

async function handleAddCustomModel(payload: { model: string; providerId: string }): Promise<void> {
  const provider = rawConfig.value?.providers.find((p) => p.id === payload.providerId)
  if (!provider || provider.models.includes(payload.model)) return
  provider.models.push(payload.model)
  await saveConfig()
}

async function saveConfig(): Promise<void> {
  if (!rawConfig.value) return
  try {
    await window.cockpit.command('yaya.config-save', {
      config: JSON.parse(JSON.stringify(rawConfig.value))
    })
  } catch (e) {
    showNotice(errText(e), true)
  }
}

// ---- 消息右键 / 长按菜单 ----
/** 插件回答操作（朗读等）的上下文：与 AssistantTurn 底部操作栏读同一段文字 */
function messageActionCtx(req: MessageMenuRequest): MessageActionContext {
  return {
    sessionId: req.sessionId,
    messageId: req.messageId,
    role: 'assistant',
    text: req.answerText ?? req.text
  }
}
function messageActionLabel(a: MessageAction, ctx: MessageActionContext): string {
  if ((a.active?.(ctx) ?? false) && a.activeLabel)
    return a.activeLabelKey ? t(a.activeLabelKey, a.activeLabel) : a.activeLabel
  return a.labelKey ? t(a.labelKey, a.label) : a.label
}
function messageActionIcon(a: MessageAction, ctx: MessageActionContext): string {
  return (a.active?.(ctx) ?? false) && a.activeIcon ? a.activeIcon : a.icon
}

const menuItems = computed<MessageMenuItem[]>(() => {
  const req = menuRequest.value
  if (!req) return []
  const items: MessageMenuItem[] = []
  // 点「⋮」打开的：底部操作栏就在旁边，其中已显示的动作（复制 / 重新生成 / 插件操作）不再进菜单
  const fromButton = req.via === 'button'
  if (req.selection.trim())
    items.push({
      key: 'copy-selection',
      icon: 'mdi-selection',
      label: t('yaya.menu.copy_selection', '复制选中内容')
    })
  if (!fromButton)
    items.push({
      key: 'copy',
      icon: 'mdi-content-copy',
      label:
        req.kind === 'user' ? t('yaya.copy', '复制') : t('yaya.menu.copy_markdown', '复制 Markdown')
    })
  if (req.kind === 'assistant' && req.fullText && req.fullText !== req.text)
    items.push({
      key: 'copy-full',
      icon: 'mdi-content-copy',
      label: t('yaya.menu.copy_full', '复制完整过程（含思考与工具调用）')
    })
  items.push({
    key: 'select-text',
    icon: 'mdi-format-text',
    label: t('yaya.menu.select_text', '选择文字')
  })
  if (req.kind === 'user') {
    if (!fromButton)
      items.push({
        key: 'edit',
        icon: 'mdi-pencil-outline',
        label: t('yaya.edit', '编辑并重新发送'),
        disabled: isRunning.value
      })
  } else {
    if (!fromButton)
      items.push({
        key: 'regenerate',
        icon: 'mdi-refresh',
        label: t('yaya.regenerate', '重新生成'),
        disabled: isRunning.value
      })
    // 插件注入的回答操作（如「朗读」）：右键 / 长按时把底部操作栏的动作也放进菜单
    if (!fromButton) {
      const ctx = messageActionCtx(req)
      for (const { pluginId, action } of messageActions.value) {
        if (action.visible?.(ctx) ?? true)
          items.push({
            key: `plugin:${pluginId}:${action.id}`,
            icon: messageActionIcon(action, ctx),
            label: messageActionLabel(action, ctx)
          })
      }
    }
  }
  items.push({
    key: 'delete',
    icon: 'mdi-delete-outline',
    label:
      req.kind === 'user'
        ? t('yaya.menu.delete_from_here', '删除此消息及之后的对话')
        : t('yaya.menu.delete_answer', '删除这个回答'),
    danger: true,
    divider: true,
    disabled: isRunning.value
  })
  return items
})

async function onMenuSelect(key: string): Promise<void> {
  const req = menuRequest.value
  menuRequest.value = null
  if (!req) return
  // 插件注入的操作（如「朗读」）：与底部操作栏按钮同一套调用
  if (key.startsWith('plugin:')) {
    const rest = key.slice('plugin:'.length)
    const sep = rest.indexOf(':')
    const pluginId = sep > 0 ? rest.slice(0, sep) : rest
    const actionId = sep > 0 ? rest.slice(sep + 1) : ''
    const found = messageActions.value.find(
      (m) => m.pluginId === pluginId && m.action.id === actionId
    )
    if (found) {
      void Promise.resolve()
        .then(() => found.action.run(messageActionCtx(req)))
        .catch((e: unknown) => console.warn('[yaya] message action failed', found.action.id, e))
    }
    return
  }
  switch (key) {
    case 'copy-selection':
      await window.cockpit.copyText(req.selection)
      break
    case 'copy':
      await window.cockpit.copyText(req.text)
      break
    case 'copy-full':
      await window.cockpit.copyText(req.fullText ?? req.text)
      break
    case 'select-text':
      selectText.value = { text: req.text, fullText: req.fullText }
      break
    case 'edit':
      {
        const target = messages.value.find((m) => m.id === req.messageId)
        if (target) startEdit(target)
      }
      break
    case 'regenerate':
      await handleRegenerate(req.messageId)
      break
    case 'delete':
      pendingDelete.value = { messageId: req.messageId, kind: req.kind }
      break
  }
}

async function confirmDelete(): Promise<void> {
  const target = pendingDelete.value
  pendingDelete.value = null
  if (!target || !activeSessionId.value) return
  try {
    await window.cockpit.command('yaya.message-delete', {
      session: activeSessionId.value,
      id: target.messageId
    })
    await loadMessages()
  } catch (e) {
    showNotice(errText(e), true)
  }
}

function openSettings(): void {
  settings.open('yaya')
}

const suggestions = computed(() => [
  { icon: 'mdi-monitor-dashboard', text: t('yaya.suggest.system', '看看这台电脑现在的状态') },
  { icon: 'mdi-console-line', text: t('yaya.suggest.commands', '你能调用哪些 Cockpit 命令？') },
  { icon: 'mdi-folder-search-outline', text: t('yaya.suggest.files', '帮我整理下载目录里的文件') },
  { icon: 'mdi-web', text: t('yaya.suggest.web', '读一下这个网页并总结要点：') }
])
function useSuggestion(text: string): void {
  draft.value = text
  inputRef.value?.focus()
}

// ---- 小工具 ----
function markRunning(id: string): void {
  if (!runningIds.value.includes(id)) runningIds.value = [...runningIds.value, id]
}
function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}
let noticeTimer: ReturnType<typeof setTimeout> | null = null
function showNotice(text: string, error = false): void {
  notice.value = { text, error }
  if (noticeTimer) clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => (notice.value = null), error ? 8000 : 4000)
}

// ---- 流式事件 ----
interface ChunkEvent {
  sessionId: string
  messageId: string
  offset: number
}
/**
 * 按 offset 追加：重复的块忽略，有缺口就重拉（拉取结果已叠加主进程缓冲）。
 * token 先攒在 `pendingChunks`，每 ~50ms 合并写入一次——每个 token 都改响应式数据会让
 * 整段回答每秒重渲染几十次。
 */
interface PendingChunk {
  node: MessageNode
  field: 'content' | 'reasoningContent'
  /** 攒的文本应该接在 node[field] 的哪个长度上 */
  base: number
  text: string
}
const pendingChunks = new Map<string, PendingChunk>()
let chunkTimer: ReturnType<typeof setTimeout> | null = null

function applyChunk(p: ChunkEvent, field: 'content' | 'reasoningContent', chunk: string): void {
  if (p.sessionId !== activeSessionId.value) return
  const target = messages.value.find((m) => m.id === p.messageId)
  if (!target) return scheduleReload()
  const key = `${p.messageId}:${field}`
  let pend = pendingChunks.get(key)
  if (pend && pend.node !== target) {
    pendingChunks.delete(key)
    pend = undefined
  }
  const length = (target[field] ?? '').length + (pend?.text.length ?? 0)
  if (length === p.offset) {
    if (pend) pend.text += chunk
    else
      pendingChunks.set(key, {
        node: target,
        field,
        base: (target[field] ?? '').length,
        text: chunk
      })
    if (!chunkTimer) chunkTimer = setTimeout(flushChunks, 50)
  } else if (length < p.offset) {
    scheduleReload()
  }
}

function flushChunks(): void {
  if (chunkTimer) clearTimeout(chunkTimer)
  chunkTimer = null
  for (const pend of pendingChunks.values()) {
    const current = pend.node[pend.field] ?? ''
    // 节点已被刷新替换 / 内容对不上：丢弃，刷新结果里已经包含主进程缓冲
    if (current.length !== pend.base || !messages.value.includes(pend.node)) continue
    pend.node[pend.field] = current + pend.text
    if (pend.node.status === 'pending') pend.node.status = 'streaming'
  }
  pendingChunks.clear()
  void scrollToBottom()
}

const unsubs: (() => void)[] = []

/** 分享到达时输入框可能还没挂载：先存着，输入框出现再交 */
let pendingShare: { paths?: string[]; text?: string } | null = null
function flushShare(): void {
  if (!pendingShare || !inputRef.value) return
  const share = pendingShare
  pendingShare = null
  void inputRef.value.acceptShare(share)
}
watch(inputRef, flushShare)

let pendingActivationSession: string | null = null
let activationReady = false
function onActivate(target: unknown): void {
  // 安卓 App 的系统分享（外壳经 shareTarget 交付）：放进当前对话的输入框
  const share = (target as { share?: unknown } | null)?.share
  if (share && typeof share === 'object') {
    pendingShare = share as { paths?: string[]; text?: string }
    void nextTick(flushShare)
    return
  }
  const id = (target as { session?: unknown } | null)?.session
  if (typeof id !== 'string' || !id) return
  pendingActivationSession = id
  if (activationReady) void loadSessions().then(() => selectSession(id))
}
defineExpose({ onActivate })

onMounted(async () => {
  ensurePluginMap()
  if (shellEl.value) {
    ro = new ResizeObserver((entries) => {
      shellWidth.value = entries[0].contentRect.width
    })
    ro.observe(shellEl.value)
  }

  unsubs.push(
    window.cockpit.on('cockpit:yaya-token', (payload: unknown) => {
      const p = payload as ChunkEvent & { token: string }
      applyChunk(p, 'content', p.token)
    }),
    window.cockpit.on('cockpit:yaya-reasoning', (payload: unknown) => {
      const p = payload as ChunkEvent & { reasoning: string }
      applyChunk(p, 'reasoningContent', p.reasoning)
    }),
    window.cockpit.on('cockpit:yaya-loop', (payload: unknown) => {
      const s = payload as WorkflowSnapshot
      if (s.sessionId !== activeSessionId.value) return
      ++snapshotSeq // 推送比已发出的快照请求更新，旧响应不能把状态倒退。
      snapshot.value = s
      scheduleReload()
    }),
    window.cockpit.on('cockpit:yaya-running', (payload: unknown) => {
      runningIds.value = (payload as { sessionIds: string[] }).sessionIds
    }),
    window.cockpit.on('cockpit:yaya-config-changed', (payload: unknown) => {
      rawConfig.value = payload as YayaConfig
      // 插件开关可能变了：插件注入的工作流跟着出现 / 消失
      void loadWorkflows()
    }),
    window.cockpit.on('cockpit:yaya-plugins-changed', () => void loadWorkflows()),
    window.cockpit.on('cockpit:yaya-sessions-changed', () => {
      void loadSessions()
    }),
    window.cockpit.on('cockpit:yaya-context-changed', (payload: unknown) => {
      const p = payload as { sessionId: string; state: ContextState | null }
      sessions.value = sessions.value.map((s) => {
        if (s.id !== p.sessionId) return s
        const meta = { ...(s.meta ?? {}) } as Record<string, unknown>
        if (p.state) meta.context = p.state
        else delete meta.context
        return { ...s, meta }
      })
    }),
    // 表情回应变化（AI 经 react_to_user 点的、其他窗口取消的）：改消息节点，
    // 消息下面的回应条即时刷新——以前广播发了但这里没接，跨端的表情永远不显示
    window.cockpit.on('cockpit:yaya-reactions', (payload: unknown) => {
      const p = payload as { message?: string; reactions?: unknown[] }
      if (!p.message) return
      const node = messages.value.find((m) => m.id === p.message)
      if (!node) return
      const meta = { ...(node.meta ?? {}) }
      if (p.reactions?.length) meta.reactions = p.reactions
      else delete meta.reactions
      node.meta = meta
    }),
    // 网页版事件流断线重连：期间的 token / 状态推送都丢了，重新同步
    window.cockpit.on('cockpit:host-reconnected', () => {
      void resync()
    })
  )
  document.addEventListener('visibilitychange', onVisibility)
  document.addEventListener('pointerdown', onYayaDocDown)
  window.addEventListener('keydown', onYayaMenuEsc)

  await Promise.all([loadConfig(), loadWorkflows()])
  await loadSessions()
  runningIds.value = ((await window.cockpit.command('yaya.workflow-running').catch(() => [])) ??
    []) as string[]
  // 默认打开最近的会话；没有会话就停在新对话
  activationReady = true
  if (pendingActivationSession) await selectSession(pendingActivationSession)
  else if (visibleSessions.value.length > 0) await selectSession(visibleSessions.value[0].id)
})

// keep-alive：从别的页面切回来时同步一次（离开期间可能错过了推送）
let mountedOnce = false
onActivated(() => {
  if (mountedOnce && activeSessionId.value) void resync()
  mountedOnce = true
})

function onVisibility(): void {
  if (document.visibilityState === 'visible' && activeSessionId.value) void resync()
}

onBeforeUnmount(() => {
  ++loadSeq
  ++snapshotSeq
  window.clearTimeout(flashTimer)
  window.clearInterval(retryTicker)
  for (const off of unsubs) off()
  document.removeEventListener('visibilitychange', onVisibility)
  document.removeEventListener('pointerdown', onYayaDocDown)
  window.removeEventListener('keydown', onYayaMenuEsc)
  if (chunkTimer) clearTimeout(chunkTimer)
  if (scrollFrame) cancelAnimationFrame(scrollFrame)
  scrollRO?.disconnect()
  ro?.disconnect()
  if (reloadTimer) clearTimeout(reloadTimer)
  if (noticeTimer) clearTimeout(noticeTimer)
})

// 运行结束时刷新会话列表（updatedAt 排序）
watch(isRunning, (now, before) => {
  if (before && !now) void loadSessions()
})
</script>

<template>
  <div
    ref="shellEl"
    class="yaya-shell"
    :class="{ 'is-narrow': !wide }"
    @pointerdown="onShellPointerDown"
    @pointermove="onShellPointerMove"
    @pointerup="onShellPointerEnd"
    @pointercancel="onShellPointerEnd"
    @click.capture="onShellClick"
  >
    <!-- 会话侧栏：宽屏常驻，窄屏弹出 -->
    <!-- 遮罩也挂左划手势：盖住的主区（屏幕右侧）往下划一样收回侧栏 -->
    <div
      v-if="!wide"
      class="scrim"
      :class="{ 'is-open': drawerOpen }"
      :style="scrimStyle"
      @click="drawerOpen = false"
      @pointerdown="onDrawerPointerDown"
      @pointermove="onDrawerPointerMove"
      @pointerup="onDrawerPointerEnd"
      @pointercancel="onDrawerPointerEnd"
      @lostpointercapture="onDrawerPointerEnd"
    />
    <aside
      ref="asideEl"
      class="sidebar"
      :class="{
        'is-open': sidebarVisible,
        'is-overlay kit-popover': !wide,
        'is-swipeable': !wide && drawerOpen
      }"
      :style="drawerStyle"
      :aria-hidden="!sidebarVisible"
      @pointerdown="onDrawerPointerDown"
      @pointermove="onDrawerPointerMove"
      @pointerup="onDrawerPointerEnd"
      @pointercancel="onDrawerPointerEnd"
      @lostpointercapture="onDrawerPointerEnd"
      @click.capture="onDrawerClick"
    >
      <ChatSessionList
        :sessions="visibleSessions"
        :assistant-names="sessionAssistantNames"
        :assistant-filter="multiAssistant ? assistantName : null"
        :show-all-assistants="showAllAssistants"
        :active-session-id="activeSessionId"
        :running-session-ids="runningIds"
        @select-session="selectSession"
        @open-hit="jumpToMessage"
        @create-session="newChat"
        @delete-session="handleDelete"
        @rename-session="handleRename"
        @import="handleImport"
        @toggle-all-assistants="toggleAllAssistants"
      />
    </aside>

    <section class="main">
      <header class="topbar">
        <KitButton
          icon-only
          size="sm"
          variant="ghost"
          icon="mdi-menu"
          :title="t('yaya.toggle_sessions', '会话列表')"
          :aria-label="t('yaya.toggle_sessions', '会话列表')"
          @click="toggleSidebar"
        />

        <div class="title-block">
          <!-- 点助手名切换助手（新对话用它；当前对话已有内容时开一个新对话） -->
          <div class="yaya-pop-wrap">
            <button
              type="button"
              class="assistant-switch"
              :aria-expanded="assistantMenuOpen"
              :title="t('yaya.assistants.switch', '切换助手')"
              :aria-label="`${t('yaya.assistants.switch', '切换助手')}: ${assistantName}`"
              @click="toggleYayaMenu('assistant')"
            >
              <span class="assistant-name">{{ assistantName }}</span>
              <v-icon icon="mdi-chevron-down" size="18" class="flex-shrink-0" />
            </button>
            <div
              v-if="assistantMenuOpen"
              class="yaya-pop-menu yaya-pop-menu--start kit-popover"
              role="menu"
            >
              <button
                v-for="a in rawConfig?.assistants ?? []"
                :key="a.id"
                type="button"
                class="yaya-menu-item"
                :class="{ 'is-active': a.id === currentAssistantId }"
                role="menuitem"
                @click="pickYayaAssistant(a.id)"
              >
                <AvatarBadge v-bind="assistantAvatar(a)" :size="26" class="flex-shrink-0" />
                <span class="yaya-menu-label text-truncate">{{ a.assistantName }}</span>
              </button>
              <KitDivider class="my-1" />
              <button
                type="button"
                class="yaya-menu-item"
                role="menuitem"
                @click="openAssistantSettings"
              >
                <v-icon icon="mdi-account-cog-outline" size="18" />
                <span class="yaya-menu-label">{{ t('yaya.assistants.manage', '管理助手') }}</span>
              </button>
            </div>
          </div>
          <div class="session-title text-medium-emphasis" :title="sessionTitle">
            {{ sessionTitle }}
          </div>
        </div>

        <button
          type="button"
          class="model-btn"
          :title="t('yaya.select_model', '选择模型')"
          @click="showModelSelect = true"
        >
          <span
            class="run-dot"
            :class="{ 'is-running': isRunning }"
            :aria-label="isRunning ? t('yaya.running', '运行中') : ''"
          />
          <span class="model-text">
            <span class="model-name">{{ currentModel || t('yaya.no_model', '未选择模型') }}</span>
            <span v-if="currentProviderName" class="provider-name">{{ currentProviderName }}</span>
          </span>
          <v-icon icon="mdi-chevron-down" size="18" />
        </button>

        <KitButton
          v-if="activeSessionId"
          icon-only
          size="sm"
          variant="ghost"
          icon="mdi-square-edit-outline"
          :title="t('yaya.new_chat', '新对话')"
          :aria-label="t('yaya.new_chat', '新对话')"
          @click="newChat"
        />

        <div class="yaya-pop-wrap">
          <KitButton
            icon-only
            size="sm"
            variant="ghost"
            icon="mdi-dots-vertical"
            :aria-expanded="moreMenuOpen"
            :title="t('yaya.more', '更多')"
            :aria-label="t('yaya.more', '更多')"
            @click="toggleYayaMenu('more')"
          />
          <div v-if="moreMenuOpen" class="yaya-pop-menu yaya-pop-menu--end kit-popover" role="menu">
            <button
              type="button"
              class="yaya-menu-item"
              role="menuitem"
              :disabled="!activeSessionId"
              @click="runMoreAction(() => exportSession('md'))"
            >
              <v-icon icon="mdi-language-markdown-outline" size="18" />
              <span class="yaya-menu-label">{{ t('yaya.export_md', '导出为 Markdown') }}</span>
            </button>
            <button
              type="button"
              class="yaya-menu-item"
              role="menuitem"
              :disabled="!activeSessionId"
              @click="runMoreAction(() => exportSession('jsonl'))"
            >
              <v-icon icon="mdi-code-json" size="18" />
              <span class="yaya-menu-label">{{ t('yaya.export_jsonl', '导出为 JSONL') }}</span>
            </button>
            <button
              v-if="approvedTools.length"
              type="button"
              class="yaya-menu-item"
              role="menuitem"
              @click="runMoreAction(clearApprovedTools)"
            >
              <v-icon icon="mdi-shield-off-outline" size="18" />
              <span class="yaya-menu-body">
                <span class="yaya-menu-label">{{
                  te(
                    'yaya.approved_clear',
                    { n: String(approvedTools.length) },
                    '撤销免确认（{n} 个工具）'
                  )
                }}</span>
                <span class="yaya-menu-sub">{{ approvedTools.join('、') }}</span>
              </span>
            </button>
            <template v-if="sessionMentionList.length">
              <button
                type="button"
                class="yaya-menu-item"
                :aria-expanded="sessionMentionsOpen"
                @click="sessionMentionsOpen = !sessionMentionsOpen"
              >
                <v-icon icon="mdi-at" size="18" />
                <span class="yaya-menu-label">{{
                  te(
                    'yaya.mention.session_title',
                    { n: String(sessionMentionList.length) },
                    '本对话点名启用（{n}）'
                  )
                }}</span>
                <v-icon
                  :icon="sessionMentionsOpen ? 'mdi-chevron-up' : 'mdi-chevron-down'"
                  size="16"
                />
              </button>
              <template v-if="sessionMentionsOpen">
                <button
                  v-for="m in sessionMentionList"
                  :key="m.ref"
                  type="button"
                  class="yaya-menu-item is-nested"
                  role="menuitem"
                  @click="runMoreAction(() => removeSessionMention(m.ref))"
                >
                  <span class="yaya-menu-body">
                    <span class="yaya-menu-label">@{{ m.label }}</span>
                    <span class="yaya-menu-sub">{{
                      t('yaya.mention.session_remove', '点击撤销（下一次运行起生效）')
                    }}</span>
                  </span>
                </button>
              </template>
            </template>
            <button
              type="button"
              class="yaya-menu-item"
              role="menuitem"
              :disabled="!activeSessionId"
              @click="runMoreAction(() => (showTree = true))"
            >
              <v-icon icon="mdi-file-tree-outline" size="18" />
              <span class="yaya-menu-label">{{ t('yaya.tree.title', '对话树') }}</span>
            </button>
            <button
              type="button"
              class="yaya-menu-item"
              role="menuitem"
              :disabled="!activeSessionId"
              @click="runMoreAction(() => (showUsage = true))"
            >
              <v-icon icon="mdi-chart-box-outline" size="18" />
              <span class="yaya-menu-label">{{ t('yaya.usage.title', '用量统计') }}</span>
            </button>
            <KitDivider class="my-1" />
            <button
              type="button"
              class="yaya-menu-item"
              role="menuitem"
              @click="runMoreAction(openSettings)"
            >
              <v-icon icon="mdi-cog-outline" size="18" />
              <span class="yaya-menu-label">{{ t('yaya.settings', '设置') }}</span>
            </button>
          </div>
        </div>
      </header>

      <div ref="scrollEl" class="scroll" @scroll.passive="onScroll" @wheel.passive="onWheel">
        <div class="thread">
          <div v-if="hasMore && !loadingMessages" class="older">
            <v-icon
              v-if="loadingOlder"
              icon="mdi-loading"
              size="22"
              color="primary"
              class="yaya-spin"
            />
            <KitButton v-else variant="ghost" icon="mdi-history" @click="loadOlder">
              {{ t('yaya.load_older', '加载更早的消息') }}
            </KitButton>
          </div>
          <div v-if="loadingMessages" class="loading">
            <v-icon icon="mdi-loading" size="28" color="primary" class="yaya-spin" />
          </div>

          <div v-else-if="turns.length === 0" class="empty">
            <div class="empty-avatar">
              <v-icon icon="mdi-robot-happy-outline" size="36" />
            </div>
            <h2 class="empty-title">
              {{ te('yaya.empty_title', { name: assistantName }, '有什么可以帮你？') }}
            </h2>
            <p class="empty-sub text-medium-emphasis">
              {{
                te(
                  'yaya.empty_subtitle',
                  { name: assistantName },
                  '{name} 可以调用本机工具：查看系统状态、读写文件、执行命令（会先征求你的同意）'
                )
              }}
            </p>
            <div class="suggestions">
              <button
                v-for="s in suggestions"
                :key="s.text"
                type="button"
                class="suggestion"
                @click="useSuggestion(s.text)"
              >
                <v-icon :icon="s.icon" size="20" class="text-primary flex-shrink-0" />
                <span>{{ s.text }}</span>
              </button>
            </div>
          </div>

          <template v-for="turn in turns" :key="turn.key">
            <ContextMarker
              v-if="
                turn.kind === 'user' &&
                contextBoundary &&
                turn.message.id === contextBoundary.boundaryId
              "
              :state="contextBoundary"
              @reset="resetContext"
            />
            <UserMessage
              v-if="turn.kind === 'user'"
              class="turn-item"
              :data-turn-key="turn.key"
              :message="turn.message"
              :busy="isRunning"
              :editing="editTarget?.id === turn.message.id"
              :profile="config?.profile"
              @switch-branch="handleSwitchBranch"
              @edit="startEdit(turn.message)"
              @menu="(req) => (menuRequest = req)"
            />
            <AssistantTurn
              v-else
              class="turn-item"
              :data-turn-key="turn.key"
              :turn="turn"
              :assistant-name="assistantName"
              :profile="config?.profile"
              :live="isRunning && turn.key === lastTurnKey"
              :pending-approval-id="turn.key === lastTurnKey ? pendingApprovalId : null"
              :is-last="turn.key === lastTurnKey"
              :preview-steps="processPreviewSteps"
              @switch-branch="handleSwitchBranch"
              @approve="handleApprove"
              @regenerate="handleRegenerate"
              @menu="(req) => (menuRequest = req)"
            />
          </template>
        </div>

        <!-- 底部条带（PluginUi.bottomStrip）：**在文档流里**、固定是滚动内容的最后一块——
             新消息插在它上面，它随内容一起滚，上翻可查看历史（单次游戏始终在文档流底部） -->
        <div v-if="bottomStrips.length" class="bottom-strip">
          <component
            :is="strip.component"
            v-for="strip in bottomStrips"
            :key="strip.pluginId"
            :session-id="activeSessionId || ''"
          />
        </div>
      </div>

      <div class="composer" :class="{ 'is-expanded': composerExpanded }">
        <transition name="fade">
          <KitButton
            v-if="!stickToBottom && turns.length > 0"
            icon-only
            variant="secondary"
            icon="mdi-arrow-down"
            class="jump-btn kit-popover"
            :title="t('yaya.jump_bottom', '回到底部')"
            :aria-label="t('yaya.jump_bottom', '回到底部')"
            @click="scrollToBottom(true)"
          />
        </transition>
        <transition name="fade">
          <div v-if="notice" class="notice" :class="{ 'is-error': notice.error }" role="status">
            <span>{{ notice.text }}</span>
            <KitButton
              icon-only
              size="sm"
              variant="ghost"
              icon="mdi-close"
              :title="t('yaya.close', '关闭')"
              :aria-label="t('yaya.close', '关闭')"
              @click="notice = null"
            />
          </div>
        </transition>
        <transition name="fade">
          <div v-if="retry" class="retry-hint" role="status" :title="retry.error">
            <v-icon icon="mdi-loading" size="14" class="yaya-spin flex-shrink-0" />
            <span class="flex-shrink-0">{{ retryText }}</span>
            <span class="retry-reason text-medium-emphasis">{{ retry.error }}</span>
          </div>
        </transition>
        <div v-if="isPaused" class="paused-bar" role="status">
          <v-icon icon="mdi-pause-circle-outline" size="20" class="flex-shrink-0" />
          <span class="paused-text">{{
            te('yaya.paused_hint', { name: assistantName }, '{name} 已暂停，不会再执行新的步骤')
          }}</span>
          <KitButton variant="tonal" icon="mdi-play" @click="controlRun('resume')">
            {{ t('yaya.resume', '继续') }}
          </KitButton>
        </div>
        <!-- 朗读播放器：悬浮窗被禁用时内嵌在输入框上方 -->
        <TtsPlayer v-if="tts.inline && tts.status !== 'idle'" inline />
        <ChatInputBox
          ref="inputRef"
          v-model="draft"
          v-model:workflow-id="currentWorkflowId"
          v-model:reasoning="currentReasoning"
          v-model:search-mode="currentSearchMode"
          v-model:expanded="composerExpanded"
          :builtin-search-available="builtinSearchAvailable"
          :workflows="workflows"
          :is-running="isRunning"
          :session-id="activeSessionId || ''"
          :ensure-session="ensureSession"
          :assistant-name="assistantName"
          :editing="!!editTarget"
          @send="handleSend"
          @cancel-edit="editTarget = null"
          @abort="handleAbort"
        />
      </div>
    </section>

    <MessageMenu
      :request="menuRequest"
      :items="menuItems"
      @select="onMenuSelect"
      @close="menuRequest = null"
    />

    <KitModal
      :model-value="pendingDelete !== null"
      :max-width="420"
      :title="t('yaya.menu.delete_title', '删除消息')"
      @update:model-value="(v: boolean) => !v && (pendingDelete = null)"
    >
      <div class="text-body-2">
        {{
          pendingDelete?.kind === 'user'
            ? t(
                'yaya.menu.delete_user_hint',
                '这条消息以及它之后的所有回答、分支都会被删除，无法恢复。'
              )
            : t(
                'yaya.menu.delete_answer_hint',
                '这个回答（含它之后的追问分支）会被删除，无法恢复。'
              )
        }}
      </div>
      <template #footer>
        <KitButton variant="ghost" @click="pendingDelete = null">
          {{ t('yaya.cancel', '取消') }}
        </KitButton>
        <KitButton variant="danger" icon="mdi-delete-outline" @click="confirmDelete">
          {{ t('yaya.menu.delete', '删除') }}
        </KitButton>
      </template>
    </KitModal>

    <SelectTextDialog
      :model-value="selectText !== null"
      :text="selectText?.text ?? ''"
      :full-text="selectText?.fullText"
      @update:model-value="(v: boolean) => !v && (selectText = null)"
    />
    <ConversationTree
      v-model="showTree"
      :session-id="activeSessionId || ''"
      :session-title="sessionTitle"
      @view="treeView"
      @branch="treeBranch"
      @jump="(turn: TreeTurn) => jumpToMessage(activeSessionId || '', turn.id)"
    />
    <UsageDialog
      v-model="showUsage"
      :session-id="activeSessionId || ''"
      :session-title="sessionTitle"
      @jump="(id: string) => jumpToMessage(activeSessionId || '', id)"
    />
    <ModelSelectDialog
      v-model="showModelSelect"
      :current-model="currentModel"
      :current-provider-id="currentProviderId"
      :config="config"
      @select="handleModelSelect"
      @add-custom-model="handleAddCustomModel"
    />
  </div>
</template>

<style scoped>
/* 与 AIDJ 一致：铺满能力页内容区，外壳不出滚动条，只有消息区滚动 */
.yaya-shell {
  position: absolute;
  inset: 0;
  display: flex;
  overflow: hidden;
  /* 子组件用 @container yaya (…) 按页面自身宽度收紧，不看窗口宽度（缩放 / 嵌入时也对） */
  container: yaya / inline-size;
}

/* ---- 会话侧栏 ---- */
.sidebar {
  flex: 0 0 auto;
  width: 0;
  overflow: hidden;
  border-right: 1px solid transparent;
  background: rgba(var(--v-theme-surface), var(--glass-a, 0.35));
  transition:
    width 0.2s ease,
    border-color 0.2s ease;
}
.sidebar.is-open {
  width: 280px;
  border-right-color: rgba(var(--v-border-color), var(--v-border-opacity));
}
.sidebar.is-overlay {
  position: absolute;
  z-index: 20;
  top: 0;
  bottom: 0;
  left: 0;
  width: min(300px, 78%);
  transform: translateX(-100%);
  box-shadow: 0 0 32px rgba(0, 0, 0, 0.3);
  transition: transform 0.22s ease;
}
.sidebar.is-overlay.is-open {
  transform: translateX(0);
}
/* 会话列表本身是滚动容器：触控手势只看到滚动容器为止，所以子孙也要禁横向平移，
   否则浏览器接管横划（pointercancel），收不回来 */
.sidebar.is-swipeable,
.sidebar.is-swipeable :deep(*) {
  touch-action: pan-y;
}
@media (pointer: coarse) {
  .sidebar.is-swipeable {
    user-select: none;
    -webkit-user-select: none;
  }
  .sidebar.is-swipeable input,
  .sidebar.is-swipeable textarea {
    user-select: text;
    -webkit-user-select: text;
  }
}
.scrim {
  position: absolute;
  inset: 0;
  z-index: 19;
  background: rgba(0, 0, 0, 0.35);
  /* 横划（左划收回）交给 JS 手势，别让浏览器把横划当页面导航 */
  touch-action: pan-y;
  /* B3：与侧栏同速淡入淡出（0.22s），不再「突然出现」；
     拖拽期间由 :style 覆盖成 transition:none + 实时 opacity，手势不受影响 */
  opacity: 0;
  visibility: hidden;
  transition:
    opacity 0.22s ease,
    visibility 0s linear 0.22s;
}
.scrim.is-open {
  opacity: 1;
  visibility: visible;
  transition: opacity 0.22s ease;
}

/* ---- 触屏横划开栏交给 JS（见 onShellPointerDown） ----
   浏览器默认（touch-action: auto）会在划出 ~20px 时把横划认成「滚动」接管掉并发
   pointercancel，onShellPointerMove 只收到两三步就断了——慢划根本攒不到触发距离，
   只有一步跨过去的快甩才碰巧能开。声明「只许竖向平移」之后浏览器不再抢横划，
   慢划 / 快甩 / 稍斜的划都能完整送到 JS；竖划照旧交给浏览器滚消息列表。
   注意 touch-action 只算到「最近的滚动容器」为止：外层写了对消息列表不生效
   （.scroll 自己就是滚动容器），所以滚动容器要单独写一次；保留 pinch-zoom，
   捏合缩放不受影响。 */
.yaya-shell {
  touch-action: pan-y pinch-zoom;
}
.main .scroll {
  touch-action: pan-y pinch-zoom;
}

/* ---- 主列 ---- */
.main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  position: relative;
}
.topbar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 60px;
  padding: 8px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  background: rgba(var(--v-theme-surface), var(--glass-a, 0.35));
  backdrop-filter: blur(18px) saturate(1.2);
  -webkit-backdrop-filter: blur(18px) saturate(1.2);
}
.title-block {
  /* basis 0：标题只用剩余空间，模型按钮优先显示完整 */
  flex: 1 1 0;
  min-width: 0;
  padding-left: 4px;
}
.assistant-switch {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  max-width: 100%;
  min-height: 28px;
  padding: 0 6px 0 0;
  border-radius: 8px;
  color: inherit;
  cursor: pointer;
}
.assistant-switch:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.assistant-name {
  min-width: 0;
  font-weight: 700;
  font-size: 1.05rem;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.session-title {
  font-size: 0.8rem;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.model-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 300px;
  min-width: 0;
  min-height: 40px;
  padding: 4px 8px 4px 12px;
  border-radius: 12px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  background: rgba(var(--v-theme-on-surface), 0.03);
  color: inherit;
  cursor: pointer;
  transition: background 0.15s;
}
.model-btn:hover {
  background: rgba(var(--v-theme-primary), 0.1);
}
.model-text {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
  line-height: 1.25;
}
.model-name {
  font-size: 0.85rem;
  font-weight: 600;
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.provider-name {
  font-size: 0.7rem;
  opacity: 0.65;
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.run-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  background: rgba(var(--v-theme-on-surface), 0.25);
}
.run-dot.is-running {
  background: rgb(var(--v-theme-success));
  animation: yaya-pulse 1.2s ease-in-out infinite;
}
@keyframes yaya-pulse {
  50% {
    opacity: 0.35;
  }
}

/* ---- 消息区 ---- */
.scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  scroll-behavior: auto;
}
.thread {
  max-width: 820px;
  margin: 0 auto;
  padding: 24px 24px 16px;
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.older {
  display: flex;
  justify-content: center;
  min-height: 44px;
  align-items: center;
}
/* 视口外的轮次跳过布局与绘制（长会话滚动不卡）；auto 记住渲染过的真实高度 */
.thread > .turn-item {
  content-visibility: auto;
  contain-intrinsic-size: auto 480px;
}
/* 跳转到的轮次：短暂高亮（搜索命中 / 用量统计） */
.thread > .turn-item.jump-flash {
  border-radius: 12px;
  animation: jump-flash 2.2s ease-out;
}
@keyframes jump-flash {
  0%,
  30% {
    box-shadow: 0 0 0 2px rgba(var(--v-theme-primary), 0.55);
    background: rgba(var(--v-theme-primary), 0.08);
  }
  100% {
    box-shadow: 0 0 0 2px rgba(var(--v-theme-primary), 0);
    background: rgba(var(--v-theme-primary), 0);
  }
}
.loading {
  display: flex;
  justify-content: center;
  padding: 64px 0;
}
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 8vh 0 24px;
}
.empty-avatar {
  width: 64px;
  height: 64px;
  border-radius: 20px;
  display: grid;
  place-items: center;
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
  margin-bottom: 16px;
}
.empty-title {
  font-size: 1.5rem;
  font-weight: 600;
  margin: 0 0 8px;
}
.empty-sub {
  max-width: 460px;
  margin: 0 0 28px;
  font-size: 0.9rem;
  line-height: 1.6;
}
.suggestions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  width: 100%;
  max-width: 600px;
}
.suggestion {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  padding: 12px 16px;
  border-radius: 14px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  background: rgba(var(--v-theme-surface), var(--glass-a, 0.5));
  color: inherit;
  text-align: left;
  font-size: 0.875rem;
  line-height: 1.45;
  cursor: pointer;
  transition:
    background 0.15s,
    border-color 0.15s;
}
.suggestion:hover {
  background: rgba(var(--v-theme-primary), 0.08);
  border-color: rgba(var(--v-theme-primary), 0.4);
}

/* ---- 输入区 ---- */
/* 底部条带（PluginUi.bottomStrip）：文档流里的最后一块（滚动内容内），对齐消息列 */
.bottom-strip {
  max-width: 820px;
  margin: 0 auto;
  padding: 0 24px 16px;
}
.bottom-strip:empty {
  display: none;
}
.composer {
  flex-shrink: 0;
  position: relative;
  padding: 8px 24px 16px;
}
.jump-btn {
  position: absolute;
  top: -52px;
  right: 24px;
  z-index: 2;
}
/* 展开编辑：输入区盖住消息区下方大部分，顶栏仍可见 */
.composer.is-expanded {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  top: max(76px, 22%);
  z-index: 6;
  display: flex;
  flex-direction: column;
  background: linear-gradient(
    to bottom,
    rgba(var(--v-theme-surface), 0) 0,
    rgba(var(--v-theme-surface), 0.55) 32px
  );
}
.composer.is-expanded > :last-child {
  flex: 1 1 auto;
  min-height: 0;
}
.notice {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 820px;
  margin: 0 auto 8px;
  padding: 8px 8px 8px 14px;
  border-radius: 10px;
  font-size: 0.85rem;
  background: rgba(var(--v-theme-info), 0.12);
  border: 1px solid rgba(var(--v-theme-info), 0.3);
  word-break: break-word;
}
.notice > span {
  flex: 1 1 auto;
  min-width: 0;
}
.notice.is-error {
  background: rgba(var(--v-theme-error), 0.1);
  border-color: rgba(var(--v-theme-error), 0.3);
}
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.15s;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* ---- 窄屏（手机） ---- */
@media (max-width: 720px) {
  .topbar {
    min-height: 56px;
    padding: 6px 8px;
    gap: 4px;
  }
  .model-btn {
    max-width: 44%;
    padding-left: 10px;
  }
  .provider-name {
    display: none;
  }
  .thread {
    padding: 16px 12px 12px;
    gap: 20px;
  }
  .bottom-strip {
    padding: 0 12px 12px;
  }
  .composer {
    padding: 6px 8px 10px;
  }
  .composer.is-expanded {
    top: 64px;
  }
  .jump-btn {
    right: 12px;
  }
  .suggestions {
    grid-template-columns: minmax(0, 1fr);
  }
  .empty {
    padding-top: 4vh;
  }
}

/* ---- 小窗口（页面宽 ≤ 600px）：整体收紧 ---- */
@container yaya (max-width: 600px) {
  .topbar {
    min-height: 50px;
    padding: 4px 6px;
    gap: 2px;
  }
  .assistant-name {
    font-size: 0.95rem;
  }
  .session-title {
    font-size: 0.72rem;
  }
  .model-btn {
    max-width: 48%;
    min-height: 34px;
    padding: 2px 6px 2px 10px;
    gap: 6px;
    border-radius: 10px;
  }
  .model-name {
    font-size: 0.78rem;
  }
  .provider-name {
    display: none;
  }
  .thread {
    padding: 12px 10px 8px;
    gap: 14px;
  }
  .bottom-strip {
    padding: 0 10px 8px;
  }
  .composer {
    padding: 4px 8px 8px;
  }
  .empty {
    padding-top: 3vh;
  }
  .empty-title {
    font-size: 1.2rem;
  }
  .empty-sub {
    font-size: 0.82rem;
    margin-bottom: 18px;
  }
  .suggestion {
    min-height: 44px;
    padding: 8px 12px;
    font-size: 0.82rem;
  }
}

.yaya-spin {
  animation: yaya-spin 0.9s linear infinite;
}
@keyframes yaya-spin {
  to {
    transform: rotate(360deg);
  }
}
.yaya-pop-wrap {
  position: relative;
  flex-shrink: 0;
}
.yaya-pop-menu {
  position: absolute;
  top: calc(100% + 6px);
  z-index: 60;
  min-width: 210px;
  max-width: min(320px, calc(100vw - 24px));
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.yaya-pop-menu--start {
  left: 0;
}
.yaya-pop-menu--end {
  right: 0;
}
.yaya-menu-item {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 40px;
  padding: 6px 12px;
  border: 0;
  border-radius: var(--kit-radius-sm, 6px);
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  font: inherit;
  font-size: 0.875rem;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease;
}
.yaya-menu-item.is-nested {
  padding-left: 30px;
}
.yaya-menu-item:hover:not(:disabled) {
  background: rgba(var(--v-theme-on-surface), 0.08);
}
.yaya-menu-item.is-active {
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
}
.yaya-menu-item:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.yaya-menu-body {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1 1 auto;
}
.yaya-menu-label {
  min-width: 0;
  flex: 1 1 auto;
}
.yaya-menu-sub {
  font-size: 0.75rem;
  opacity: 0.65;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.retry-hint {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 820px;
  margin: 0 auto 8px;
  padding: 6px 14px;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  font-size: 0.8125rem;
  min-width: 0;
}
.retry-reason {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.paused-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  max-width: 820px;
  margin: 0 auto 8px;
  padding: 8px 8px 8px 14px;
  border-radius: 12px;
  background: rgba(var(--v-theme-warning), 0.12);
  border: 1px solid rgba(var(--v-theme-warning), 0.35);
  font-size: 0.875rem;
}
.paused-text {
  flex: 1 1 auto;
  min-width: 0;
}
</style>
