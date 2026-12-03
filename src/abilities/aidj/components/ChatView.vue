<script setup lang="ts">
import {
  ref,
  inject,
  type Ref,
  computed,
  onMounted,
  onActivated,
  onDeactivated,
  onUnmounted,
  nextTick,
  watch
} from 'vue'
import { translate, translateTemplate } from '../../../main/ui/i18n'
import {
  KitButton,
  KitChip,
  KitDivider,
  KitEmpty,
  KitModal,
  KitProgress,
  KitSelect,
  KitTextarea
} from '@ui/kit'
import type { ChatMessage, PlayerStatus } from '../types'
import ChatMessageVue from './ChatMessage.vue'
import {
  buildWorkflows,
  usageOfEvents,
  workflowToMarkdown,
  type ExportDetail,
  type WfText
} from './workflow-view'
import { emptyUsage, mergeUsage, type UsageBreakdown } from '../loop/usage'
import ContextMenu from './ContextMenu.vue'
import ChatSlashPopup from './ChatSlashPopup.vue'
import ChatStatusBar from './ChatStatusBar.vue'
import { filterChatCommands, applyChatCommand } from './chat-commands'
import { ensureWebPlayerEngine } from '../web-player/engine'

defineOptions({ name: 'cockpit-aidj-chat' })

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

const messages = ref<ChatMessage[]>([])
const inputText = ref('')
const thinking = ref(false)
const persistentTaskId = ref('')
const sending = ref(false)
const pendingText = ref('')
const expanded = ref(false)
const chatContainer = ref<HTMLElement | null>(null)

// Session-load animation + sliding window: only the trailing `windowSize`
// messages are rendered; scrolling to the top loads older ones incrementally.
const loadingSession = ref(false)
const sessionProgress = ref(0)
const windowSize = ref(60)
const windowLoading = ref(false)
const visibleMessages = computed(() => messages.value.slice(-windowSize.value))
const contentRef = ref<HTMLElement | null>(null)
let overlayRO: ResizeObserver | null = null

const collapsedH = ref(132)
const overlayStyle = computed(() => ({
  height: expanded.value ? '80%' : `${collapsedH.value}px`
}))

// The command popup floats ABOVE the input overlay (absolute, out of flow), so
// it never affects the document layout. bottom is pinned to the overlay's live
// height (collapsed or expanded) so it always sits just above the input bar.
const overlayEl = ref<HTMLElement | null>(null)
const overlayH = ref(132)
let overlayHRO: ResizeObserver | null = null
function setupOverlayH(): void {
  if (overlayHRO || !overlayEl.value) return
  overlayHRO = new ResizeObserver(() => {
    overlayH.value = overlayEl.value?.offsetHeight ?? 0
  })
  overlayHRO.observe(overlayEl.value)
}

function setupOverlayMeasure(): void {
  if (overlayRO || !contentRef.value) return
  overlayRO = new ResizeObserver(() => {
    if (expanded.value) return
    const el = contentRef.value
    if (!el) return
    const h = Array.from(el.children).reduce((acc, c) => acc + (c as HTMLElement).offsetHeight, 0)
    if (h > 0) collapsedH.value = h
  })
  overlayRO.observe(contentRef.value)
}

let msgSeq = 0
function makeUid(): number {
  return ++msgSeq
}

// ---------------------------------------------------------------------------
// Chat slash-commands — typing a leading `/` shows a hint popup; Tab completes,
// Up/Down navigate. Commands run without the AI (e.g. `/random N`).
// ---------------------------------------------------------------------------
const cmdActive = ref(0)
const cmdDismissed = ref(false)
const cmdFiltered = computed(() => filterChatCommands(inputText.value))
const cmdVisible = computed(() => !cmdDismissed.value && cmdFiltered.value.length > 0)
watch(inputText, () => {
  cmdActive.value = 0
  cmdDismissed.value = false
})

function cmdApply(index?: number): void {
  const c = cmdFiltered.value[index ?? cmdActive.value]
  if (!c) return
  inputText.value = applyChatCommand(inputText.value, c)
}

/** Run a "push playlist" command and render the assistant result (like /random). */
async function runPushCommand(
  command: string,
  args: Record<string, unknown>,
  userText: string
): Promise<void> {
  messages.value.push({ role: 'user', content: userText, timestamp: Date.now(), uid: makeUid() })
  try {
    const r = (await window.cockpit.command(command, args)) as {
      ok?: boolean
      intro?: string
      playlist?: { name: string; path: string }[]
      error?: string
    }
    if (r?.ok) {
      messages.value.push({
        role: 'assistant',
        content: r.intro || '',
        playlist: (r.playlist ?? []) as ChatMessage['playlist'],
        timestamp: Date.now(),
        uid: makeUid()
      })
    } else {
      messages.value.push({
        role: 'assistant',
        content: `错误: ${r?.error || t('aidj.chat.request_failed', '请求失败')}`,
        timestamp: Date.now(),
        uid: makeUid()
      })
    }
  } catch (e) {
    messages.value.push({
      role: 'assistant',
      content: `错误: ${e instanceof Error ? e.message : String(e)}`,
      timestamp: Date.now(),
      uid: makeUid()
    })
  }
  scrollToBottom()
}

/** /pr — AI curates from random candidates. Shows the pulsing thinking bubble
 *  while the AI works, then replaces it with the curated intro + playlist. */
async function runCurateCommand(count: number, userText: string): Promise<void> {
  messages.value.push({ role: 'user', content: userText, timestamp: Date.now(), uid: makeUid() })
  const placeholderIdx = messages.value.length
  messages.value.push({ role: 'assistant', content: '...', timestamp: Date.now(), uid: makeUid() })
  thinking.value = true
  sending.value = true
  scrollToBottom()

  let charTimer: ReturnType<typeof setInterval> | null = null
  let polling = false
  charTimer = setInterval(async () => {
    if (!sending.value) {
      if (charTimer) clearInterval(charTimer)
      return
    }
    if (polling) return
    polling = true
    try {
      const r = (await window.cockpit.command('aidj.stream-status')) as Record<string, unknown>
      if (r?.ok) {
        const msg = messages.value[placeholderIdx]
        if (!msg) return
        if (typeof r.chars === 'number') msg.chars = r.chars as number
        if (r.retrying === true) {
          const elapsed = Math.round(((r.retryElapsed as number) ?? 0) / 1000)
          const err = (r.retryLastError as string) || ''
          msg.content = `重试中(${String(r.retryAttempt ?? 0)}: 已经${elapsed}s)${err ? `\n⚠️ ${err}` : ''}`
        }
      }
    } catch {
      /* noop */
    } finally {
      polling = false
    }
  }, 200)

  try {
    const r = (await window.cockpit.command('aidj.curate', { count })) as {
      ok?: boolean
      intro?: string
      playlist?: { name: string; path: string }[]
      error?: string
    }
    if (messages.value[placeholderIdx] == null) return
    if (r?.ok) {
      const placeholderUid = messages.value[placeholderIdx]?.uid
      messages.value[placeholderIdx] = {
        role: 'assistant',
        content: r.intro || t('aidj.cmd.pr.done', '精选歌单'),
        playlist: (r.playlist ?? []) as ChatMessage['playlist'],
        timestamp: Date.now(),
        uid: placeholderUid ?? makeUid()
      }
    } else {
      messages.value[placeholderIdx] = {
        role: 'assistant',
        content: `错误: ${r?.error || t('aidj.chat.request_failed', '请求失败')}`,
        timestamp: Date.now(),
        uid: messages.value[placeholderIdx]?.uid ?? makeUid()
      }
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return
    if (messages.value[placeholderIdx] == null) return
    messages.value[placeholderIdx] = {
      role: 'assistant',
      content: `错误: ${e instanceof Error ? e.message : String(e)}`,
      timestamp: Date.now(),
      uid: messages.value[placeholderIdx]?.uid ?? makeUid()
    }
  } finally {
    if (charTimer) clearInterval(charTimer)
    sending.value = false
    thinking.value = false
    scrollToBottom()
  }
}

async function handleCommand(text: string): Promise<void> {
  const parts = text.slice(1).trim().split(/\s+/)
  const cmd = (parts[0] || '').toLowerCase()

  if (cmd === 'random') {
    const count = Number(parts[1])
    if (!Number.isFinite(count) || count <= 0) {
      showSnack(t('aidj.cmd.random.usage', '/random <number> — 请输入正整数'), 'warning')
      return
    }
    await runPushCommand('aidj.random', { count }, text)
    return
  }

  if (cmd === 'pr') {
    const count = Number(parts[1])
    if (!Number.isFinite(count) || count <= 0) {
      showSnack(t('aidj.cmd.pr.usage', '/pr <number> — 请输入正整数'), 'warning')
      return
    }
    await runCurateCommand(count, text)
    return
  }

  if (cmd === 'explore') {
    const count = Number(parts[1])
    if (!Number.isFinite(count) || count <= 0) {
      showSnack(t('aidj.cmd.explore.usage', '/explore <number> — 请输入正整数'), 'warning')
      return
    }
    await runPushCommand('aidj.explore', { count }, text)
    return
  }

  if (cmd === 'ftop') {
    const a = Number(parts[1])
    const b = Number(parts[2])
    let args: Record<string, unknown>
    if (Number.isFinite(a) && Number.isFinite(b)) {
      args = { from: a, to: b, text }
    } else if (Number.isFinite(a)) {
      args = a < 0 ? { count: Math.abs(a), bottom: true, text } : { count: a, text }
    } else {
      showSnack(t('aidj.cmd.ftop.usage', '/ftop <N> | -<N> | <A> <B>'), 'warning')
      return
    }
    await runPushCommand('aidj.ftop', args, text)
    return
  }

  if (cmd === 'analyse') {
    const field = (parts[1] || 'language').toLowerCase()
    if (!['language', 'emotion', 'genre', 'loudness'].includes(field)) {
      showSnack(
        t('aidj.cmd.analyse.usage', '/analyse <language|emotion|genre|loudness>'),
        'warning'
      )
      return
    }
    messages.value.push({ role: 'user', content: text, timestamp: Date.now(), uid: makeUid() })
    try {
      const r = (await window.cockpit.command('aidj.analyse', { field })) as {
        ok?: boolean
        total?: number
        distribution?: { label: string; count: number; pct: number }[]
        error?: string
      }
      if (r?.ok && Array.isArray(r.distribution)) {
        const lines = [
          `📊 ${field} 分布（${r.total ?? 0} 首）`,
          ...r.distribution.map((x) => `- ${x.label}: ${x.count}（${x.pct}%）`)
        ]
        messages.value.push({
          role: 'system',
          content: lines.join('\n'),
          timestamp: Date.now(),
          uid: makeUid()
        })
      } else {
        messages.value.push({
          role: 'system',
          content: `错误: ${r?.error || t('aidj.chat.analyse_failed', '分析失败')}`,
          timestamp: Date.now(),
          uid: makeUid()
        })
      }
    } catch (e) {
      messages.value.push({
        role: 'system',
        content: `错误: ${e instanceof Error ? e.message : String(e)}`,
        timestamp: Date.now(),
        uid: makeUid()
      })
    }
    scrollToBottom()
    return
  }

  if (cmd === 'filter') {
    const query = text.slice('/filter'.length).trim()
    if (!query) {
      showSnack(
        t(
          'aidj.cmd.filter.usage',
          '/filter [--count=100] [--compare=title|lyrics|all] [--ignorecase] <表达式>  [字段:值]'
        ),
        'warning'
      )
      return
    }
    await runFilterCommand(query, text)
    return
  }

  if (cmd === 'persist' || cmd === 'pc') {
    const msg = text.slice(cmd === 'pc' ? 3 : 8).trim()
    await runPersistCommand(msg)
    return
  }

  if (cmd === 'persist-stop' || cmd === 'pc-stop') {
    await stopPersistent()
    return
  }

  showSnack(`${t('aidj.cmd.unknown', '未知命令')}: /${cmd}`, 'warning')
}

/**
 * /filter — boolean-expression library filter (title / lyrics / all).
 * Lyrics queries are slow (full lyric text scan), so like the AI thinking
 * bubble it first shows a 「系统正在查询…」system message, then replaces it
 * with the matching playlist (or an error / empty result).
 */
async function runFilterCommand(query: string, userText: string): Promise<void> {
  messages.value.push({ role: 'user', content: userText, timestamp: Date.now(), uid: makeUid() })
  const placeholderIdx = messages.value.length
  messages.value.push({
    role: 'system',
    content: t('aidj.cmd.filter.querying', '系统正在查询…'),
    timestamp: Date.now(),
    uid: makeUid()
  })
  thinking.value = true
  sending.value = true
  scrollToBottom()
  try {
    const r = (await window.cockpit.command('aidj.filter', { query })) as {
      ok?: boolean
      results?: { name: string; path: string }[]
      total?: number
      error?: string
    }
    if (messages.value[placeholderIdx] == null) return
    const uid = messages.value[placeholderIdx]?.uid
    if (r?.ok) {
      const pl = (r.results ?? []) as { name: string; path: string }[]
      messages.value[placeholderIdx] = pl.length
        ? {
            role: 'assistant',
            content: t('aidj.cmd.filter.result', '筛选结果：{n} 首').replace(
              '{n}',
              String(pl.length)
            ),
            playlist: pl,
            timestamp: Date.now(),
            uid: uid ?? makeUid()
          }
        : {
            role: 'system',
            content: t('aidj.cmd.filter.empty', '没有匹配的歌曲'),
            timestamp: Date.now(),
            uid: uid ?? makeUid()
          }
    } else {
      messages.value[placeholderIdx] = {
        role: 'system',
        content: `错误: ${r?.error || t('aidj.chat.query_failed', '查询失败')}`,
        timestamp: Date.now(),
        uid: uid ?? makeUid()
      }
    }
  } catch (e) {
    if (messages.value[placeholderIdx] == null) return
    messages.value[placeholderIdx] = {
      role: 'system',
      content: `错误: ${e instanceof Error ? e.message : String(e)}`,
      timestamp: Date.now(),
      uid: messages.value[placeholderIdx]?.uid ?? makeUid()
    }
  } finally {
    sending.value = false
    thinking.value = false
    scrollToBottom()
  }
}

const playerStatus = ref<PlayerStatus>({ status: 'Unknown', track: '', volume: null, player: '' })
const lastTokens = ref<UsageBreakdown>(emptyUsage())
/** Usage of the request in flight (agent workflow), shown on top of lastTokens live. */
const liveUsage = ref<UsageBreakdown | null>(null)
/** Apply the token counters a session command restored from history. */
function applyRestored(r: {
  tokens?: UsageBreakdown
  context?: { prompt: number; completion: number }
}): void {
  liveUsage.value = null
  lastTokens.value = r.tokens
    ? { ...emptyUsage(), ...r.tokens, byAgent: r.tokens.byAgent ?? {} }
    : emptyUsage()
  lastContext.value = r.context ?? { prompt: 0, completion: 0 }
}
const shownTokens = computed<UsageBreakdown>(() =>
  liveUsage.value ? mergeUsage(lastTokens.value, liveUsage.value) : lastTokens.value
)
const lastContext = ref<{ prompt: number; completion: number }>({ prompt: 0, completion: 0 })
const sbTracks = ref<number | null>(null)
const sbMemory = ref(0)
const sbVolbal = ref<{ enabled: boolean; method: string }>({ enabled: false, method: 'lufs' })
const sbRecordFreq = ref(false)
const sbListening = ref(true)
const sbBackgrounds = ref(0)
const playAllConfirm = ref(false)
const pendingPlayAll = ref<{ name: string; path: string }[] | null>(null)
const snackOpen = ref(false)
const snackText = ref('')
const snackColor = ref<'success' | 'error' | 'warning' | 'info'>('success')
let snackTimer: ReturnType<typeof setTimeout> | null = null
const sbOrder = ref<Record<string, number>>({
  tokens: 1,
  context: 2,
  tracks: 3,
  memory: 4,
  volbal: 5,
  record_freq: 6,
  backgrounds: 7,
  listening: 8
})
const availablePlayers = ref<string[]>([])
const selectedPlayer = ref('')
const autoMode = ref(true)
const netState = ref<'ok' | 'bad' | 'checking'>('checking')

// -- playback backend mode (top-bar fork: dbus player select vs none) ---------
const mode = ref<'dbus' | 'web'>('dbus')

let modeUnsub: (() => void) | null = null
let slotsUnsub: (() => void) | null = null

const visibleStatus = computed(() => {
  return Object.entries(sbOrder.value)
    .filter(([, v]) => v > 0)
    .sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))
    .map(([k]) => k)
})

async function toggleVolbal(): Promise<void> {
  const { enabled, method } = sbVolbal.value
  let next: { enabled: boolean; method: string }
  if (!enabled) {
    next = { enabled: true, method: 'lufs' }
  } else if (method === 'lufs') {
    next = { enabled: true, method: 'linear' }
  } else {
    next = { enabled: false, method: 'lufs' }
  }
  if (mode.value === 'web') {
    await window.cockpit
      .command('aidj.player-volbal', {
        enabled: next.enabled,
        method: next.method
      })
      .catch(() => {})
  } else {
    await window.cockpit.command('aidj.update-config', {
      path: 'preferences.dynamic_balance_volume',
      value: next.enabled
    })
    await window.cockpit.command('aidj.update-config', {
      path: 'preferences.sound_adjust_method',
      value: next.method
    })
    await window.cockpit.command('aidj.save-config')
  }
  sbVolbal.value = next
  await pollStatus()
}

async function toggleRecordFreq(): Promise<void> {
  const next = !sbRecordFreq.value
  await window.cockpit.command('aidj.update-config', {
    path: 'preferences.record_freq',
    value: next
  })
  await window.cockpit.command('aidj.save-config')
  sbRecordFreq.value = next
  await pollStatus()
}

async function toggleListening(): Promise<void> {
  const next = !sbListening.value
  await window.cockpit.command('aidj.update-config', {
    path: 'preferences.listening_stats',
    value: next
  })
  await window.cockpit.command('aidj.save-config')
  sbListening.value = next
}

async function clearMemory(): Promise<void> {
  try {
    await window.cockpit.command('aidj.refresh')
    sbMemory.value = 0
  } catch {
    /* noop */
  }
}

let statusPollTimer: ReturnType<typeof setInterval> | null = null
let playersPollTimer: ReturnType<typeof setInterval> | null = null
let netPollTimer: ReturnType<typeof setInterval> | null = null
let btUnsub: (() => void) | null = null

onMounted(() => {
  ensureWebPlayerEngine()
  void pollStatus().then(() => pollPlayers())
  pollNetwork()
  refreshBackgroundCount()
  statusPollTimer = setInterval(pollStatus, 2000)
  playersPollTimer = setInterval(pollPlayers, 5000)
  netPollTimer = setInterval(pollNetwork, 15000)
  listenBt()
  listenMode()
  listenSlots()
  setupOverlayMeasure()
  setupOverlayH()
})

onActivated(() => {
  if (!statusPollTimer) {
    statusPollTimer = setInterval(pollStatus, 2000)
  }
  if (!playersPollTimer) {
    playersPollTimer = setInterval(pollPlayers, 5000)
  }
  if (!netPollTimer) {
    netPollTimer = setInterval(pollNetwork, 15000)
  }
  // Keep-alive pages were deactivated (timers + broadcasts missed) while the
  // user was elsewhere — repoll immediately so mode/status reflect a backend
  // switch made in settings, not after the next 2s tick.
  void pollStatus().then(() => pollPlayers())
  void pollNetwork()
  listenBt()
  listenMode()
  listenSlots()
  scrollToBottom()
  setupOverlayMeasure()
  setupOverlayH()
})

onDeactivated(() => {
  if (statusPollTimer) {
    clearInterval(statusPollTimer)
    statusPollTimer = null
  }
  if (playersPollTimer) {
    clearInterval(playersPollTimer)
    playersPollTimer = null
  }
  if (netPollTimer) {
    clearInterval(netPollTimer)
    netPollTimer = null
  }
  if (overlayRO) {
    overlayRO.disconnect()
    overlayRO = null
  }
  if (overlayHRO) {
    overlayHRO.disconnect()
    overlayHRO = null
  }
  if (btUnsub) {
    btUnsub()
    btUnsub = null
  }
  if (modeUnsub) {
    modeUnsub()
    modeUnsub = null
  }
  if (slotsUnsub) {
    slotsUnsub()
    slotsUnsub = null
  }
})

async function pollNetwork(): Promise<void> {
  netState.value = 'checking'
  try {
    const r = (await window.cockpit.command('aidj.network-test')) as { ok?: boolean }
    netState.value = r?.ok ? 'ok' : 'bad'
  } catch {
    netState.value = 'bad'
  }
}

function refreshBackgroundCount(): void {
  window.cockpit
    .btList()
    .then((res) => {
      const r = res as { ok?: boolean; tasks?: { status?: string }[] } | null
      if (r?.ok && Array.isArray(r.tasks)) {
        sbBackgrounds.value = r.tasks.filter((t) => t.status === 'running').length
      }
    })
    .catch(() => {})
}

function listenBt(): void {
  if (btUnsub) return
  if (!window.cockpit?.on) return
  btUnsub = window.cockpit.on('cockpit:bt', (event: unknown) => {
    const ev = event as Record<string, unknown>
    if (ev?.type === 'output' && String(ev.id ?? '').startsWith('bt-')) {
      if (persistentTaskId.value && ev.id === persistentTaskId.value) {
        const msgs = (ev.messages ?? []) as Record<string, unknown>[]
        for (const msg of msgs) {
          if (msg.data && typeof msg.data === 'object') {
            handleBtData(msg.data as Record<string, unknown>)
          }
        }
      }
    }
    if (ev?.type === 'changed') {
      const tasks = (ev.tasks ?? []) as Record<string, unknown>[]
      sbBackgrounds.value = tasks.filter((t) => t.status === 'running').length
    }
    if (ev?.type === 'exit') {
      if (ev.id === persistentTaskId.value) {
        persistentTaskId.value = ''
      }
      sbBackgrounds.value = Math.max(0, sbBackgrounds.value - 1)
    }
  })
}

/** Backend-mode changes (from `aidj.player-mode` / the settings toggle) are
 *  broadcast as `cockpit:aidj-mode` — flip the top-bar fork immediately. */
function listenMode(): void {
  if (modeUnsub) return
  if (!window.cockpit?.on) return
  modeUnsub = window.cockpit.on('cockpit:aidj-mode', (event: unknown) => {
    const ev = event as Record<string, unknown>
    if (ev?.mode === 'dbus' || ev?.mode === 'web') {
      mode.value = ev.mode
    }
  })
}

/** Metadata slot selection changes broadcast as `cockpit:aidj-slots-changed` —
 *  immediately update the status bar tracks counter. */
function listenSlots(): void {
  if (slotsUnsub) return
  if (!window.cockpit?.on) return
  slotsUnsub = window.cockpit.on('cockpit:aidj-slots-changed', (event: unknown) => {
    const ev = event as Record<string, unknown>
    if (typeof ev?.tracks === 'number') {
      sbTracks.value = ev.tracks
    }
    void pollStatus()
  })
}

function handleBtData(data: Record<string, unknown>): void {
  // NOTE: now_playing is intentionally NOT injected into the main chat — a
  // forked persistent session's live activity belongs to the background panel
  // (BtChatView), and runPersistCommand promises "the main chat stays untouched".
  if (data.type === 'status' && data.message === 'started') {
    messages.value.push({
      role: 'system',
      content: `持久模式已启动 | 提示: ${String(data.prompt ?? '')}`,
      timestamp: Date.now(),
      uid: makeUid()
    })
    scrollToBottom()
  }
}

async function pollStatus(): Promise<void> {
  try {
    const result = (await window.cockpit.command('aidj.status')) as Record<string, unknown>
    if (result?.ok && result.status) {
      playerStatus.value = result.status as PlayerStatus
    }
    if (result?.ok) {
      if (typeof result.tracks === 'number') sbTracks.value = result.tracks
      else if (result.tracks === null) sbTracks.value = null
      if (typeof result.memory === 'number') sbMemory.value = result.memory
      if (result.volbal) sbVolbal.value = result.volbal as { enabled: boolean; method: string }
      if (typeof result.recordFreq === 'boolean') sbRecordFreq.value = result.recordFreq
      if (typeof result.listeningStats === 'boolean') sbListening.value = result.listeningStats
      if (result.mode === 'dbus' || result.mode === 'web') mode.value = result.mode
      if (
        result.exportDetail === 'basic' ||
        result.exportDetail === 'detailed' ||
        result.exportDetail === 'advanced'
      ) {
        exportDetail.value = result.exportDetail
      }
      if (result.statusBar) {
        sbOrder.value = {
          tokens: 1,
          context: 2,
          tracks: 3,
          memory: 4,
          volbal: 5,
          record_freq: 6,
          backgrounds: 7,
          listening: 8,
          ...(result.statusBar as Record<string, number>)
        }
      }
    }
  } catch {
    /* noop */
  }
}

async function pollPlayers(): Promise<void> {
  // MPRIS player list is dbus-only — skip in web mode (the command isn't
  // exposed there, so polling it would just burn IPC round-trips).
  if (mode.value !== 'dbus') return
  try {
    const result = (await window.cockpit.command('aidj.list-players')) as Record<string, unknown>
    if (result?.ok && Array.isArray(result.players)) {
      availablePlayers.value = result.players as string[]
      autoMode.value = result.auto === true
      if (autoMode.value) {
        selectedPlayer.value = '__auto__'
      } else {
        const current = result.current as string
        if (current) {
          selectedPlayer.value = current
        }
      }
    }
  } catch {
    /* noop */
  }
}

async function selectPlayer(name: string): Promise<void> {
  if (!name) return
  const result = (await window.cockpit.command('aidj.select-player', {
    name
  })) as Record<string, unknown>
  if (result?.ok) {
    selectedPlayer.value = name
  }
}

function shortPlayer(name: string): string {
  const short = name.replace(/^org\.mpris\.MediaPlayer2\./, '')
  if (short.length <= 10) return short
  return short.slice(0, 5) + '…' + short.slice(-4)
}

const trackText = computed(() => {
  const t = playerStatus.value.track
  if (!t) return '—'
  return t.length > 8 ? t.slice(0, 8) + '…' : t
})

function onKeydown(e: KeyboardEvent): void {
  if (cmdVisible.value && cmdFiltered.value.length) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      cmdActive.value = (cmdActive.value + 1) % cmdFiltered.value.length
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      cmdActive.value = (cmdActive.value - 1 + cmdFiltered.value.length) % cmdFiltered.value.length
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      cmdApply()
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      cmdDismissed.value = true
      return
    }
  }
  if (e.shiftKey && e.key === 'Enter' && !sending.value && !thinking.value) {
    e.preventDefault()
    sendMessage()
  }
}

async function sendMessage(): Promise<void> {
  const text = inputText.value.trim()
  if (!text || sending.value || thinking.value) return

  // Slash-commands run without the AI.
  if (text.startsWith('/')) {
    inputText.value = ''
    await handleCommand(text)
    return
  }

  pendingText.value = text
  inputText.value = ''
  messages.value.push({ role: 'user', content: text, timestamp: Date.now(), uid: makeUid() })
  const placeholderIdx = messages.value.length
  messages.value.push({
    role: 'assistant',
    content: '...',
    timestamp: Date.now(),
    uid: makeUid()
  })
  scrollToBottom()

  sending.value = true
  // Agent workflow events of this request, pulled incrementally with the
  // stream status and shown as a live card above the reply.
  const wfEvents: Record<string, unknown>[] = []
  // `since` = the offset the poll asked from. Polls can overlap or arrive late
  // (slow / backgrounded phone), so only append what is beyond what we have —
  // appending blindly repeated the same workflow steps over and over.
  const takeWorkflow = (r: Record<string, unknown> | null, since: number): void => {
    if (!r?.ok || !Array.isArray(r.workflow) || !r.workflow.length) return
    const fresh = (r.workflow as Record<string, unknown>[]).slice(wfEvents.length - since)
    if (!fresh.length) return
    wfEvents.push(...fresh)
    const m = messages.value[placeholderIdx]
    if (m) m.workflow = [...wfEvents]
    // Live tokens: every finished LLM call of this request; context = latest LoopAgent call.
    const { total, lastLoop } = usageOfEvents(wfEvents)
    liveUsage.value = total
    if (lastLoop) lastContext.value = { prompt: lastLoop.prompt, completion: lastLoop.completion }
  }
  let charTimer: ReturnType<typeof setInterval> | null = null
  let polling = false
  charTimer = setInterval(async () => {
    if (!sending.value) {
      if (charTimer) clearInterval(charTimer)
      return
    }
    // One poll at a time: the 200ms tick must not pile up requests while the
    // host / network is slow.
    if (polling) return
    polling = true
    try {
      const since = wfEvents.length
      const r = (await window.cockpit.command('aidj.stream-status', {
        since
      })) as Record<string, unknown>
      takeWorkflow(r, since)
      if (r?.ok) {
        const msg = messages.value[placeholderIdx]
        if (!msg) return
        if (typeof r.chars === 'number') msg.chars = r.chars as number
        if (r.retrying === true) {
          const elapsed = Math.round(((r.retryElapsed as number) ?? 0) / 1000)
          const err = (r.retryLastError as string) || ''
          msg.content = `重试中(${String(r.retryAttempt ?? 0)}: 已经${elapsed}s)${err ? `\n⚠️ ${err}` : ''}`
        }
      }
    } catch {
      /* noop */
    } finally {
      polling = false
    }
  }, 200)
  try {
    const result = (await window.cockpit.command('aidj.generate', {
      prompt: text
    })) as Record<string, unknown>
    if (messages.value[placeholderIdx] == null) return
    // Final events (the poll may have missed the last few).
    const since = wfEvents.length
    takeWorkflow(
      (await window.cockpit.command('aidj.stream-status', { since }).catch(() => null)) as Record<
        string,
        unknown
      > | null,
      since
    )
    const workflow = wfEvents.length ? [...wfEvents] : undefined
    if (result?.ok) {
      liveUsage.value = null
      if (result.tokens) {
        const tk = result.tokens as Partial<UsageBreakdown>
        lastTokens.value = {
          prompt: tk.prompt ?? 0,
          completion: tk.completion ?? 0,
          cached: tk.cached ?? 0,
          byAgent: tk.byAgent ?? {}
        }
      }
      if (result.context)
        lastContext.value = result.context as { prompt: number; completion: number }
      const pl = result.playlist as { name: string; path: string }[] | undefined
      const placeholderUid = messages.value[placeholderIdx]?.uid
      if (pl && pl.length > 0) {
        messages.value[placeholderIdx] = {
          role: 'assistant',
          content: (result.intro as string) || t('aidj.chat.playlist_recommended', '推荐歌单'),
          playlist: pl as ChatMessage['playlist'],
          timestamp: Date.now(),
          uid: placeholderUid ?? makeUid(),
          workflow
        }
      } else if (result.intro) {
        messages.value[placeholderIdx] = {
          role: 'assistant',
          content: result.intro as string,
          timestamp: Date.now(),
          uid: placeholderUid ?? makeUid(),
          workflow
        }
        messages.value.push({
          role: 'system',
          content: t('aidj.no_match_hint'),
          timestamp: Date.now(),
          uid: makeUid()
        })
      } else {
        messages.value[placeholderIdx] = {
          role: 'assistant',
          content: t('aidj.chat.no_output', '（AI 无输出）'),
          timestamp: Date.now(),
          uid: placeholderUid ?? makeUid(),
          workflow
        }
      }
    } else {
      messages.value[placeholderIdx] = {
        role: 'assistant',
        content: `错误: ${(result?.error as string) || t('aidj.chat.request_failed', '请求失败')}`,
        timestamp: Date.now(),
        uid: messages.value[placeholderIdx]?.uid ?? makeUid(),
        workflow
      }
    }
  } catch (e: unknown) {
    if (e instanceof DOMException && e.name === 'AbortError') return
    if (messages.value[placeholderIdx] == null) return
    messages.value[placeholderIdx] = {
      role: 'assistant',
      content: `错误: ${e instanceof Error ? e.message : String(e)}`,
      timestamp: Date.now(),
      uid: messages.value[placeholderIdx]?.uid ?? makeUid()
    }
  } finally {
    if (charTimer) clearInterval(charTimer)
    sending.value = false
    // Failed / aborted request: what was already spent still counts.
    if (liveUsage.value) {
      lastTokens.value = mergeUsage(lastTokens.value, liveUsage.value)
      liveUsage.value = null
    }
    scrollToBottom()
  }
}

async function stopSending(): Promise<void> {
  await window.cockpit.command('aidj.abort')
  sending.value = false
  inputText.value = pendingText.value
  pendingText.value = ''
  messages.value.splice(-2)
  scrollToBottom()
}

async function handlePlayAll(songs: { name: string; path: string }[]): Promise<void> {
  if (!songs.length) return
  let webMode = false
  try {
    const statusRes = (await window.cockpit.command('aidj.status')) as Record<string, unknown>
    const status = statusRes?.status as { player?: string } | undefined
    webMode = statusRes?.mode === 'web'
    const resolved = status?.player || ''
    const player = resolved || (selectedPlayer.value !== '__auto__' ? selectedPlayer.value : '')

    // MPRIS-only occupancy check — the built-in web player owns its queue, and
    // the dbus-gated query would just log "unknown command" in web mode.
    if (!webMode) {
      const list = (await window.cockpit.command('aidj.continuous-list')) as Record<string, unknown>
      const tasks = (list?.tasks ?? []) as { player: string }[]
      const occupied = player ? tasks.some((t) => t.player === player) : false

      if (occupied) {
        pendingPlayAll.value = songs
        playAllConfirm.value = true
        return
      }
    }
  } catch {
    /* fall through to direct send */
  }
  doPlayAll(songs, webMode)
}

function doPlayAll(songs: { name: string; path: string }[], append = false): void {
  const paths = songs.map((s) => s.path)
  // Web: PUSH onto the existing queue instead of replacing it — the current
  // track keeps playing and the batch joins the tail (dbus ignores append).
  window.cockpit.command('aidj.send', { path: paths, append })
  pollStatus()
}

function confirmPlayAll(): void {
  playAllConfirm.value = false
  if (pendingPlayAll.value) {
    doPlayAll(pendingPlayAll.value)
    pendingPlayAll.value = null
  }
}

function showSnack(
  text: string,
  color: 'success' | 'error' | 'warning' | 'info' = 'success'
): void {
  if (snackTimer) clearTimeout(snackTimer)
  snackText.value = text
  snackColor.value = color
  snackOpen.value = true
  snackTimer = setTimeout(() => {
    snackOpen.value = false
    snackTimer = null
  }, 2600)
}

onUnmounted(() => {
  if (snackTimer) clearTimeout(snackTimer)
})

async function handleContinuous(songs: { name: string; path: string }[]): Promise<void> {
  if (!songs.length) return
  try {
    const statusRes = (await window.cockpit.command('aidj.status')) as Record<string, unknown>
    const status = statusRes?.status as { player?: string } | undefined
    const mode = statusRes?.mode as string | undefined
    const resolved = status?.player || ''
    const player = resolved || (selectedPlayer.value !== '__auto__' ? selectedPlayer.value : '')

    // Web backend: the built-in engine auto-advances its queue, so "continuous"
    // is just sending — there is no MPRIS continuous task to manage in web mode.
    if (mode === 'web') {
      await window.cockpit.command('aidj.send', { path: songs.map((s) => s.path) })
      showSnack(
        tt('aidj.chat.queued_web', { n: songs.length }, `已加入内置播放器队列 (${songs.length} 首)`)
      )
      pollStatus()
      return
    }

    const list = (await window.cockpit.command('aidj.continuous-list')) as Record<string, unknown>
    const tasks = (list?.tasks ?? []) as { taskId: string; player: string }[]
    const existing = tasks.find((t) => t.player === player && player)

    if (existing) {
      const r = (await window.cockpit.command('aidj.continuous-enqueue', {
        task: existing.taskId,
        songs: JSON.stringify(songs.map((s) => ({ name: s.name, path: s.path })))
      })) as Record<string, unknown>
      if (r?.ok) {
        const total = (r.total as number) ?? songs.length
        showSnack(
          tt('aidj.chat.queued_continuous', { n: total }, `已加入连续播放队列 (共 ${total} 首)`)
        )
      } else {
        showSnack(
          `${t('aidj.chat.enqueue_failed', '加入队列失败')}: ${(r?.error as string) || t('aidj.chat.unknown_error', '未知错误')}`,
          'error'
        )
      }
      return
    }

    const r = (await window.cockpit.btJob('aidj.continuous', {
      songs: songs.map((s) => ({ name: s.name, path: s.path })),
      player: player || '__auto__',
      view: 'continuous',
      tags: ['aidj-playback']
    })) as Record<string, unknown>
    if (r?.ok && r.task) {
      showSnack(
        tt(
          'aidj.chat.continuous_started',
          { n: songs.length },
          `已启动连续播放后台任务 (${songs.length} 首)`
        )
      )
    } else {
      showSnack(
        `${t('aidj.chat.continuous_failed', '启动连续播放失败')}: ${(r?.error as string) || t('aidj.chat.unknown_error', '未知错误')}`,
        'error'
      )
    }
  } catch (e: unknown) {
    showSnack(
      `${t('aidj.chat.push_failed', '推送到后台失败')}: ${e instanceof Error ? e.message : String(e)}`,
      'error'
    )
  }
}

async function handlePlayOne(song: { path: string }): Promise<void> {
  await window.cockpit.command('aidj.send', { path: [song.path] })
  pollStatus()
}

function handleReorder(msgIdx: number, songs: { name: string; path: string }[]): void {
  const msg = messages.value[msgIdx]
  if (msg) {
    msg.playlist = songs
  }
}

/** Persistent mode: start a background chat session with the current conversation copied in. */
/** /persist — fork the current conversation into a `(Copy)` session and run it
 *  persistently in the background (auto-generates and pushes to the continuous
 *  player). The forked session shows up in the session list; the persistent
 *  task's live chat lives in the background panel. */
async function runPersistCommand(prompt: string): Promise<void> {
  // The conversation (including this prompt) lives in the forked PersistSession
  // shown in the background panel — the main chat stays untouched, and the
  // prompt is counted into the AI context exactly once (the last history line).
  try {
    // Fork the backend's current session (named `(Copy) <orig>`); when there's
    // no session yet (fresh chat) the chat job falls back to a new one.
    let sessionId = ''
    const fork = (await window.cockpit.command('aidj.session-fork')) as {
      ok?: boolean
      sessionId?: string
    } | null
    if (fork?.ok && fork.sessionId) sessionId = fork.sessionId

    const statusRes = (await window.cockpit.command('aidj.status')) as Record<string, unknown>
    const status = statusRes?.status as { player?: string } | undefined
    const resolved = status?.player || ''
    const player = resolved || (selectedPlayer.value !== '__auto__' ? selectedPlayer.value : '')

    const rollingHistory: string[] = []
    for (const m of messages.value) {
      if (m.playlist && m.playlist.length > 0) {
        for (const s of m.playlist) {
          rollingHistory.push(s.name)
        }
      }
    }

    // The conversation so far + the persist prompt (exactly once).
    const history: ChatMessage[] = [
      ...messages.value.map((m) => ({
        role: m.role,
        content: m.content,
        playlist: m.playlist ? JSON.parse(JSON.stringify(m.playlist)) : undefined,
        // UI-only workflow cards travel along for the background view's replay.
        workflow: m.workflow ? JSON.parse(JSON.stringify(m.workflow)) : undefined,
        timestamp: m.timestamp
      })),
      { role: 'user', content: prompt, timestamp: Date.now() }
    ]

    const result = (await window.cockpit.btJob('aidj.chat', {
      prompt,
      history: JSON.parse(JSON.stringify(history)),
      rollingHistory,
      sessionId,
      player: player || '__auto__',
      view: 'chat',
      tags: ['aidj-playback']
    })) as Record<string, unknown>
    if (result?.task || result?.ok) {
      const task = result.task as { id?: string } | undefined
      if (task?.id) persistentTaskId.value = task.id
      showSnack(
        sessionId
          ? t('aidj.chat.persist_forked', '已分支当前会话并启动持久播放（可在后台面板继续对话）')
          : t('aidj.chat.persist_started', '已在后台启动持续会话，可打开后台面板继续对话')
      )
    } else {
      showSnack(
        `${t('aidj.chat.persist_start_failed', '启动持续会话失败')}: ${(result?.error as string) || t('aidj.chat.unknown_error', '未知错误')}`,
        'error'
      )
    }
  } catch (e: unknown) {
    showSnack(
      `${t('aidj.chat.persist_start_failed', '启动持续会话失败')}: ${e instanceof Error ? e.message : String(e)}`,
      'error'
    )
  }
}

/** /persist-stop — stop the running persistent chat task. */
async function stopPersistent(): Promise<void> {
  if (persistentTaskId.value) {
    await window.cockpit.command('background.stop', { id: persistentTaskId.value }).catch(() => {})
    persistentTaskId.value = ''
    showSnack(t('aidj.chat.persist_stopped', '已停止持久会话'))
  } else {
    showSnack(t('aidj.chat.persist_none', '没有运行中的持久会话'), 'warning')
  }
}

function scrollToBottom(): void {
  nextTick(() => {
    if (chatContainer.value) {
      chatContainer.value.scrollTop = chatContainer.value.scrollHeight
    }
  })
}

/** Scrolling near the top of the chat area expands the rendered window
 *  upward (load older messages) while keeping the visible position stable. */
async function onChatScroll(): Promise<void> {
  const el = chatContainer.value
  if (!el || windowLoading.value) return
  if (el.scrollTop > 48 || windowSize.value >= messages.value.length) return
  windowLoading.value = true
  const h0 = el.scrollHeight
  const st0 = el.scrollTop
  windowSize.value = Math.min(messages.value.length, windowSize.value + 60)
  await nextTick()
  // Content prepended above → the previous viewport shifted down by the delta.
  el.scrollTop = st0 + (el.scrollHeight - h0)
  windowLoading.value = false
}

const ctxMenu = ref(false)
const ctxPos = ref({ x: 0, y: 0 })
const ctxTarget = ref('')
const ctxIsAi = ref(false)
const ctxSongs = ref<{ name: string }[]>([])
const ctxMsgIndex = ref(-1)
let ctxCloseTimer: ReturnType<typeof setTimeout> | null = null

function handleContextMenu(
  e: MouseEvent,
  content: string,
  isAi: boolean,
  songs: { name: string }[],
  msgIndex: number
): void {
  e.preventDefault()
  e.stopPropagation()
  ctxTarget.value = content
  ctxIsAi.value = isAi
  ctxSongs.value = songs
  ctxMsgIndex.value = msgIndex
  const pos = { x: e.clientX + 8, y: e.clientY + 8 }
  if (ctxMenu.value) {
    ctxMenu.value = false
    if (ctxCloseTimer) clearTimeout(ctxCloseTimer)
    ctxCloseTimer = setTimeout(() => {
      ctxPos.value = pos
      ctxMenu.value = true
    }, 120)
  } else {
    ctxPos.value = pos
    ctxMenu.value = true
  }
}

async function doRevert(): Promise<void> {
  const idx = ctxMsgIndex.value
  if (idx < 0) return
  ctxMenu.value = false
  // Count user/assistant messages BEFORE the clicked one (skip now_playing pseudo-messages).
  let keep = 0
  for (let i = 0; i < idx && i < messages.value.length; i++) {
    const m = messages.value[i]
    if (
      (m.role === 'user' || m.role === 'assistant') &&
      !(m.role === 'assistant' && m.content.startsWith('▶ 播放'))
    ) {
      keep++
    }
  }
  const removed = messages.value.splice(idx)
  try {
    const rv = (await window.cockpit.command('aidj.revert', { keep })) as {
      tokens?: UsageBreakdown
      context?: { prompt: number; completion: number }
    }
    // Counters now cover only the kept turns.
    if (rv) applyRestored(rv)
  } catch (e) {
    messages.value.splice(idx, 0, ...removed)
    showSnack(`回退失败: ${e instanceof Error ? e.message : String(e)}`, 'error')
    return
  }
  showSnack(`已回退到第 ${keep} 条消息`)
  scrollToBottom()
}

/** Context-menu 「从此处分支」— fork the current session, keeping the
 *  conversation UP TO AND INCLUDING the clicked message (the branch diverges
 *  from there), and switch to it. */
async function doFork(): Promise<void> {
  const idx = ctxMsgIndex.value
  if (idx < 0) return
  ctxMenu.value = false
  let keep = 0
  for (let i = 0; i <= idx && i < messages.value.length; i++) {
    const m = messages.value[i]
    if (
      (m.role === 'user' || m.role === 'assistant') &&
      !(m.role === 'assistant' && m.content.startsWith('▶ 播放'))
    ) {
      keep++
    }
  }
  if (keep <= 0) {
    showSnack(
      t('aidj.chat.fork_no_history', '无法从此处分支：该消息之前没有可保留的对话'),
      'warning'
    )
    return
  }
  const r = (await window.cockpit.command('aidj.session-fork', {
    keep,
    become: true
  })) as {
    ok?: boolean
    sessionId?: string
    title?: string
    messages?: ChatMessage[]
    error?: string
    tokens?: UsageBreakdown
    context?: { prompt: number; completion: number }
  }
  if (!r?.ok) {
    showSnack(r?.error || t('aidj.chat.fork_failed', '分支失败'), 'error')
    return
  }
  messages.value = (r.messages ?? []).map((m) => ({ ...m, uid: makeUid() }))
  windowSize.value = 60
  inputText.value = ''
  sending.value = false
  // 分支后成为新会话：token 计数 = 保留下来的那几轮（从会话记录恢复），memory 由 pollStatus 拉取。
  applyRestored(r)
  scrollToBottom()
  showSnack(`已分支为「${r.title || 'Copy'}」，从此处继续`)
}

// ---------------------------------------------------------------------------
// Markdown export — dump the current conversation (messages + playlists).
// App.vue's copyCurrentView calls toMarkdown() for the copy-view shortcut.
// ---------------------------------------------------------------------------
/** Settings → 复制 / 导出 Markdown 的详细程度 (refreshed with the status poll). */
const exportDetail = ref<ExportDetail>('basic')

function toMarkdown(): string {
  const lines: string[] = []
  const level = exportDetail.value
  const tr = (x: WfText): string =>
    translateTemplate(
      uiLang.value,
      x.key,
      Object.fromEntries(Object.entries(x.vars).map(([k, v]) => [k, String(v)])),
      x.fallback
    )
  for (const m of messages.value) {
    if (m.role === 'user') {
      lines.push(`**You**:\n\n${m.content}\n`)
    } else if (m.role === 'assistant') {
      if (m.content === '...') continue
      if (m.content.startsWith('▶ 播放')) {
        lines.push(`> ${m.content}\n`)
        continue
      }
      lines.push(`**AI DJ**:\n`)
      // Detailed / advanced: the batch's workflow in front of the reply it produced.
      if (level !== 'basic' && m.workflow?.length) {
        for (const w of buildWorkflows(m.workflow)) lines.push(workflowToMarkdown(w, level, tr), '')
      }
      lines.push(`${m.content}\n`)
      if (m.playlist && m.playlist.length > 0) {
        m.playlist.forEach((s, i) => lines.push(`${i + 1}. ${s.name}`))
        lines.push('')
      }
    } else if (m.role === 'system' && m.content) {
      lines.push(`> ${m.content}\n`)
    }
  }
  return lines.join('\n').trim() + '\n'
}

/** Load a saved session into the active chat. Exposed to the shell View.
 *  Parsing a long history is slow on the main process, so show a centered
 *  animated loader + parse progress bar instead of a frozen list. */
async function loadSession(sessionId: string): Promise<boolean> {
  loadingSession.value = true
  sessionProgress.value = 0
  const unsub = window.cockpit.on('cockpit:aidj-session-progress', (evt) => {
    const e = evt as { id?: string; done?: number; total?: number }
    if (e.id === sessionId && e.total) {
      sessionProgress.value = Math.round(((e.done ?? 0) / e.total) * 100)
    }
  })
  try {
    const result = (await window.cockpit.command('aidj.sessions.open', {
      id: sessionId
    })) as {
      ok?: boolean
      error?: string
      messages?: ChatMessage[]
      memory?: number
      tokens?: UsageBreakdown
      context?: { prompt: number; completion: number }
    }
    if (!result?.ok) {
      showSnack(result?.error || t('aidj.chat.session_load_failed', '会话加载失败'), 'error')
      return false
    }
    messages.value = (result.messages ?? []).map((m) => ({
      ...m,
      uid: makeUid()
    }))
    windowSize.value = 60
    sending.value = false
    inputText.value = ''
    expanded.value = false
    // 载入另一个会话：token 计数从会话记录恢复（后端已同步），memory 立即反映
    // 新会话已播记忆，不再残留上一个会话的计数。
    applyRestored(result)
    if (typeof result.memory === 'number') sbMemory.value = result.memory
    scrollToBottom()
    showSnack(t('aidj.chat.session_loaded', '已载入会话'))
    return true
  } catch (e) {
    showSnack(
      `${t('aidj.chat.session_load_failed', '会话加载失败')}: ${e instanceof Error ? e.message : String(e)}`,
      'error'
    )
    return false
  } finally {
    unsub()
    loadingSession.value = false
    sessionProgress.value = 0
  }
}

/** New chat (page-menu 「新建会话」): stop any running persistent task, reset
 *  the backend session so the next message starts a fresh conversation, and
 *  clear the view. The new conversation is persisted as a new session and
 *  shows up in the session list afterwards. */
async function newChat(): Promise<void> {
  if (persistentTaskId.value) {
    await window.cockpit.command('background.stop', { id: persistentTaskId.value }).catch(() => {})
    persistentTaskId.value = ''
  }
  await window.cockpit.command('aidj.session-new').catch(() => {})
  messages.value = []
  windowSize.value = 60
  inputText.value = ''
  pendingText.value = ''
  expanded.value = false
  sending.value = false
  thinking.value = false
  // 换 session 后状态栏立即归零：memory 与 token 计数不能残留上一个会话的值。
  sbMemory.value = 0
  lastTokens.value = emptyUsage()
  lastContext.value = { prompt: 0, completion: 0 }
  scrollToBottom()
  showSnack(t('aidj.chat_new', '已新建会话'))
}

defineExpose({ toMarkdown, loadSession, newChat, runPersistCommand })
</script>

<template>
  <div class="aidj-root d-flex flex-column h-100">
    <div class="chat-topbar kit-surface px-4 py-3">
      <div class="chat-topbar-row">
        <v-icon start class="flex-shrink-0">mdi-disc-player</v-icon>
        <span class="text-body-2 font-weight-medium ml-1 flex-shrink-0 now-playing-label">{{
          t('aidj.now_playing')
        }}</span>
        <span class="text-body-2 track-name text-truncate ml-2" :title="playerStatus.track || ''">{{
          trackText
        }}</span>
        <KitChip
          size="inline"
          :tone="
            playerStatus.status === 'Playing'
              ? 'success'
              : playerStatus.status === 'Paused'
                ? 'warning'
                : 'neutral'
          "
          class="ml-2 status-chip flex-shrink-0"
        >
          {{ playerStatus.status }}
        </KitChip>
        <div class="chat-topbar-extra">
          <KitChip
            size="inline"
            :tone="netState === 'ok' ? 'success' : netState === 'checking' ? 'neutral' : 'error'"
            class="status-chip flex-shrink-0 chat-topbar-net"
            :title="
              netState === 'ok'
                ? t('aidj.chat.api_ok', 'AI API 已连接')
                : t('aidj.chat.api_bad', 'AI API 无法连接')
            "
          >
            <span class="d-flex align-center ga-1">
              <v-icon size="12">
                {{
                  netState === 'ok'
                    ? 'mdi-wifi-check'
                    : netState === 'checking'
                      ? 'mdi-wifi-sync'
                      : 'mdi-wifi-off'
                }}
              </v-icon>
              <span class="chat-topbar-net-text">{{
                netState === 'ok'
                  ? 'API'
                  : netState === 'checking'
                    ? '…'
                    : t('aidj.chat.offline', '离线')
              }}</span>
            </span>
          </KitChip>
          <div v-if="mode === 'dbus'" class="player-select-col">
            <KitSelect
              :model-value="selectedPlayer"
              :items="[
                { title: t('aidj.current_active', '当前激活'), value: '__auto__' },
                ...availablePlayers.map((p) => ({ title: shortPlayer(p), value: p }))
              ]"
              size="sm"
              class="player-select"
              :placeholder="t('aidj.select_player', '选择播放器')"
              @update:model-value="selectPlayer(String($event ?? '__auto__'))"
            />
          </div>
        </div>
      </div>
    </div>

    <KitDivider />

    <div
      ref="chatContainer"
      class="chat-area d-flex flex-column flex-grow-1 overflow-y-auto px-4 py-3"
      @scroll="onChatScroll"
    >
      <TransitionGroup name="msg" tag="div" class="d-flex flex-column ga-3 flex-grow-1">
        <KitEmpty
          v-if="messages.length === 0"
          key="empty"
          class="empty-state flex-grow-1"
          icon="mdi-music-note-plus"
          :title="t('aidj.heading')"
          :text="t('aidj.input_placeholder')"
        />

        <ChatMessageVue
          v-for="(msg, idx) in visibleMessages"
          :key="msg.uid ?? msg.timestamp"
          :message="msg"
          :index="messages.length - visibleMessages.length + idx"
          :continuous-enabled="mode === 'dbus'"
          @play-all="handlePlayAll"
          @play-one="handlePlayOne"
          @reorder="
            (songs: any) => handleReorder(messages.length - visibleMessages.length + idx, songs)
          "
          @context-menu="handleContextMenu"
          @continuous="handleContinuous"
        />
      </TransitionGroup>

      <!-- Session-loading overlay: centered three-dot pulse + parse progress. -->
      <div v-if="loadingSession" class="session-loading">
        <div class="loading-dots" aria-hidden="true"><span></span><span></span><span></span></div>
        <div class="text-caption text-medium-emphasis mt-2">{{ t('aidj.session_loading') }}</div>
        <KitProgress :value="sessionProgress" class="mt-3 session-progress" :height="4" />
      </div>
    </div>

    <KitDivider />

    <div
      ref="overlayEl"
      class="input-overlay kit-surface"
      :class="{ 'input-expanded': expanded }"
      :style="overlayStyle"
    >
      <div ref="contentRef" class="overlay-content">
        <ChatStatusBar
          :visible-status="visibleStatus"
          :last-tokens="shownTokens"
          :last-context="lastContext"
          :tracks="sbTracks"
          :memory="sbMemory"
          :volbal="sbVolbal"
          :record-freq="sbRecordFreq"
          :listening="sbListening"
          :backgrounds="sbBackgrounds"
          @toggle-volbal="toggleVolbal"
          @toggle-record-freq="toggleRecordFreq"
          @toggle-listening="toggleListening"
          @clear-memory="clearMemory"
        />

        <div v-if="!expanded" class="input-bar d-flex ga-2 align-center px-4">
          <div class="textarea-wrap flex-grow-1">
            <KitTextarea
              v-model="inputText"
              size="sm"
              :rows="1"
              resize="none"
              :placeholder="t('aidj.input_placeholder')"
              :disabled="thinking"
              class="input-textarea"
              @keydown="onKeydown"
            />
            <KitButton
              v-if="inputText.includes('\n')"
              size="sm"
              variant="ghost"
              class="expand-btn"
              :title="t('aidj.expand')"
              @click="expanded = true"
              >&lt;&gt;</KitButton
            >
          </div>

          <KitButton
            v-if="sending"
            size="sm"
            variant="danger"
            icon="mdi-stop"
            class="flex-shrink-0"
            @click="stopSending"
          >
            {{ t('aidj.stop') }}
          </KitButton>
          <KitButton
            v-else
            size="sm"
            variant="primary"
            icon="mdi-send"
            :disabled="!inputText.trim()"
            class="flex-shrink-0"
            @click="sendMessage"
          >
            {{ t('aidj.send') }}
          </KitButton>
        </div>

        <div v-else class="expanded-panel d-flex flex-column flex-grow-1">
          <div class="d-flex align-center ga-2 px-4 pt-1">
            <span class="flex-grow-1" />

            <KitButton
              size="sm"
              variant="ghost"
              icon="mdi-chevron-down"
              class="flex-shrink-0"
              :title="t('aidj.collapse')"
              @click="expanded = false"
            >
              {{ t('aidj.collapse') }}
            </KitButton>

            <KitButton
              v-if="sending"
              size="sm"
              variant="danger"
              icon="mdi-stop"
              class="flex-shrink-0"
              @click="stopSending"
            >
              {{ t('aidj.stop') }}
            </KitButton>
            <KitButton
              v-else
              size="sm"
              variant="primary"
              icon="mdi-send"
              :disabled="!inputText.trim()"
              class="flex-shrink-0"
              @click="sendMessage"
            >
              {{ t('aidj.send') }}
            </KitButton>
          </div>

          <div class="expanded-textarea-wrap flex-grow-1 px-4">
            <KitTextarea
              v-model="inputText"
              :rows="8"
              resize="none"
              :placeholder="t('aidj.input_placeholder')"
              :disabled="thinking"
              class="h-100 input-textarea"
              @keydown="onKeydown"
            />
          </div>
        </div>
      </div>
    </div>

    <ChatSlashPopup
      v-if="cmdVisible"
      :commands="cmdFiltered"
      :active="cmdActive"
      :bottom="overlayH + 8"
      @select="cmdActive = $event"
      @apply="cmdApply($event)"
    />

    <KitModal
      v-model="playAllConfirm"
      :title="t('aidj.chat.overwrite_confirm', '覆盖播放列表？')"
      icon="mdi-alert-circle-outline"
      :max-width="440"
    >
      <div class="text-body-2">
        {{
          t(
            'aidj.chat.overwrite_warn',
            '该播放器上有一个连续播放后台任务正在推送歌曲。直接播放全部可能与之冲突（两个来源会争抢切歌），冲突需要你自行处理。确认仍要播放全部吗？'
          )
        }}
      </div>
      <template #footer>
        <KitButton variant="ghost" @click="playAllConfirm = false">
          {{ t('aidj.cancel', '取消') }}
        </KitButton>
        <KitButton variant="primary" @click="confirmPlayAll">
          {{ t('aidj.chat.overwrite_play', '覆盖并播放') }}
        </KitButton>
      </template>
    </KitModal>

    <Teleport to="body">
      <div v-if="snackOpen" class="aidj-toast kit-surface" :data-tone="snackColor">
        <span>{{ snackText }}</span>
        <KitButton
          icon-only
          size="sm"
          variant="ghost"
          icon="mdi-close"
          @click="snackOpen = false"
        />
      </div>
    </Teleport>

    <ContextMenu
      v-model="ctxMenu"
      :x="ctxPos.x"
      :y="ctxPos.y"
      :content="ctxTarget"
      :is-ai="ctxIsAi"
      :songs="ctxSongs"
      :can-revert="ctxMsgIndex >= 0"
      @revert="doRevert"
      @fork="doFork"
    />
  </div>
</template>

<style scoped>
.aidj-root {
  position: absolute;
  inset: 0;
  overflow: hidden;
}
.chat-area {
  min-height: 0;
  /* No smooth scroll: programmatic scroll-to-bottom on a long history would
     animate the whole distance and take seconds. Instant jump instead. */
  scroll-behavior: auto;
}
.chat-area::-webkit-scrollbar {
  width: 6px;
}
.chat-area::-webkit-scrollbar-thumb {
  background: rgba(var(--v-theme-on-surface-variant), 0.45);
  border-radius: 3px;
}
.input-overlay {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: rgba(var(--v-theme-surface), var(--glass-a, 0.2));
  backdrop-filter: blur(18px) saturate(1.2);
  -webkit-backdrop-filter: blur(18px) saturate(1.2);
  border-top: 1px solid rgba(var(--v-theme-surface-bright), 0.28);
  transition: height 0.28s cubic-bezier(0.4, 0, 0.2, 1);
  overflow: hidden;
}
.input-overlay.input-expanded {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 10;
  box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.35);
}
.overlay-content {
  display: flex;
  flex-direction: column;
  flex: 1 0 auto;
  min-height: 0;
}
.expanded-textarea-wrap {
  min-height: 0;
  padding-bottom: calc(14px + env(safe-area-inset-bottom, 0px));
}
.expanded-textarea-wrap :deep(.kit-textarea),
.expanded-textarea-wrap :deep(textarea) {
  height: 100% !important;
  max-height: none !important;
}
.session-loading {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: rgba(var(--v-theme-surface), var(--glass-a, 0.35));
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  z-index: 5;
}
.loading-dots {
  display: flex;
  gap: 8px;
}
.loading-dots span {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: rgb(var(--v-theme-primary));
  animation: aidj-dot-bounce 1.1s infinite ease-in-out;
}
.loading-dots span:nth-child(2) {
  animation-delay: 0.15s;
}
.loading-dots span:nth-child(3) {
  animation-delay: 0.3s;
}
@keyframes aidj-dot-bounce {
  0%,
  60%,
  100% {
    transform: translateY(0);
    opacity: 0.5;
  }
  30% {
    transform: translateY(-8px);
    opacity: 1;
  }
}
.session-progress {
  width: min(280px, 60%);
}
.textarea-wrap {
  position: relative;
  flex: 1 1 auto;
  min-width: 120px;
}
.expand-btn {
  position: absolute;
  top: 6px;
  right: 8px;
  min-width: 36px;
  opacity: 0.6;
  z-index: 1;
}
.expand-btn:hover {
  opacity: 1;
}
.expanded-btn {
  top: 8px;
  right: 12px;
}
.input-textarea {
  min-width: 120px;
}
/* 占位文字只占一行：窄屏下换行会露出被裁掉的半截第二行 */
.input-textarea :deep(textarea::placeholder) {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.input-bar {
  flex-shrink: 0;
  padding-bottom: calc(14px + env(safe-area-inset-bottom, 0px));
}
.input-bar > :deep(.kit-btn) {
  flex: 0 0 auto;
}

.aidj-toast {
  position: fixed;
  top: 20px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 9500;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px 6px 16px;
  border-radius: 999px;
  font-size: 0.875rem;
  font-weight: 500;
  box-shadow: var(--kit-shadow-md);
}

.aidj-toast[data-tone='error'] {
  color: rgb(var(--v-theme-error));
}

.aidj-toast[data-tone='warning'] {
  color: rgb(var(--v-theme-warning));
}
.player-select-col {
  min-width: 200px;
  max-width: 280px;
}
/* Now-playing bar: one flex row on the desktop (identical layout to before),
   two rows on a phone — (icon + 正在播放 + track + status) then (net chip +
   player select), so nothing overlaps at ~360–430px. */
.chat-topbar-row {
  display: flex;
  align-items: center;
  min-width: 0;
}
.chat-topbar-extra {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  margin-inline-start: auto;
}
.chat-topbar-net {
  margin-inline-start: 8px;
}
/* 窄屏：一行放下（图标 + 曲目 + 状态 + API 圆点），「正在播放」文字与 API 文字省掉；
   右侧留出页面菜单按钮的位置（View.vue 把菜单把手放在这一行右端）。
   只有 dbus 模式的播放器下拉才另起一行。 */
@media (max-width: 720px) {
  .chat-topbar {
    padding: 8px 56px 8px 12px !important;
    min-height: 56px;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .chat-topbar-row {
    flex-wrap: wrap;
    row-gap: 8px;
  }
  .now-playing-label {
    display: none;
  }
  .track-name {
    margin-left: 4px !important;
  }
  .chat-topbar-extra {
    flex: 0 0 auto;
    margin-inline-start: 6px;
  }
  .chat-topbar-net {
    margin-inline-start: 0;
  }
  .chat-topbar-net-text {
    display: none;
  }
  /* dbus 模式：API 圆点 + 播放器下拉整体换到第二行 */
  .chat-topbar-extra:has(.player-select-col) {
    flex: 1 1 100%;
    margin-inline-start: 0;
  }
  .player-select-col {
    flex: 1 1 auto;
    min-width: 0;
    max-width: none;
  }
  .player-select {
    min-width: 0;
  }
}
.track-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.player-select {
  min-width: 160px;
}
.player-select :deep(.v-field) {
  font-size: 0.8rem;
}
.player-select :deep(.v-select__selection) {
  font-size: 0.8rem;
}

.msg-enter-active {
  transition: all 0.3s ease-out;
}
.msg-enter-from {
  opacity: 0;
  transform: translateY(8px);
}
.msg-leave-active {
  transition: all 0.2s ease-in;
}
.msg-leave-to {
  opacity: 0;
  transform: translateX(-20px);
}

.expanded-panel {
  min-height: 0;
  flex-shrink: 0;
}
</style>
