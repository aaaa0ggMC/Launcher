<script setup lang="ts">
import { ref, watch, onMounted, onBeforeUnmount, computed, inject } from 'vue'
import type { Ref } from 'vue'
import { DEFAULT_PERSONA, DEFAULT_LYRICS_CFG, LEGACY_DEFAULT_PERSONAS } from '../types'
import { DEFAULT_LOOP_POLICY, type LoopPolicy } from '../loop/policy'
import AgentModelsPanel from './AgentModelsPanel.vue'
import { translate, translateTemplate } from '../../../main/ui/i18n'
import {
  KitAlert,
  KitButton,
  KitCard,
  KitChip,
  KitDivider,
  KitGrid,
  KitHint,
  KitModal,
  KitSection,
  KitSelect,
  KitSlider,
  KitSwitch,
  KitTabs,
  KitTextarea,
  KitTextField
} from '@ui/kit'

defineOptions({ name: 'cockpit-aidj-settings' })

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

/** Localized labels for dynamic field keys (metadata inject + status bar). */
const injectLabels: Record<string, string> = {
  genre: t('aidj.settings.inject_genre', '风格'),
  emotion: t('aidj.settings.inject_emotion', '情绪'),
  language: t('aidj.settings.inject_language', '语言'),
  loudness: t('aidj.settings.inject_loudness', '响度'),
  review: t('aidj.settings.inject_review', '乐评')
}
const statusLabels: Record<string, string> = {
  tokens: t('aidj.settings.status_tokens', 'Token 数'),
  context: t('aidj.settings.status_context', '上下文'),
  tracks: t('aidj.settings.status_tracks', '曲目'),
  memory: t('aidj.settings.status_memory', '记忆'),
  volbal: t('aidj.settings.status_volbal', '响度平衡'),
  record_freq: t('aidj.settings.status_record_freq', '播放频次'),
  backgrounds: t('aidj.settings.status_backgrounds', '后台任务'),
  listening: t('aidj.settings.status_listening', '时长统计')
}

/** Localized label for a dynamic field key (metadata inject / status bar). */
function labelFor(k: string): string {
  return injectLabels[k] ?? statusLabels[k] ?? k
}

const model = ref('')
const baseUrl = ref('')
// Keys are write-only: the field starts empty; typing replaces the saved key.
const apiKey = ref('')
const apiKeySet = ref(false)
const tavilySet = ref(false)
const ncmBaseUrl = ref('')
const ncmMode = ref<'auto' | 'external' | 'builtin'>('auto')
const ncmApproved = ref(false)
const bilibiliApproved = ref(false)
const bilibiliEnabled = ref(false)
const audioOnly = ref(false)

const ncmCliEnabled = ref(false)
const pyncmApproved = ref(false)
const pyncmEnabled = ref(false)
const pyncmDialog = ref(false)
const ncmDownloadDir = ref('')
const pyncmLoadPath = ref('~/Apps/ncm_info')
const pyncmQuality = ref<'standard' | 'exhigh' | 'lossless' | 'hires'>('exhigh')
const pyncmTemplate = ref('{artists} - {track}')
const pyncmLyricNo = ref('lrc tlyric romalrc yrc')
const pyncmExtraArgs = ref('')
const ncmDetecting = ref(false)
const ncmDetectInfo = ref<{
  ncmCli: {
    available: boolean
    path?: string
    version?: string
    configured?: boolean
    error?: string
  }
  pyncm: { available: boolean; path?: string; version?: string; error?: string }
  downloadDir: string
} | null>(null)

interface BiliProfileState {
  isLogin: boolean
  mid?: number
  uname?: string
  face?: string
  money?: number
  level?: number
  vipType?: number
  vipStatus?: number
  vipDueDate?: number
}
const biliProfile = ref<BiliProfileState | null>(null)
const biliProfileLoading = ref(false)
const biliSourcePath = ref<string | null>(null)

const ncmDialog = ref(false)
const biliDialog = ref(false)

const qrDialog = ref(false)
const qrLoading = ref(false)
const qrDataUrl = ref('')
const qrcodeKey = ref('')
const qrStatusText = ref('')
let qrPollTimer: ReturnType<typeof setInterval> | null = null

const importDialog = ref(false)
const importTab = ref<'file' | 'text'>('file')
const importFilePath = ref('')
const importTextContent = ref('')
const importSubmitting = ref(false)
const importErrorMsg = ref('')

const ncmModeItems = computed(() => {
  if (!ncmApproved.value) {
    return [
      {
        title: t('aidj.settings.ncm_mode_external', '外部服务（仅 NCM API 地址）'),
        value: 'external'
      }
    ]
  }
  return [
    { title: t('aidj.settings.ncm_mode_auto', 'Auto（外部优先，内置兜底）'), value: 'auto' },
    {
      title: t('aidj.settings.ncm_mode_external', '外部服务（仅 NCM API 地址）'),
      value: 'external'
    },
    { title: t('aidj.settings.ncm_mode_builtin', '内置（进程内直连网易）'), value: 'builtin' }
  ]
})
const dbusTarget = ref('vlc')
const startFromNowTemplate = ref('从 {info} 开始')
const playerMode = ref<'dbus' | 'web' | ''>('')
const isLinux = window.cockpit?.platform === 'linux'
const playerModeItems = computed(() =>
  isLinux
    ? [
        { title: t('aidj.settings.backend_dbus', '外部播放器 (MPRIS / DBus)'), value: 'dbus' },
        { title: t('aidj.settings.backend_web', '内置播放器'), value: 'web' }
      ]
    : [{ title: t('aidj.settings.backend_web', '内置播放器'), value: 'web' }]
)
const musicFolders = ref<string[]>([])
const musicFolderInput = ref('')
const lyricsFolders = ref<string[]>([])
const lyricsFolderInput = ref('')
const lyricsCfg = ref({ ...DEFAULT_LYRICS_CFG })
const autoPlay = ref(true)
const dynamicBalance = ref(true)
const adjMethod = ref<'lufs' | 'linear'>('lufs')
const volumeCurve = ref(3.0)
const recordFreq = ref(true)
const listeningStats = ref(true)
const songTimeline = ref(true)
const metadataConcurrency = ref(8)
const metadataCommentCount = ref(10)
const maxHistoryLength = ref(10)
const contextMode = ref<'discard' | 'compact'>('discard')
const autoTitle = ref(false)
const exportDetail = ref<'basic' | 'detailed' | 'advanced'>('basic')
const reconnectMinutes = ref(0)
const networkRetryMinutes = ref(0)
const availableModels = ref<string[]>([])
const modelsLoading = ref(false)
const modelsError = ref(false)
const libraryInjects = ref<Record<string, boolean>>({})
const persona = ref(DEFAULT_PERSONA)
const loopCfg = ref<LoopPolicy>({ ...DEFAULT_LOOP_POLICY })

// ---- AI 循环 · 工具：哪些工具对 AI 可见（默认全部启用；写在 preferences.loop.disabled_tools） ----
interface LoopToolInfo {
  name: string
  group: 'library' | 'pick' | 'context' | 'other'
  /** 核心工具（没有它循环就没法入队）：锁定为开 */
  core: boolean
  /** 被哪个开关挡住：song_timeline / record_freq / web_search / library_agent */
  requires: string | null
  /** false = 被上面的开关 / 缺 key 挡住（与用户是否禁用无关） */
  available: boolean
}
const loopTools = ref<LoopToolInfo[]>([])
const TOOL_GROUP_ORDER = ['library', 'pick', 'context', 'other'] as const
const toolGroups = computed(() =>
  TOOL_GROUP_ORDER.map((id) => ({
    id,
    tools: loopTools.value.filter((x) => x.group === id)
  })).filter((g) => g.tools.length > 0)
)
const disabledToolCount = computed(
  () =>
    loopCfg.value.disabled_tools.filter((n) => loopTools.value.some((x) => x.name === n && !x.core))
      .length
)

async function refreshLoopTools(): Promise<void> {
  const r = (await window.cockpit.command('aidj.loop-tools').catch(() => null)) as {
    ok?: boolean
    tools?: LoopToolInfo[]
  } | null
  if (r?.ok && r.tools) loopTools.value = r.tools
}
const toolOn = (name: string): boolean => !loopCfg.value.disabled_tools.includes(name)
function setToolOn(name: string, on: boolean): void {
  const set = new Set(loopCfg.value.disabled_tools)
  if (on) set.delete(name)
  else set.add(name)
  loopCfg.value = { ...loopCfg.value, disabled_tools: [...set].sort() }
}
function enableAllTools(): void {
  loopCfg.value = { ...loopCfg.value, disabled_tools: [] }
}
const webSearch = ref<{ enabled: boolean; max_results: number; depth: 'basic' | 'advanced' }>({
  enabled: false,
  max_results: 5,
  depth: 'basic'
})
const tavilyKey = ref('')
const extraRules = ref<string[]>([''])
const statusBar = ref<Record<string, number>>({
  tokens: 1,
  context: 2,
  tracks: 3,
  memory: 4,
  volbal: 5,
  record_freq: 6,
  backgrounds: 7
})

onMounted(async () => {
  void refreshLoopTools()
  const r = (await window.cockpit.command('aidj.get-config')) as Record<string, unknown>
  if (!r?.ok || !r.config) return
  const cfg = r.config as Record<string, unknown>
  const prefs = cfg.preferences as Record<string, unknown>
  const ai = cfg.ai_settings as Record<string, unknown>
  model.value = (prefs.model as string) || ''
  baseUrl.value = (ai.base_url as string) || ''
  const secretsSet = (r.secretsSet ?? {}) as { api_key?: boolean; tavily?: boolean }
  apiKeySet.value = !!secretsSet.api_key
  tavilySet.value = !!secretsSet.tavily
  ncmBaseUrl.value = (cfg.ncm_base_url as string) || ''
  ncmApproved.value = (prefs.ncm_approved as boolean) ?? false
  bilibiliApproved.value = (prefs.bilibili_approved as boolean) ?? false
  bilibiliEnabled.value = (prefs.bilibili_enabled as boolean) ?? false
  audioOnly.value = (prefs.audio_only as boolean) ?? false
  ncmCliEnabled.value = (prefs.ncm_cli_enabled as boolean) ?? false
  pyncmApproved.value = (prefs.pyncm_approved as boolean) ?? false
  pyncmEnabled.value = (prefs.pyncm_enabled as boolean) ?? false
  ncmDownloadDir.value = (prefs.ncm_download_dir as string) ?? ''
  pyncmLoadPath.value = (prefs.pyncm_load_path as string) ?? '~/Apps/ncm_info'
  pyncmQuality.value =
    (prefs.pyncm_quality as 'standard' | 'exhigh' | 'lossless' | 'hires') || 'exhigh'
  pyncmTemplate.value = (prefs.pyncm_template as string) || '{artists} - {track}'
  pyncmLyricNo.value = (prefs.pyncm_lyric_no as string) ?? 'lrc tlyric romalrc yrc'
  pyncmExtraArgs.value = (prefs.pyncm_extra_args as string) ?? ''
  if (ncmCliEnabled.value || pyncmApproved.value) {
    void detectNcmToolsStatus()
  }
  ncmMode.value = (prefs.ncm_mode as 'auto' | 'external' | 'builtin') || 'auto'
  if (!ncmApproved.value && ncmMode.value !== 'external') {
    ncmMode.value = 'external'
  }
  dbusTarget.value = (prefs.dbus_target as string) || 'vlc'
  startFromNowTemplate.value = (prefs.start_from_now_template as string) || '从 {info} 开始'
  playerMode.value = (prefs.player_mode as 'dbus' | 'web' | undefined) ?? ''
  musicFolders.value = Array.isArray(cfg.music_folders) ? (cfg.music_folders as string[]) : []
  lyricsFolders.value = Array.isArray(cfg.lyrics_folders) ? (cfg.lyrics_folders as string[]) : []
  lyricsCfg.value = {
    ...DEFAULT_LYRICS_CFG,
    ...((prefs.lyrics as Record<string, unknown>) ?? {})
  }
  autoPlay.value = (prefs.auto_play as boolean) ?? true
  dynamicBalance.value = (prefs.dynamic_balance_volume as boolean) ?? true
  adjMethod.value = (prefs.sound_adjust_method as 'lufs' | 'linear') || 'lufs'
  volumeCurve.value = (prefs.volume_curve as number) ?? 3.0
  recordFreq.value = (prefs.record_freq as boolean) ?? true
  listeningStats.value = (prefs.listening_stats as boolean) ?? true
  songTimeline.value = (prefs.song_timeline as boolean) ?? true
  metadataConcurrency.value = (prefs.metadata_concurrency as number) ?? 8
  metadataCommentCount.value = (prefs.metadata_comment_count as number) ?? 10
  maxHistoryLength.value = (prefs.max_history_length as number) ?? 10
  contextMode.value = (prefs.context_mode as 'discard' | 'compact') || 'discard'
  autoTitle.value = (prefs.auto_title as boolean) ?? false
  exportDetail.value =
    (prefs.export_detail as 'basic' | 'detailed' | 'advanced' | undefined) ?? 'basic'
  reconnectMinutes.value = (prefs.reconnect_minutes as number) ?? 0
  networkRetryMinutes.value = (prefs.network_retry_minutes as number) ?? 0
  libraryInjects.value = { ...((prefs.library_injects as Record<string, boolean>) || {}) }
  const storedPersona = ((prefs.persona as string) || '').trim()
  persona.value =
    storedPersona && !LEGACY_DEFAULT_PERSONAS.some((p) => p.trim() === storedPersona)
      ? (prefs.persona as string)
      : DEFAULT_PERSONA
  webSearch.value = {
    enabled: false,
    max_results: 5,
    depth: 'basic',
    ...((prefs.web_search as Record<string, unknown>) ?? {})
  } as typeof webSearch.value
  loopCfg.value = {
    ...DEFAULT_LOOP_POLICY,
    ...((prefs.loop as Partial<LoopPolicy>) ?? {})
  }
  extraRules.value = ((prefs.extra_rules as string) || '').split('\n').filter((l) => l.trim())
  if (extraRules.value.length === 0) extraRules.value = ['']
  statusBar.value = {
    tokens: 1,
    context: 2,
    tracks: 3,
    memory: 4,
    volbal: 5,
    record_freq: 6,
    backgrounds: 7,
    listening: 8,
    ...((prefs.status_bar as Record<string, number>) || {})
  }
  // Effective backend mode (config may not store it yet → platform default).
  const pm = (await window.cockpit.command('aidj.player-mode')) as {
    ok?: boolean
    mode?: string
  } | null
  if (pm?.ok && (pm.mode === 'dbus' || pm.mode === 'web')) {
    playerMode.value = pm.mode
  }
  fetchModels()
  if (bilibiliApproved.value) {
    void fetchBiliProfile()
  }
})

async function fetchModels(): Promise<void> {
  modelsLoading.value = true
  modelsError.value = false
  try {
    const r = (await window.cockpit.command('aidj.get-models')) as Record<string, unknown>
    if (r?.ok && Array.isArray(r.models)) {
      availableModels.value = r.models as string[]
    } else {
      modelsError.value = true
    }
  } catch {
    modelsError.value = true
  } finally {
    modelsLoading.value = false
  }
}

function update(path: string, value: unknown): void {
  window.cockpit
    .command('aidj.update-config', { path, value })
    .then(() => window.cockpit.command('aidj.save-config'))
    .catch(() => {})
}

async function persistMusicFolders(): Promise<void> {
  try {
    await window.cockpit.command('aidj.update-config', {
      path: 'music_folders',
      value: [...musicFolders.value]
    })
    await window.cockpit.command('aidj.save-config')
    await window.cockpit.command('aidj.invalidate-library')
  } catch {
    /* noop */
  }
}

function addMusicFolder(): void {
  const p = musicFolderInput.value.trim()
  if (!p || musicFolders.value.includes(p)) return
  musicFolders.value = [...musicFolders.value, p]
  musicFolderInput.value = ''
  void persistMusicFolders()
}

function removeMusicFolder(p: string): void {
  musicFolders.value = musicFolders.value.filter((x) => x !== p)
  void persistMusicFolders()
}

async function pickMusicFolder(): Promise<void> {
  const path = await window.cockpit.pickFile({
    title: t('aidj.settings.pick_music_dir', '选择音乐目录'),
    directory: true
  })
  if (path) musicFolderInput.value = path
}

async function persistLyricsFolders(): Promise<void> {
  try {
    await window.cockpit.command('aidj.update-config', {
      path: 'lyrics_folders',
      value: [...lyricsFolders.value]
    })
    await window.cockpit.command('aidj.save-config')
    await window.cockpit.command('aidj.invalidate-library')
  } catch {
    /* noop */
  }
}

function addLyricsFolder(): void {
  const p = lyricsFolderInput.value.trim()
  if (!p || lyricsFolders.value.includes(p)) return
  lyricsFolders.value = [...lyricsFolders.value, p]
  lyricsFolderInput.value = ''
  void persistLyricsFolders()
}

function removeLyricsFolder(p: string): void {
  lyricsFolders.value = lyricsFolders.value.filter((x) => x !== p)
  void persistLyricsFolders()
}

async function pickLyricsFolder(): Promise<void> {
  const path = await window.cockpit.pickFile({
    title: t('aidj.settings.pick_lyrics_dir', '选择歌词目录'),
    directory: true
  })
  if (path) lyricsFolderInput.value = path
}

/** Move a music folder one position up (-1) / down (+1). Earlier folders win
 * song-name collisions in the library scan, so order is meaningful. */
function moveMusicFolder(i: number, dir: -1 | 1): void {
  const j = i + dir
  if (j < 0 || j >= musicFolders.value.length) return
  const arr = [...musicFolders.value]
  ;[arr[i], arr[j]] = [arr[j], arr[i]]
  musicFolders.value = arr
  void persistMusicFolders()
}

/** Move a lyrics folder one position up (-1) / down (+1). Same-name `.lrc`
 * collisions keep the longest file, so the order is organizational only. */
function moveLyricsFolder(i: number, dir: -1 | 1): void {
  const j = i + dir
  if (j < 0 || j >= lyricsFolders.value.length) return
  const arr = [...lyricsFolders.value]
  ;[arr[i], arr[j]] = [arr[j], arr[i]]
  lyricsFolders.value = arr
  void persistLyricsFolders()
}

watch(lyricsCfg, (v) => update('preferences.lyrics', { ...v }), { deep: true })

watch(baseUrl, (v) => update('ai_settings.base_url', v))
watch(apiKey, (v) => {
  if (!v.trim()) return // empty field = keep the saved key
  update('secrets.api_key', v.trim())
  apiKeySet.value = true
})
function clearApiKey(): void {
  apiKey.value = ''
  apiKeySet.value = false
  update('secrets.api_key', '')
}
watch(ncmBaseUrl, (v) => update('ncm_base_url', v))
watch(ncmMode, (v) => update('preferences.ncm_mode', v))
watch(dbusTarget, (v) => update('preferences.dbus_target', v))
watch(startFromNowTemplate, (v) => update('preferences.start_from_now_template', v))
watch(playerMode, (v) => {
  if (!v) return
  update('preferences.player_mode', v)
  window.cockpit
    .command('aidj.player-mode', { set: v })
    .then((r) => {
      const res = r as { ok?: boolean; error?: string } | null
      if (!res?.ok) playerMode.value = ''
    })
    .catch(() => {
      playerMode.value = ''
    })
})
watch(autoPlay, (v) => update('preferences.auto_play', v))
watch(dynamicBalance, (v) => update('preferences.dynamic_balance_volume', v))
watch(adjMethod, (v) => update('preferences.sound_adjust_method', v))
watch(volumeCurve, (v) => update('preferences.volume_curve', v))
watch(recordFreq, (v) => update('preferences.record_freq', v))
watch(listeningStats, (v) => update('preferences.listening_stats', v))
watch(songTimeline, (v) => update('preferences.song_timeline', v))
// 工具的「可用」取决于这些开关 / key：改了之后稍等配置落盘再刷新清单
watch(
  [recordFreq, songTimeline, () => webSearch.value.enabled, () => loopCfg.value.library_agent],
  () => setTimeout(() => void refreshLoopTools(), 700)
)
watch(metadataConcurrency, (v) => update('preferences.metadata_concurrency', v))
watch(audioOnly, (v) => update('preferences.audio_only', v))

async function confirmNcmApproval(): Promise<void> {
  ncmDialog.value = false
  ncmApproved.value = true
  update('preferences.ncm_approved', true)
  await window.cockpit.command('aidj.approve-ncm', { enable: true })
}

function revokeNcmApproval(): void {
  ncmApproved.value = false
  ncmMode.value = 'external'
  update('preferences.ncm_approved', false)
  update('preferences.ncm_mode', 'external')
  void window.cockpit.command('aidj.approve-ncm', { enable: false })
}

async function confirmBiliApproval(): Promise<void> {
  biliDialog.value = false
  bilibiliApproved.value = true
  bilibiliEnabled.value = true
  update('preferences.bilibili_approved', true)
  update('preferences.bilibili_enabled', true)
  await window.cockpit.command('aidj.approve-bilibili', { enable: true })
  void fetchBiliProfile()
}

function revokeBiliApproval(): void {
  bilibiliApproved.value = false
  bilibiliEnabled.value = false
  biliProfile.value = null
  biliSourcePath.value = null
  update('preferences.bilibili_approved', false)
  update('preferences.bilibili_enabled', false)
  void window.cockpit.command('aidj.approve-bilibili', { enable: false })
}

function onBilibiliSwitchChange(val: boolean | null): void {
  const enabled = !!val
  if (enabled && !bilibiliApproved.value) {
    biliDialog.value = true
    bilibiliEnabled.value = false
    return
  }
  bilibiliEnabled.value = enabled
  update('preferences.bilibili_enabled', enabled)
}

async function detectNcmToolsStatus(): Promise<void> {
  ncmDetecting.value = true
  try {
    const r = (await window.cockpit.command('aidj.ncm-tools-detect')) as {
      ok: boolean
      ncmCli?: {
        available: boolean
        path?: string
        version?: string
        configured?: boolean
        error?: string
      }
      pyncm?: { available: boolean; path?: string; version?: string; error?: string }
      downloadDir?: string
    }
    if (r?.ok && r.ncmCli && r.pyncm) {
      ncmDetectInfo.value = {
        ncmCli: r.ncmCli,
        pyncm: r.pyncm,
        downloadDir: r.downloadDir || ''
      }
    }
  } finally {
    ncmDetecting.value = false
  }
}

function onNcmCliSwitchChange(val: boolean | null): void {
  const enabled = !!val
  ncmCliEnabled.value = enabled
  update('preferences.ncm_cli_enabled', enabled)
  if (enabled) void detectNcmToolsStatus()
}

function onPyncmSwitchChange(val: boolean | null): void {
  const enabled = !!val
  if (enabled && !pyncmApproved.value) {
    pyncmDialog.value = true
    pyncmEnabled.value = false
    return
  }
  pyncmEnabled.value = enabled
  update('preferences.pyncm_enabled', enabled)
  if (enabled) void detectNcmToolsStatus()
}

async function confirmPyncmApproval(): Promise<void> {
  pyncmDialog.value = false
  pyncmApproved.value = true
  pyncmEnabled.value = true
  update('preferences.pyncm_approved', true)
  update('preferences.pyncm_enabled', true)
  await window.cockpit.command('aidj.approve-pyncm', { enable: true })
  void detectNcmToolsStatus()
}

function revokePyncmApproval(): void {
  pyncmApproved.value = false
  pyncmEnabled.value = false
  update('preferences.pyncm_approved', false)
  update('preferences.pyncm_enabled', false)
  void window.cockpit.command('aidj.approve-pyncm', { enable: false })
}

async function browseNcmDownloadDir(): Promise<void> {
  const dir = await window.cockpit.pickFile({
    title: t('aidj.settings.pick_ncm_dir', '选择 NCM 下载目录'),
    directory: true
  })
  if (dir) {
    ncmDownloadDir.value = dir
    update('preferences.ncm_download_dir', dir)
  }
}

async function openQrLogin(): Promise<void> {
  qrDialog.value = true
  await refreshQrCode()
}

async function refreshQrCode(): Promise<void> {
  if (qrPollTimer) clearInterval(qrPollTimer)
  qrLoading.value = true
  qrDataUrl.value = ''
  qrcodeKey.value = ''
  qrStatusText.value = t('aidj.settings.bili_qr_scan_prompt', '请使用 哔哩哔哩 手机客户端 扫码登录')
  try {
    const res = (await window.cockpit.command('aidj.bili-qr-generate')) as {
      ok?: boolean
      qrcode_key?: string
      qrDataUrl?: string
      error?: string
    } | null
    if (res?.ok && res.qrcode_key && res.qrDataUrl) {
      qrcodeKey.value = res.qrcode_key
      qrDataUrl.value = res.qrDataUrl
      startPollingQr(res.qrcode_key)
    } else {
      qrStatusText.value = res?.error || t('aidj.settings.bili_qr_failed', '生成二维码失败')
    }
  } catch (e) {
    qrStatusText.value = String(e)
  } finally {
    qrLoading.value = false
  }
}

function startPollingQr(key: string): void {
  qrPollTimer = setInterval(async () => {
    if (!qrDialog.value) {
      if (qrPollTimer) clearInterval(qrPollTimer)
      return
    }
    try {
      const res = (await window.cockpit.command('aidj.bili-qr-poll', { key })) as {
        ok?: boolean
        code?: number
        message?: string
        profile?: BiliProfileState
      } | null

      if (res?.code === 0) {
        if (qrPollTimer) clearInterval(qrPollTimer)
        qrStatusText.value = t('aidj.settings.bili_login_success', '登录成功！')
        if (res.profile) biliProfile.value = res.profile
        setTimeout(() => {
          qrDialog.value = false
          void fetchBiliProfile()
        }, 1000)
      } else if (res?.code === 86090) {
        qrStatusText.value = t('aidj.settings.bili_qr_scanned', '已扫码，请在手机端点击确认登录')
      } else if (res?.code === 86038) {
        if (qrPollTimer) clearInterval(qrPollTimer)
        qrStatusText.value = t('aidj.settings.bili_qr_expired', '二维码已失效，请点击刷新')
      }
    } catch {
      /* ignore poll errors */
    }
  }, 2000)
}

watch(qrDialog, (val) => {
  if (!val && qrPollTimer) {
    clearInterval(qrPollTimer)
    qrPollTimer = null
  }
})

onBeforeUnmount(() => {
  if (qrPollTimer) {
    clearInterval(qrPollTimer)
    qrPollTimer = null
  }
})

async function pickCredentialFile(): Promise<void> {
  const path = await window.cockpit.pickFile({
    title: t('aidj.settings.pick_credential_file', '选择 Bilibili 凭据文件 (JSON)'),
    filters: [{ name: 'JSON', extensions: ['json'] }]
  })
  if (path) importFilePath.value = path
}

async function submitImportCredential(): Promise<void> {
  importSubmitting.value = true
  importErrorMsg.value = ''
  try {
    const args =
      importTab.value === 'file'
        ? { file: importFilePath.value.trim() }
        : { content: importTextContent.value.trim() }
    const res = (await window.cockpit.command('aidj.bili-import-credential', args)) as {
      ok?: boolean
      error?: string
      message?: string
      profile?: BiliProfileState
      savedPath?: string
    } | null
    if (res?.ok) {
      importDialog.value = false
      importFilePath.value = ''
      importTextContent.value = ''
      if (res.profile) biliProfile.value = res.profile
      if (res.savedPath) biliSourcePath.value = res.savedPath
    } else {
      importErrorMsg.value = res?.error || '导入失败'
    }
  } catch (e) {
    importErrorMsg.value = String(e)
  } finally {
    importSubmitting.value = false
  }
}

async function logoutBili(): Promise<void> {
  try {
    await window.cockpit.command('aidj.bili-logout')
    biliProfile.value = { isLogin: false }
    biliSourcePath.value = null
  } catch {
    /* noop */
  }
}

async function fetchBiliProfile(): Promise<void> {
  if (!bilibiliApproved.value) return
  biliProfileLoading.value = true
  try {
    const res = (await window.cockpit.command('aidj.bili-profile')) as {
      ok?: boolean
      isLogin?: boolean
      profile?: BiliProfileState
      sourcePath?: string | null
    } | null
    if (res?.ok && res.profile) {
      biliProfile.value = res.profile
      biliSourcePath.value = res.sourcePath ?? null
    }
  } catch {
    /* noop */
  } finally {
    biliProfileLoading.value = false
  }
}
watch(metadataCommentCount, (v) => update('preferences.metadata_comment_count', v))
watch(maxHistoryLength, (v) => update('preferences.max_history_length', v))
watch(contextMode, (v) => update('preferences.context_mode', v))
watch(autoTitle, (v) => update('preferences.auto_title', v))
watch(exportDetail, (v) => update('preferences.export_detail', v))
watch(reconnectMinutes, (v) => update('preferences.reconnect_minutes', v))
watch(networkRetryMinutes, (v) => update('preferences.network_retry_minutes', v))
watch(libraryInjects, (v) => update('preferences.library_injects', { ...v }), { deep: true })
watch(statusBar, (v) => update('preferences.status_bar', { ...v }), { deep: true })
// Store '' for the built-in persona so future default updates still apply.
watch(persona, (v) => update('preferences.persona', v.trim() === DEFAULT_PERSONA.trim() ? '' : v))
watch(webSearch, (v) => update('preferences.web_search', { ...v }), { deep: true })
watch(tavilyKey, (v) => {
  if (!v.trim()) return
  update('secrets.tavily.api_key', v.trim())
  tavilySet.value = true
})
function clearTavilyKey(): void {
  tavilyKey.value = ''
  tavilySet.value = false
  update('secrets.tavily.api_key', '')
}
// Only persist values that differ from the defaults (same reason).
watch(
  loopCfg,
  (v) => {
    const diff: Record<string, unknown> = {}
    for (const k of Object.keys(DEFAULT_LOOP_POLICY) as (keyof LoopPolicy)[]) {
      if (JSON.stringify(v[k]) !== JSON.stringify(DEFAULT_LOOP_POLICY[k])) diff[k] = v[k]
    }
    update('preferences.loop', diff)
  },
  { deep: true }
)
watch(
  extraRules,
  (v) =>
    update(
      'preferences.extra_rules',
      v
        .map((s) => s.trim())
        .filter(Boolean)
        .join('\n')
    ),
  { deep: true }
)

function addRule(): void {
  extraRules.value.push('')
}
function removeRule(i: number): void {
  extraRules.value.splice(i, 1)
  if (extraRules.value.length === 0) extraRules.value = ['']
}
function moveRule(i: number, dir: -1 | 1): void {
  const j = i + dir
  if (j < 0 || j >= extraRules.value.length) return
  const arr = [...extraRules.value]
  ;[arr[i], arr[j]] = [arr[j], arr[i]]
  extraRules.value = arr
}
function resetDj(): void {
  persona.value = DEFAULT_PERSONA
  extraRules.value = ['']
}

const openToolGroup = ref<string | null>(null)
function toggleToolGroup(id: string): void {
  openToolGroup.value = openToolGroup.value === id ? null : id
}
function onSetImportTab(val: string): void {
  importTab.value = val === 'text' ? 'text' : 'file'
}
function toNum(v: string, fallback: number): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

/** Deep export: core AI DJ configuration (API key masked). */
defineExpose({
  toMarkdown: (): string => {
    const on = t('aidj.settings.on', '开')
    const off = t('aidj.settings.off', '关')
    const backend =
      playerMode.value === 'web'
        ? t('aidj.settings.backend_web', '内置播放器')
        : t('aidj.settings.backend_dbus', '外部播放器 (MPRIS / DBus)')
    const ncm =
      ncmMode.value === 'external'
        ? t('aidj.settings.ncm_mode_external', '外部服务')
        : ncmMode.value === 'builtin'
          ? t('aidj.settings.ncm_mode_builtin', '内置')
          : t('aidj.settings.ncm_mode_auto', 'Auto')
    const keyMasked = apiKeySet.value
      ? t('aidj.settings.key_set', '已设置（不回显）')
      : t('aidj.settings.none', '未设置')
    return [
      `${t('aidj.settings.backend', '播放后端')}: ${backend}`,
      `${t('aidj.settings.model_label', '模型')}: ${model.value || '—'}`,
      `${t('aidj.settings.base_url', 'API 地址')}: ${baseUrl.value || '—'}`,
      `${t('aidj.settings.api_key', 'API 密钥')}: ${keyMasked}`,
      `${t('aidj.settings.ncm_mode', 'NCM 模式')}: ${ncm}`,
      `${t('aidj.settings.dbus_target', '默认播放器')}: ${dbusTarget.value}`,
      `${t('aidj.settings.record_freq', '记录播放频率')}: ${recordFreq.value ? on : off}`,
      `${t('aidj.settings.listening_stats', '听歌时长统计')}: ${listeningStats.value ? on : off}`,
      `${t('aidj.settings.song_timeline', '记录听歌时间线')}: ${songTimeline.value ? on : off}`,
      `${t('aidj.settings.music_folders', '音乐目录')}: ${musicFolders.value.length}`
    ].join('\n')
  }
})
</script>

<template>
  <KitSection icon="mdi-radio-tower" title="AI DJ" variant="card" class="card-fill">
    <div class="d-flex flex-column ga-4">
      <div>
        <div class="text-subtitle-2 mb-2">{{ t('aidj.settings.api_config', 'API 配置') }}</div>
        <KitGrid :min-col="240">
          <KitTextField
            v-model="baseUrl"
            size="sm"
            :label="t('aidj.settings.api_url', 'API 地址')"
            placeholder="http://localhost:1145/v1"
          />
          <KitTextField
            v-model="apiKey"
            v-agent-forbidden
            size="sm"
            :label="t('aidj.settings.api_key', 'API 密钥')"
            :placeholder="
              apiKeySet
                ? t('aidj.settings.key_set_ph', '已设置（加密保存，不回显）— 输入新值即替换')
                : ''
            "
            type="password"
            autocomplete="off"
          >
            <template v-if="apiKeySet" #append>
              <KitButton
                icon-only
                size="sm"
                variant="ghost"
                icon="mdi-key-remove"
                :title="t('aidj.settings.key_clear', '清除已保存的密钥')"
                :aria-label="t('aidj.settings.key_clear', '清除已保存的密钥')"
                @click="clearApiKey"
              />
            </template>
          </KitTextField>
        </KitGrid>
      </div>

      <KitDivider />

      <div>
        <div class="text-subtitle-2 mb-1">{{ t('aidj.settings.ai_models', 'AI 模型') }}</div>
        <KitHint class="mb-3">
          {{
            t(
              'aidj.models.caption',
              '模型细则：可为每种 Agent 单独指定模型，留空则跟随默认模型。修改即时保存，下一批生效。'
            )
          }}
        </KitHint>
        <AgentModelsPanel />
      </div>

      <KitDivider />

      <div>
        <div class="text-subtitle-2 mb-2">
          {{ t('aidj.settings.library_player', '音乐库与播放器') }}
        </div>
        <KitGrid :min-col="240">
          <KitTextField
            v-model="ncmBaseUrl"
            size="sm"
            :label="t('aidj.settings.ncm_url', 'NCM API 地址')"
            placeholder="http://localhost:3000"
            :disabled="ncmMode === 'builtin'"
          />
          <div>
            <KitSelect
              :model-value="ncmMode"
              :items="ncmModeItems"
              size="sm"
              :label="t('aidj.settings.ncm_mode', '歌词来源')"
              @update:model-value="ncmMode = ($event as typeof ncmMode) || 'auto'"
            />
            <KitHint class="mt-1">
              {{
                t(
                  'aidj.settings.ncm_mode_hint',
                  'auto：外部服务优先，不可达时用内置；内置为进程内直连网易'
                )
              }}
            </KitHint>
          </div>
        </KitGrid>

        <KitCard variant="subtle" padding="sm" class="mt-3">
          <div class="d-flex align-center justify-space-between flex-wrap ga-2">
            <div>
              <div class="d-flex align-center ga-2 flex-wrap text-body-2 font-weight-medium">
                <span>{{ t('aidj.settings.ncm_builtin_auth', '网易云内置直连授权') }}</span>
                <KitChip size="inline" :tone="ncmApproved ? 'success' : 'warning'">
                  {{
                    ncmApproved
                      ? t('aidj.settings.approved', '已授权')
                      : t('aidj.settings.unapproved_external_only', '未授权（仅外部服务）')
                  }}
                </KitChip>
              </div>
              <div class="text-caption text-medium-emphasis mt-1">
                {{
                  ncmApproved
                    ? t(
                        'aidj.settings.ncm_approved_hint',
                        '已签署免责声明，已解锁内置直连网易云 API 选项'
                      )
                    : t(
                        'aidj.settings.ncm_unapproved_hint',
                        '未签署免责声明：禁止内置抓取，歌词来源仅限外部服务地址'
                      )
                }}
              </div>
            </div>
            <div>
              <KitButton
                v-if="!ncmApproved"
                variant="tonal"
                icon="mdi-shield-check-outline"
                @click="ncmDialog = true"
              >
                {{ t('aidj.settings.agree_and_enable', '签署免责并启用') }}
              </KitButton>
              <KitButton
                v-else
                variant="danger"
                icon="mdi-shield-off-outline"
                @click="revokeNcmApproval"
              >
                {{ t('aidj.settings.revoke_approval', '撤销授权') }}
              </KitButton>
            </div>
          </div>
        </KitCard>

        <KitGrid :min-col="240" class="mt-3">
          <KitTextField
            v-model="dbusTarget"
            size="sm"
            :label="t('aidj.settings.dbus_target', 'DBus 播放器目标')"
            placeholder="vlc"
          />
          <div>
            <KitTextField
              v-model="startFromNowTemplate"
              size="sm"
              :label="t('aidj.settings.start_from_now_template', '“从此刻开始”提示词模板')"
              placeholder="从 {info} 开始"
            />
            <KitHint class="mt-1">
              {{
                t(
                  'aidj.settings.start_from_now_hint',
                  '自动 /persist 提示词格式，支持 {info}、{track}、{artist}、{album}'
                )
              }}
            </KitHint>
          </div>
          <div>
            <KitSelect
              :model-value="playerMode"
              :items="playerModeItems"
              size="sm"
              :label="t('aidj.settings.playback_backend', '播放后端')"
              @update:model-value="playerMode = ($event as typeof playerMode) || ''"
            />
            <KitHint class="mt-1">
              {{
                t(
                  'aidj.settings.backend_hint',
                  '切换会停止运行中的连续播放/持久会话；内置播放器为实验性后端'
                )
              }}
            </KitHint>
          </div>
        </KitGrid>

        <div class="mt-3">
          <div class="text-caption text-medium-emphasis mb-2">
            {{ t('aidj.settings.music_scan_hint', '搜索目录（递归扫描目录下所有音乐文件）') }}
          </div>
          <div v-if="musicFolders.length > 0" class="d-flex flex-column ga-2 rules-list">
            <div v-for="(p, i) in musicFolders" :key="p" class="d-flex align-center ga-2 flex-wrap">
              <KitTextField
                :model-value="p"
                size="sm"
                :label="tt('aidj.settings.music_folder_n', { n: i + 1 }, `音乐目录 ${i + 1}`)"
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
                  :title="t('aidj.settings.move_up', '上移')"
                  @click="moveMusicFolder(i, -1)"
                />
                <KitButton
                  icon-only
                  size="sm"
                  variant="ghost"
                  icon="mdi-arrow-down"
                  :disabled="i === musicFolders.length - 1"
                  :title="t('aidj.settings.move_down', '下移')"
                  @click="moveMusicFolder(i, 1)"
                />
                <KitButton
                  icon-only
                  size="sm"
                  variant="ghost"
                  icon="mdi-close"
                  :title="t('aidj.settings.delete_folder', '删除该目录')"
                  @click="removeMusicFolder(p)"
                />
              </div>
            </div>
          </div>
          <div v-else class="text-caption on-surface-variant rules-empty">
            {{ t('aidj.settings.no_music_folders', '未配置音乐目录') }}
          </div>
          <div class="d-flex align-center ga-2 mt-2 flex-wrap">
            <KitTextField
              v-model="musicFolderInput"
              size="sm"
              placeholder="/home/aaaa0ggmc/Music"
              class="flex-grow-1 rule-input"
            >
              <template #append>
                <KitButton
                  icon-only
                  size="sm"
                  variant="ghost"
                  icon="mdi-folder-open"
                  :title="t('aidj.settings.pick_dir', '选择目录')"
                  @click="pickMusicFolder"
                />
              </template>
            </KitTextField>
            <KitButton variant="tonal" @click="addMusicFolder">
              {{ t('aidj.settings.add', '添加') }}
            </KitButton>
          </div>
        </div>

        <div class="mt-3">
          <div class="text-caption text-medium-emphasis mb-2">
            {{
              t(
                'aidj.settings.lyrics_scan_hint',
                '歌词搜索目录（递归扫描 .lrc 歌词文件，供桌面歌词窗口使用）'
              )
            }}
          </div>
          <div v-if="lyricsFolders.length > 0" class="d-flex flex-column ga-2 rules-list">
            <div
              v-for="(p, i) in lyricsFolders"
              :key="p"
              class="d-flex align-center ga-2 flex-wrap"
            >
              <KitTextField
                :model-value="p"
                size="sm"
                :label="tt('aidj.settings.lyrics_folder_n', { n: i + 1 }, `歌词目录 ${i + 1}`)"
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
                  :title="t('aidj.settings.move_up', '上移')"
                  @click="moveLyricsFolder(i, -1)"
                />
                <KitButton
                  icon-only
                  size="sm"
                  variant="ghost"
                  icon="mdi-arrow-down"
                  :disabled="i === lyricsFolders.length - 1"
                  :title="t('aidj.settings.move_down', '下移')"
                  @click="moveLyricsFolder(i, 1)"
                />
                <KitButton
                  icon-only
                  size="sm"
                  variant="ghost"
                  icon="mdi-close"
                  :title="t('aidj.settings.delete_folder', '删除该目录')"
                  @click="removeLyricsFolder(p)"
                />
              </div>
            </div>
          </div>
          <div v-else class="text-caption on-surface-variant rules-empty">
            {{ t('aidj.settings.no_lyrics_folders', '未配置歌词目录') }}
          </div>
          <div class="d-flex align-center ga-2 mt-2 flex-wrap">
            <KitTextField
              v-model="lyricsFolderInput"
              size="sm"
              placeholder="/home/aaaa0ggmc/Music/Lyrics"
              class="flex-grow-1 rule-input"
            >
              <template #append>
                <KitButton
                  icon-only
                  size="sm"
                  variant="ghost"
                  icon="mdi-folder-open"
                  :title="t('aidj.settings.pick_dir', '选择目录')"
                  @click="pickLyricsFolder"
                />
              </template>
            </KitTextField>
            <KitButton variant="tonal" @click="addLyricsFolder">
              {{ t('aidj.settings.add', '添加') }}
            </KitButton>
          </div>
        </div>

        <div class="mt-3">
          <div class="text-caption text-medium-emphasis mb-2">
            {{
              t(
                'aidj.settings.lyrics_title',
                '桌面歌词显示（等价 vp wshowlyrics 参数，按元素定制）'
              )
            }}
          </div>
          <KitGrid :min-col="220">
            <KitTextField
              v-model="lyricsCfg.font_family"
              size="sm"
              :label="t('aidj.settings.lyrics_font', '字体')"
              placeholder="Iansui Regular"
            />
            <KitTextField
              v-model="lyricsCfg.bg_color"
              size="sm"
              :label="t('aidj.settings.lyrics_bg', '背景色 (RRGGBBAA)')"
              placeholder="00000044"
            />
          </KitGrid>
          <KitGrid :min-col="140" class="mt-2">
            <KitTextField
              :model-value="lyricsCfg.font_size"
              numeric
              size="sm"
              :label="t('aidj.settings.lyrics_font_size', '当前行字号')"
              @update:model-value="lyricsCfg.font_size = toNum($event, lyricsCfg.font_size)"
            />
            <KitTextField
              :model-value="lyricsCfg.candidate_size"
              numeric
              size="sm"
              :label="t('aidj.settings.lyrics_candidate_size', '候选行字号')"
              @update:model-value="
                lyricsCfg.candidate_size = toNum($event, lyricsCfg.candidate_size)
              "
            />
            <KitTextField
              :model-value="lyricsCfg.header_size"
              numeric
              size="sm"
              :label="t('aidj.settings.lyrics_header_size', '歌名字号')"
              @update:model-value="lyricsCfg.header_size = toNum($event, lyricsCfg.header_size)"
            />
            <KitTextField
              :model-value="lyricsCfg.line_gap"
              numeric
              size="sm"
              :label="t('aidj.settings.lyrics_line_gap', '行间距')"
              @update:model-value="lyricsCfg.line_gap = toNum($event, lyricsCfg.line_gap)"
            />
            <KitTextField
              v-model="lyricsCfg.fg_color"
              size="sm"
              :label="t('aidj.settings.lyrics_fg', '当前行色')"
              placeholder="EEEEFFEE"
            />
            <KitTextField
              v-model="lyricsCfg.candidate_color"
              size="sm"
              :label="t('aidj.settings.lyrics_candidate_color', '候选行色')"
              placeholder="EEEEFF99"
            />
            <KitTextField
              v-model="lyricsCfg.header_color"
              size="sm"
              :label="t('aidj.settings.lyrics_header_color', '歌名色')"
              placeholder="EEEEFF66"
            />
            <KitTextField
              :model-value="lyricsCfg.shadow"
              numeric
              size="sm"
              :label="t('aidj.settings.lyrics_shadow', '阴影 (0-1)')"
              @update:model-value="lyricsCfg.shadow = toNum($event, lyricsCfg.shadow)"
            />
            <KitTextField
              :model-value="lyricsCfg.current_weight"
              numeric
              size="sm"
              :label="t('aidj.settings.lyrics_weight', '当前行字重')"
              @update:model-value="
                lyricsCfg.current_weight = toNum($event, lyricsCfg.current_weight)
              "
            />
            <KitTextField
              :model-value="lyricsCfg.candidate_weight"
              numeric
              size="sm"
              :label="t('aidj.settings.lyrics_candidate_weight', '候选行字重')"
              @update:model-value="
                lyricsCfg.candidate_weight = toNum($event, lyricsCfg.candidate_weight)
              "
            />
            <KitTextField
              :model-value="lyricsCfg.header_weight"
              numeric
              size="sm"
              :label="t('aidj.settings.lyrics_header_weight', '歌名字重')"
              @update:model-value="lyricsCfg.header_weight = toNum($event, lyricsCfg.header_weight)"
            />
            <KitTextField
              :model-value="lyricsCfg.line_height"
              numeric
              size="sm"
              :label="t('aidj.settings.lyrics_line_height', '行高 (1.0-2.0)')"
              @update:model-value="lyricsCfg.line_height = toNum($event, lyricsCfg.line_height)"
            />
            <KitTextField
              :model-value="lyricsCfg.letter_spacing"
              numeric
              size="sm"
              :label="t('aidj.settings.lyrics_letter_spacing', '字间距')"
              @update:model-value="
                lyricsCfg.letter_spacing = toNum($event, lyricsCfg.letter_spacing)
              "
            />
            <KitSelect
              :model-value="lyricsCfg.anchor"
              :items="[
                { title: t('aidj.settings.anchor_top', '顶部'), value: 'top' },
                { title: t('aidj.settings.anchor_center', '居中'), value: 'center' },
                { title: t('aidj.settings.anchor_bottom', '底部'), value: 'bottom' }
              ]"
              size="sm"
              :label="t('aidj.settings.lyrics_anchor', '窗口位置')"
              @update:model-value="lyricsCfg.anchor = ($event as typeof lyricsCfg.anchor) || 'top'"
            />
            <KitTextField
              :model-value="lyricsCfg.width"
              numeric
              size="sm"
              :label="t('aidj.settings.lyrics_width', '初始宽度')"
              @update:model-value="lyricsCfg.width = toNum($event, lyricsCfg.width)"
            />
            <KitTextField
              :model-value="lyricsCfg.margin"
              numeric
              size="sm"
              :label="t('aidj.settings.lyrics_margin', '边距')"
              @update:model-value="lyricsCfg.margin = toNum($event, lyricsCfg.margin)"
            />
            <KitTextField
              :model-value="lyricsCfg.lines_before"
              numeric
              size="sm"
              :label="t('aidj.settings.lyrics_before', '上方行数')"
              @update:model-value="lyricsCfg.lines_before = toNum($event, lyricsCfg.lines_before)"
            />
            <KitTextField
              :model-value="lyricsCfg.lines_after"
              numeric
              size="sm"
              :label="t('aidj.settings.lyrics_after', '下方行数')"
              @update:model-value="lyricsCfg.lines_after = toNum($event, lyricsCfg.lines_after)"
            />
            <KitTextField
              :model-value="lyricsCfg.position_offset_ms"
              numeric
              size="sm"
              :label="t('aidj.settings.lyrics_offset', '位置偏移(ms)')"
              @update:model-value="
                lyricsCfg.position_offset_ms = toNum($event, lyricsCfg.position_offset_ms)
              "
            />
            <KitTextField
              :model-value="lyricsCfg.card_radius"
              numeric
              size="sm"
              :label="t('aidj.settings.lyrics_radius', '圆角')"
              @update:model-value="lyricsCfg.card_radius = toNum($event, lyricsCfg.card_radius)"
            />
            <KitTextField
              :model-value="lyricsCfg.card_padding_y"
              numeric
              size="sm"
              :label="t('aidj.settings.lyrics_pad_y', '上下留白')"
              @update:model-value="
                lyricsCfg.card_padding_y = toNum($event, lyricsCfg.card_padding_y)
              "
            />
            <KitTextField
              :model-value="lyricsCfg.card_padding_x"
              numeric
              size="sm"
              :label="t('aidj.settings.lyrics_pad_x', '两侧留白')"
              @update:model-value="
                lyricsCfg.card_padding_x = toNum($event, lyricsCfg.card_padding_x)
              "
            />
          </KitGrid>
          <KitGrid :min-col="170" class="mt-3">
            <KitSwitch
              v-model="lyricsCfg.auto_width"
              size="sm"
              :label="t('aidj.settings.lyrics_auto_width', '自动扩张宽度')"
            />
            <KitSwitch
              v-model="lyricsCfg.lock_on_open"
              size="sm"
              :label="t('aidj.settings.lyrics_lock', '打开即锁定')"
            />
            <KitSwitch
              v-model="lyricsCfg.show_title"
              size="sm"
              :label="t('aidj.settings.lyrics_show_title', '显示歌曲名')"
            />
            <KitSwitch
              v-model="lyricsCfg.ignore_empty_lines"
              size="sm"
              :label="t('aidj.settings.lyrics_ignore_empty', '忽略空行')"
            />
            <KitSwitch
              v-model="lyricsCfg.karaoke"
              size="sm"
              :label="t('aidj.settings.karaoke', '逐字卡拉OK')"
            />
          </KitGrid>
        </div>
      </div>

      <KitDivider />

      <div>
        <div class="text-subtitle-2 mb-2">{{ t('aidj.settings.playback_prefs', '播放偏好') }}</div>
        <KitGrid :min-col="180">
          <KitSwitch
            v-model="autoPlay"
            size="sm"
            :label="t('aidj.settings.auto_play', '自动播放')"
          />
          <KitSwitch
            v-model="dynamicBalance"
            size="sm"
            :label="t('aidj.settings.dynamic_balance', '动态响度平衡')"
          />
          <KitSwitch
            v-model="recordFreq"
            size="sm"
            :label="t('aidj.settings.record_freq', '记录播放频率')"
          />
          <KitSwitch
            v-model="listeningStats"
            size="sm"
            :label="t('aidj.settings.listening_stats', '听歌时长统计')"
          />
          <KitSwitch
            v-model="songTimeline"
            size="sm"
            :label="t('aidj.settings.song_timeline', '记录听歌时间线')"
          />
          <KitSwitch
            v-model="audioOnly"
            size="sm"
            :label="t('aidj.settings.audio_only', '仅音频模式 (Audio Only)')"
          />
        </KitGrid>
      </div>

      <KitDivider />

      <div>
        <div class="text-subtitle-2 mb-2">
          {{ t('aidj.settings.bilibili_section', 'Bilibili 视频导入与扩展') }}
        </div>
        <KitCard variant="subtle" padding="sm">
          <div class="d-flex align-center justify-space-between flex-wrap ga-2">
            <div>
              <div class="d-flex align-center ga-2 flex-wrap">
                <span class="text-body-2 font-weight-medium">{{
                  t('aidj.settings.bili_feature', 'Bilibili 视频导入与 AI 乐评')
                }}</span>
                <KitChip size="inline" :tone="bilibiliApproved ? 'success' : 'warning'">
                  {{
                    bilibiliApproved
                      ? t('aidj.settings.approved', '已授权')
                      : t('aidj.settings.unapproved', '未授权')
                  }}
                </KitChip>
              </div>
              <div class="text-caption text-medium-emphasis mt-1">
                {{
                  bilibiliApproved
                    ? t(
                        'aidj.settings.bili_approved_hint',
                        '已签署免责声明，支持下载视频、提取官方/AI字幕、抓取弹幕及评论并生成 AI 元数据'
                      )
                    : t(
                        'aidj.settings.bili_unapproved_hint',
                        '未签署免责声明：使用前必须阅读并同意免责声明以撇清责任'
                      )
                }}
              </div>
            </div>
            <div class="d-flex align-center ga-2">
              <KitSwitch
                :model-value="bilibiliEnabled"
                size="sm"
                :label="
                  bilibiliEnabled
                    ? t('aidj.settings.enabled', '已启用')
                    : t('aidj.settings.disabled', '已禁用')
                "
                @update:model-value="onBilibiliSwitchChange"
              />
              <KitButton
                v-if="bilibiliApproved"
                variant="danger"
                size="sm"
                icon="mdi-shield-off-outline"
                @click="revokeBiliApproval"
              >
                {{ t('aidj.settings.revoke_approval', '撤销授权') }}
              </KitButton>
            </div>
          </div>
        </KitCard>

        <!-- Bilibili Profile & Account Info (when approved) -->
        <KitCard v-if="bilibiliApproved" variant="subtle" padding="sm" class="mt-3">
          <div class="d-flex align-center justify-space-between flex-wrap ga-3">
            <!-- Left: Avatar & Info -->
            <div class="d-flex align-center ga-3">
              <v-avatar size="52" color="surface-variant" rounded="circle">
                <img
                  v-if="biliProfile?.isLogin && biliProfile.face"
                  :src="biliProfile.face"
                  alt="avatar"
                  referrerpolicy="no-referrer"
                  style="width: 100%; height: 100%; object-fit: cover"
                />
                <v-icon v-else size="32" color="medium-emphasis">mdi-account-circle-outline</v-icon>
              </v-avatar>

              <div class="d-flex flex-column">
                <div class="d-flex align-center ga-2 flex-wrap">
                  <span class="text-body-1 font-weight-bold">
                    {{
                      biliProfile?.isLogin
                        ? biliProfile.uname || 'Bilibili 用户'
                        : t('aidj.settings.bili_not_logged_in', '未登录 Bilibili 账号')
                    }}
                  </span>
                  <KitChip
                    v-if="biliProfile?.isLogin && biliProfile.level !== undefined"
                    size="inline"
                    tone="primary"
                    class="font-weight-bold"
                  >
                    Lv.{{ biliProfile.level }}
                  </KitChip>
                  <KitChip
                    v-if="biliProfile?.isLogin && biliProfile.vipStatus === 1"
                    size="inline"
                    tone="warning"
                  >
                    {{
                      biliProfile.vipType === 2
                        ? t('aidj.settings.bili_vip_year', '年度大会员')
                        : t('aidj.settings.bili_vip', '大会员')
                    }}
                  </KitChip>
                  <KitChip size="inline" :tone="biliProfile?.isLogin ? 'success' : 'neutral'">
                    {{
                      biliProfile?.isLogin
                        ? t('aidj.settings.bili_logged_in', '已登录')
                        : t('aidj.settings.bili_guest', '游客模式')
                    }}
                  </KitChip>
                </div>

                <div class="text-caption text-medium-emphasis mt-1">
                  <template v-if="biliProfile?.isLogin">
                    <span>UID: {{ biliProfile.mid }}</span>
                    <span class="mx-2">•</span>
                    <span
                      >{{ t('aidj.settings.bili_coins', '硬币') }}:
                      {{ biliProfile.money ?? 0 }}</span
                    >
                    <span v-if="biliSourcePath" class="mx-2">•</span>
                    <span v-if="biliSourcePath" :title="biliSourcePath">
                      {{ t('aidj.settings.bili_source', '凭据来源') }}:
                      {{ biliSourcePath.split('/').slice(-2).join('/') }}
                    </span>
                  </template>
                  <template v-else>
                    {{
                      t(
                        'aidj.settings.bili_guest_hint',
                        '未配置登录凭据。游客模式仅可解析下载 360P/480P 基础画质，登录后可解锁 1080P+ 高清音画与会员内容。'
                      )
                    }}
                  </template>
                </div>
              </div>
            </div>

            <!-- Right: Action Buttons -->
            <div class="d-flex align-center flex-wrap ga-2">
              <KitButton variant="tonal" icon="mdi-qrcode-scan" @click="openQrLogin">
                {{
                  biliProfile?.isLogin
                    ? t('aidj.settings.bili_switch_account', '切换账号 (扫码)')
                    : t('aidj.settings.bili_qr_login', '扫码登录')
                }}
              </KitButton>
              <KitButton
                variant="secondary"
                icon="mdi-file-import-outline"
                @click="importDialog = true"
              >
                {{ t('aidj.settings.bili_import_cred', '导入凭据') }}
              </KitButton>
              <KitButton
                v-if="biliProfile?.isLogin"
                icon-only
                size="sm"
                variant="ghost"
                icon="mdi-refresh"
                :loading="biliProfileLoading"
                :title="t('aidj.settings.bili_refresh', '刷新个人信息')"
                @click="fetchBiliProfile"
              />
              <KitButton
                v-if="biliProfile?.isLogin"
                variant="danger"
                size="sm"
                icon="mdi-logout-variant"
                @click="logoutBili"
              >
                {{ t('aidj.settings.bili_logout', '退出登录') }}
              </KitButton>
            </div>
          </div>
        </KitCard>
      </div>

      <KitDivider />

      <div>
        <div class="d-flex align-center justify-space-between mb-2">
          <div class="text-subtitle-2">
            {{ t('aidj.settings.ncm_tools_section', '网易云 CLI 与 PyNCM 下载扩展') }}
          </div>
          <KitButton
            variant="ghost"
            size="sm"
            icon="mdi-radar"
            :loading="ncmDetecting"
            @click="detectNcmToolsStatus"
          >
            {{ t('aidj.settings.ncm_tools_detect', '检测工具状态') }}
          </KitButton>
        </div>

        <!-- NCM CLI Card -->
        <KitCard variant="subtle" padding="sm" class="mb-3">
          <div class="d-flex align-center justify-space-between flex-wrap ga-2">
            <div>
              <div class="d-flex align-center ga-2 flex-wrap">
                <span class="text-body-2 font-weight-medium">
                  {{ t('aidj.settings.ncm_cli_feature', 'NCM CLI (@music163/ncm-cli)') }}
                </span>
                <KitChip
                  v-if="ncmDetectInfo"
                  size="inline"
                  :tone="ncmDetectInfo.ncmCli.available ? 'success' : 'error'"
                >
                  {{
                    ncmDetectInfo.ncmCli.available
                      ? `已安装${ncmDetectInfo.ncmCli.version ? ' v' + ncmDetectInfo.ncmCli.version : ''}`
                      : '未检测到 ncm-cli'
                  }}
                </KitChip>
                <KitChip
                  v-if="ncmDetectInfo?.ncmCli.available"
                  size="inline"
                  :tone="ncmDetectInfo.ncmCli.configured ? 'success' : 'warning'"
                >
                  {{ ncmDetectInfo.ncmCli.configured ? '凭证已配置' : '未配置开放平台凭证' }}
                </KitChip>
              </div>
              <div class="text-caption text-medium-emphasis mt-1">
                {{
                  t(
                    'aidj.settings.ncm_cli_hint',
                    '启用后可调用 ncm-cli 搜索曲目、查看榜单/推荐并联动终端播放控制（需先运行 ncm-cli configure 配置凭证）'
                  )
                }}
              </div>
            </div>
            <KitSwitch
              :model-value="ncmCliEnabled"
              size="sm"
              :label="
                ncmCliEnabled
                  ? t('aidj.settings.enabled', '已启用')
                  : t('aidj.settings.disabled', '已禁用')
              "
              @update:model-value="onNcmCliSwitchChange"
            />
          </div>
        </KitCard>

        <!-- PyNCM Card -->
        <KitCard variant="subtle" padding="sm">
          <div class="d-flex align-center justify-space-between flex-wrap ga-2">
            <div>
              <div class="d-flex align-center ga-2 flex-wrap">
                <span class="text-body-2 font-weight-medium">
                  {{ t('aidj.settings.pyncm_feature', 'PyNCM 音乐下载与自动入库') }}
                </span>
                <KitChip size="inline" :tone="pyncmApproved ? 'success' : 'warning'">
                  {{
                    pyncmApproved
                      ? t('aidj.settings.approved', '已授权')
                      : t('aidj.settings.unapproved', '未授权')
                  }}
                </KitChip>
                <KitChip
                  v-if="ncmDetectInfo"
                  size="inline"
                  :tone="ncmDetectInfo.pyncm.available ? 'success' : 'error'"
                >
                  {{
                    ncmDetectInfo.pyncm.available
                      ? `已安装${ncmDetectInfo.pyncm.version ? ' v' + ncmDetectInfo.pyncm.version : ''}`
                      : '未检测到 pyncm'
                  }}
                </KitChip>
              </div>
              <div class="text-caption text-medium-emphasis mt-1">
                {{
                  pyncmApproved
                    ? t(
                        'aidj.settings.pyncm_approved_hint',
                        '已签署免责声明：支持调用本地 pyncm 下载榜单/歌单/推荐歌曲，并自动拉取 YRC/LRC 歌词与构建 AI 元数据'
                      )
                    : t(
                        'aidj.settings.pyncm_unapproved_hint',
                        '未签署免责声明：启用前必须阅读并同意免责声明'
                      )
                }}
              </div>
            </div>
            <div class="d-flex align-center ga-2">
              <KitSwitch
                :model-value="pyncmEnabled"
                size="sm"
                :label="
                  pyncmEnabled
                    ? t('aidj.settings.enabled', '已启用')
                    : t('aidj.settings.disabled', '已禁用')
                "
                @update:model-value="onPyncmSwitchChange"
              />
              <KitButton
                v-if="pyncmApproved"
                variant="danger"
                size="sm"
                icon="mdi-shield-off-outline"
                @click="revokePyncmApproval"
              >
                {{ t('aidj.settings.revoke_approval', '撤销授权') }}
              </KitButton>
            </div>
          </div>

          <!-- PyNCM & Download Parameters (when approved or ncmCliEnabled) -->
          <div v-if="pyncmApproved || ncmCliEnabled" class="mt-4 d-flex flex-column ga-3">
            <div class="d-flex align-center ga-2">
              <v-text-field
                v-model="ncmDownloadDir"
                :label="
                  t('aidj.settings.ncm_download_dir', '默认下载目录（留空则使用曲库首目录/NCM）')
                "
                :placeholder="ncmDetectInfo?.downloadDir || '~/Music/NCM'"
                density="compact"
                variant="outlined"
                hide-details
                class="flex-grow-1"
                @change="update('preferences.ncm_download_dir', ncmDownloadDir)"
              />
              <KitButton
                variant="secondary"
                icon="mdi-folder-open-outline"
                @click="browseNcmDownloadDir"
              >
                {{ t('aidj.settings.browse', '选择目录') }}
              </KitButton>
            </div>

            <KitGrid :min-col="220">
              <v-text-field
                v-model="pyncmLoadPath"
                :label="t('aidj.settings.pyncm_load_path', 'PyNCM 凭据文件路径 (--load)')"
                placeholder="~/Apps/ncm_info"
                density="compact"
                variant="outlined"
                hide-details
                @change="update('preferences.pyncm_load_path', pyncmLoadPath)"
              />
              <KitSelect
                :model-value="pyncmQuality"
                :items="[
                  { title: '标准 (standard)', value: 'standard' },
                  { title: '极高 (exhigh)', value: 'exhigh' },
                  { title: '无损 (lossless)', value: 'lossless' },
                  { title: 'Hi-Res (hires)', value: 'hires' }
                ]"
                size="sm"
                :label="t('aidj.settings.pyncm_quality', '默认音质 (--quality)')"
                @update:model-value="
                  (v) => {
                    pyncmQuality = (v as typeof pyncmQuality) || 'exhigh'
                    update('preferences.pyncm_quality', pyncmQuality)
                  }
                "
              />
              <v-text-field
                v-model="pyncmTemplate"
                :label="t('aidj.settings.pyncm_template', '文件名模板 (--template)')"
                placeholder="{artists} - {track}"
                density="compact"
                variant="outlined"
                hide-details
                @change="update('preferences.pyncm_template', pyncmTemplate)"
              />
              <v-text-field
                v-model="pyncmLyricNo"
                :label="t('aidj.settings.pyncm_lyric_no', '跳过歌词参数 (--lyric-no)')"
                placeholder="lrc tlyric romalrc yrc"
                density="compact"
                variant="outlined"
                hide-details
                @change="update('preferences.pyncm_lyric_no', pyncmLyricNo)"
              />
            </KitGrid>

            <v-text-field
              v-model="pyncmExtraArgs"
              :label="t('aidj.settings.pyncm_extra_args', 'PyNCM 额外命令行参数')"
              placeholder="例如: --max-workers 4 -dl"
              density="compact"
              variant="outlined"
              hide-details
              @change="update('preferences.pyncm_extra_args', pyncmExtraArgs)"
            />

            <div class="text-caption text-medium-emphasis">
              {{
                t(
                  'aidj.settings.ncm_folder_ignore_hint',
                  '提示：多曲目下载会自动放入子文件夹；曲库扫描时会自动忽略名称以 "-" 开头的文件夹（如 "- 已归档"）。'
                )
              }}
            </div>
          </div>
        </KitCard>
      </div>

      <KitDivider />

      <div>
        <div class="text-subtitle-2 mb-2">{{ t('aidj.settings.loudness', '响度调整') }}</div>
        <KitGrid :min-col="200">
          <KitSelect
            :model-value="adjMethod"
            :items="[
              { title: 'LUFS', value: 'lufs' },
              { title: 'RMS (Linear)', value: 'linear' }
            ]"
            size="sm"
            :label="t('aidj.settings.adjust_method', '调整方法')"
            @update:model-value="adjMethod = ($event as typeof adjMethod) || 'lufs'"
          />
          <div>
            <div class="d-flex justify-space-between text-caption mb-1">
              <span>{{ t('aidj.settings.volume_curve', '音量曲线') }}</span>
              <span class="tabular-nums">{{ volumeCurve.toFixed(1) }}</span>
            </div>
            <KitSlider v-model="volumeCurve" size="sm" :min="1" :max="5" :step="0.1" thumb-label />
          </div>
          <KitTextField
            :model-value="metadataConcurrency"
            numeric
            size="sm"
            :label="t('aidj.settings.sync_concurrency', '同步并发数')"
            @update:model-value="metadataConcurrency = toNum($event, metadataConcurrency)"
          />
          <div>
            <KitTextField
              :model-value="metadataCommentCount"
              numeric
              size="sm"
              :label="t('aidj.settings.metadata_comment_count', '乐评抓取数量')"
              @update:model-value="metadataCommentCount = toNum($event, metadataCommentCount)"
            />
            <KitHint class="mt-1">
              {{
                t(
                  'aidj.settings.metadata_comment_hint',
                  '每条歌曲抓取的网易热评数，供 AI 参考撰写 review；0 = 关闭'
                )
              }}
            </KitHint>
          </div>
        </KitGrid>
      </div>

      <KitDivider />

      <div>
        <div class="text-subtitle-2 mb-2">{{ t('aidj.settings.loop', 'AI 循环') }}</div>
        <KitHint class="mb-3">
          {{
            t(
              'aidj.settings.loop_hint',
              '持续模式每一批的生成方式。修改在下一批生效（循环模式需新开会话）。提示词在 aidj/loop/prompts/*.md，范式在 aidj/loop/playbooks/*.md；也可在 config.json 的 preferences.loop_prompts / loop_playbooks 覆盖或新增，用 aidj.loop-preview 预览。'
            )
          }}
        </KitHint>
        <KitGrid :min-col="200">
          <KitSelect
            :model-value="loopCfg.mode"
            :items="[
              {
                title: t('aidj.settings.loop_mode_agent', 'Agent（工具检索曲库）'),
                value: 'agent'
              },
              {
                title: t('aidj.settings.loop_mode_text', '文本（整库注入提示词）'),
                value: 'text'
              }
            ]"
            size="sm"
            :label="t('aidj.settings.loop_mode', '循环模式')"
            @update:model-value="loopCfg.mode = ($event as typeof loopCfg.mode) || 'agent'"
          />
          <KitSelect
            :model-value="loopCfg.library_order"
            :items="[
              { title: t('aidj.settings.loop_order_emotion', '按情绪分组'), value: 'emotion' },
              { title: t('aidj.settings.loop_order_genre', '按风格分组'), value: 'genre' },
              { title: t('aidj.settings.loop_order_alpha', '字母序（旧）'), value: 'alpha' }
            ]"
            size="sm"
            :label="t('aidj.settings.loop_order', '曲库排列')"
            @update:model-value="
              loopCfg.library_order = ($event as typeof loopCfg.library_order) || 'emotion'
            "
          />
          <KitTextField
            :model-value="loopCfg.max_per_artist"
            numeric
            size="sm"
            :label="t('aidj.settings.loop_max_per_artist', '每批同歌手上限（0 = 不限）')"
            @update:model-value="loopCfg.max_per_artist = toNum($event, loopCfg.max_per_artist)"
          />
          <KitTextField
            :model-value="loopCfg.batch_size"
            numeric
            size="sm"
            :label="t('aidj.settings.loop_batch_size', '每批歌曲数')"
            @update:model-value="loopCfg.batch_size = toNum($event, loopCfg.batch_size)"
          />
          <KitTextField
            :model-value="loopCfg.refill_threshold"
            numeric
            size="sm"
            :label="t('aidj.settings.loop_refill', '队列少于几首时补货')"
            @update:model-value="loopCfg.refill_threshold = toNum($event, loopCfg.refill_threshold)"
          />
          <KitTextField
            :model-value="loopCfg.recent_window"
            numeric
            size="sm"
            :label="t('aidj.settings.loop_recent', '参考最近几首')"
            @update:model-value="loopCfg.recent_window = toNum($event, loopCfg.recent_window)"
          />
          <KitTextField
            :model-value="loopCfg.max_steps"
            numeric
            size="sm"
            :disabled="loopCfg.mode !== 'agent'"
            :label="t('aidj.settings.loop_max_steps', 'Agent 每批最多工具轮数')"
            @update:model-value="loopCfg.max_steps = toNum($event, loopCfg.max_steps)"
          />
          <KitSelect
            :model-value="loopCfg.filter_strength"
            :disabled="loopCfg.mode !== 'agent'"
            :items="[
              {
                title: t('aidj.settings.loop_filter_light', '轻：只剔除明显矛盾的标签'),
                value: 'light'
              },
              {
                title: t('aidj.settings.loop_filter_medium', '中：剔除不合适的情绪/能量/语言'),
                value: 'medium'
              },
              {
                title: t('aidj.settings.loop_filter_strong', '强：只保留核心标签'),
                value: 'strong'
              }
            ]"
            size="sm"
            :label="t('aidj.settings.loop_filter_strength', '标签过滤力度')"
            @update:model-value="
              loopCfg.filter_strength = ($event as typeof loopCfg.filter_strength) || 'medium'
            "
          />
          <KitTextField
            :model-value="loopCfg.candidate_factor"
            numeric
            size="sm"
            :disabled="loopCfg.mode !== 'agent' || !loopCfg.rank_agent"
            :label="t('aidj.settings.loop_candidate_factor', '候选倍数（候选数 = 每批 × 倍数）')"
            @update:model-value="loopCfg.candidate_factor = toNum($event, loopCfg.candidate_factor)"
          />
        </KitGrid>
        <KitGrid :min-col="260" class="mt-3">
          <KitSwitch
            v-model="loopCfg.library_agent"
            size="sm"
            :disabled="loopCfg.mode !== 'agent'"
            :label="
              t(
                'aidj.settings.loop_library_agent',
                '允许委派曲库子 Agent（由主 Agent 决定曲库范围）'
              )
            "
          />
          <KitSwitch
            v-model="loopCfg.rank_agent"
            size="sm"
            :disabled="loopCfg.mode !== 'agent'"
            :label="t('aidj.settings.loop_rank_agent', 'RankAgent 排序并写 DJ 词')"
          />
        </KitGrid>
      </div>

      <KitDivider />

      <!-- AI 循环 · 工具：默认全部启用；关掉的工具 AI 看不到也用不了（下一批生效） -->
      <div>
        <div class="d-flex align-center flex-wrap ga-2 mb-1">
          <div class="text-subtitle-2">{{ t('aidj.settings.loop_tools', 'AI 可用的工具') }}</div>
          <KitChip v-if="disabledToolCount > 0" size="inline" tone="warning" class="tool-chip">
            {{
              t('aidj.settings.loop_tools_off', '{n} 个已关闭').replace(
                '{n}',
                String(disabledToolCount)
              )
            }}
          </KitChip>
          <span class="flex-grow-1" />
          <KitButton
            size="sm"
            variant="ghost"
            icon="mdi-restore"
            :disabled="disabledToolCount === 0"
            @click="enableAllTools"
          >
            {{ t('aidj.settings.loop_tools_enable_all', '全部启用') }}
          </KitButton>
        </div>
        <KitHint class="mb-3">
          {{
            t(
              'aidj.settings.loop_tools_hint',
              '默认全部启用。关掉某个工具，AI 就看不到、也用不了它（下一批生效）。「加入候选」是核心工具，不能关。涉及你听歌记录的工具（最近听的歌 / 听歌节律 / 播放频次）会把记录发给你的 LLM 服务商。'
            )
          }}
        </KitHint>
        <div class="loop-tools d-flex flex-column ga-2">
          <KitCard v-for="g in toolGroups" :key="g.id" variant="subtle" padding="none">
            <button type="button" class="tool-group-btn" @click="toggleToolGroup(g.id)">
              <span>{{ t(`aidj.settings.loop_tools_group_${g.id}`, g.id) }}</span>
              <KitChip size="inline" class="ml-2 tool-chip">
                {{ g.tools.filter((x) => x.core || toolOn(x.name)).length }}/{{ g.tools.length }}
              </KitChip>
              <span class="flex-grow-1" />
              <v-icon size="18">
                {{ openToolGroup === g.id ? 'mdi-chevron-up' : 'mdi-chevron-down' }}
              </v-icon>
            </button>
            <div v-if="openToolGroup === g.id" class="px-3 pb-2">
              <div v-for="tool in g.tools" :key="tool.name" class="tool-row">
                <div class="tool-main">
                  <div class="tool-title">
                    <span class="tool-label">{{ t(`aidj.wf.tool.${tool.name}`, tool.name) }}</span>
                    <code class="tool-code">{{ tool.name }}</code>
                    <KitChip v-if="tool.core" size="inline" class="tool-chip">
                      {{ t('aidj.settings.loop_tools_core', '核心') }}
                    </KitChip>
                  </div>
                  <div class="tool-desc">
                    {{ t(`aidj.settings.loop_tool.${tool.name}`, '') }}
                  </div>
                  <div v-if="!tool.available && tool.requires" class="tool-warn">
                    <v-icon size="14">mdi-information-outline</v-icon>
                    {{ t(`aidj.settings.loop_tools_req_${tool.requires}`, tool.requires) }}
                  </div>
                </div>
                <KitSwitch
                  class="tool-switch"
                  size="sm"
                  :model-value="tool.core || toolOn(tool.name)"
                  :disabled="tool.core"
                  :aria-label="t(`aidj.wf.tool.${tool.name}`, tool.name)"
                  @update:model-value="setToolOn(tool.name, Boolean($event))"
                />
              </div>
            </div>
          </KitCard>
        </div>
      </div>

      <KitDivider />

      <div>
        <div class="text-subtitle-2 mb-1">
          {{ t('aidj.settings.web_search', '联网搜索（Tavily）') }}
        </div>
        <KitHint class="mb-3">
          {{
            t(
              'aidj.settings.web_search_hint',
              '开启后 AI 可以用 web_search 查歌手、歌曲、场景等资料（只用于理解请求，歌曲仍从曲库里选）。搜索词会发送到 Tavily。'
            )
          }}
        </KitHint>
        <KitGrid :min-col="200">
          <KitSwitch
            v-model="webSearch.enabled"
            size="sm"
            :label="t('aidj.settings.web_search_enable', '允许 AI 联网搜索')"
          />
          <KitTextField
            v-model="tavilyKey"
            v-agent-forbidden
            size="sm"
            :label="t('aidj.settings.tavily_key', 'Tavily API Key')"
            :placeholder="
              tavilySet
                ? t('aidj.settings.key_set_ph', '已设置（加密保存，不回显）— 输入新值即替换')
                : ''
            "
            type="password"
            autocomplete="off"
          >
            <template v-if="tavilySet" #append>
              <KitButton
                icon-only
                size="sm"
                variant="ghost"
                icon="mdi-key-remove"
                :title="t('aidj.settings.key_clear', '清除已保存的密钥')"
                :aria-label="t('aidj.settings.key_clear', '清除已保存的密钥')"
                @click="clearTavilyKey"
              />
            </template>
          </KitTextField>
          <KitTextField
            :model-value="webSearch.max_results"
            numeric
            size="sm"
            :label="t('aidj.settings.web_search_max', '结果数')"
            @update:model-value="webSearch.max_results = toNum($event, webSearch.max_results)"
          />
          <KitSelect
            :model-value="webSearch.depth"
            :items="[
              { title: t('aidj.settings.web_search_basic', '基础'), value: 'basic' },
              { title: t('aidj.settings.web_search_advanced', '深入'), value: 'advanced' }
            ]"
            size="sm"
            :label="t('aidj.settings.web_search_depth', '搜索深度')"
            @update:model-value="webSearch.depth = ($event as 'basic' | 'advanced') || 'basic'"
          />
        </KitGrid>
        <div
          v-if="webSearch.enabled && !tavilySet && !tavilyKey.trim()"
          class="text-caption text-warning mt-2"
        >
          {{ t('aidj.settings.web_search_need_key', '还没有填 Tavily API Key，联网搜索不会启用') }}
        </div>
      </div>

      <KitDivider />

      <div>
        <div class="text-subtitle-2 mb-2">{{ t('aidj.settings.context', '上下文管理') }}</div>
        <KitHint class="mb-2">
          即时与持久模式共用：会话历史超过上限时处理最旧消息（库提示词始终保留）；界面仍展示全部消息
        </KitHint>
        <KitGrid :min-col="200">
          <KitSelect
            :model-value="contextMode"
            :items="[
              {
                title: t('aidj.settings.context_discard', 'Discard（丢弃最旧）'),
                value: 'discard'
              },
              {
                title: t('aidj.settings.context_compact', 'Compact（压缩为摘要）'),
                value: 'compact'
              }
            ]"
            size="sm"
            :label="t('aidj.settings.context_mode', '处理方式')"
            @update:model-value="contextMode = ($event as typeof contextMode) || 'discard'"
          />
          <KitTextField
            :model-value="maxHistoryLength"
            numeric
            size="sm"
            :label="t('aidj.settings.history_limit', '历史消息上限')"
            @update:model-value="maxHistoryLength = toNum($event, maxHistoryLength)"
          />
          <KitSwitch
            v-model="autoTitle"
            size="sm"
            :label="t('aidj.settings.auto_title', '自动 AI 生成标题')"
          />
        </KitGrid>
        <div class="mt-2">
          <KitSelect
            :model-value="exportDetail"
            :items="[
              {
                title: t('aidj.settings.export_basic', '简洁：只有对话与歌单（默认）'),
                value: 'basic'
              },
              {
                title: t(
                  'aidj.settings.export_detailed',
                  '详细：附每批 workflow 摘要与每一步的一句话说明'
                ),
                value: 'detailed'
              },
              {
                title: t(
                  'aidj.settings.export_advanced',
                  '完整：再附每一步的参数与结果 JSON、按 Agent 的 tokens'
                ),
                value: 'advanced'
              }
            ]"
            size="sm"
            :label="t('aidj.settings.export_detail', '复制 / 导出 Markdown 的详细程度')"
            @update:model-value="exportDetail = ($event as typeof exportDetail) || 'basic'"
          />
        </div>
      </div>

      <KitDivider />

      <div>
        <div class="text-subtitle-2 mb-2">{{ t('aidj.settings.persona', 'DJ 人设定制') }}</div>
        <KitHint class="mb-2">
          即时与持久模式共用。空人设 = 使用内置默认；人设会替换 Role
          定义，附加规则追加到每次请求的提示词
        </KitHint>
        <KitGrid :min-col="280">
          <KitTextarea
            v-model="persona"
            :rows="8"
            resize="none"
            :label="t('aidj.settings.persona_role', 'DJ 人设（Role 定义）')"
            class="persona-input"
          />
          <div>
            <div class="d-flex flex-column ga-2 rules-list">
              <div
                v-for="(_rule, i) in extraRules"
                :key="i"
                class="d-flex align-center ga-2 flex-wrap"
              >
                <KitTextField
                  v-model="extraRules[i]"
                  size="sm"
                  :label="tt('aidj.settings.rule_n', { n: i + 1 }, `规则 ${i + 1}`)"
                  class="flex-grow-1 rule-input"
                  :placeholder="t('aidj.settings.rule_placeholder', '例如：不要播放悲伤的歌')"
                />
                <div class="d-flex ga-1">
                  <KitButton
                    icon-only
                    size="sm"
                    variant="ghost"
                    icon="mdi-arrow-up"
                    :disabled="i === 0"
                    :title="t('aidj.settings.move_up', '上移')"
                    @click="moveRule(i, -1)"
                  />
                  <KitButton
                    icon-only
                    size="sm"
                    variant="ghost"
                    icon="mdi-arrow-down"
                    :disabled="i === extraRules.length - 1"
                    :title="t('aidj.settings.move_down', '下移')"
                    @click="moveRule(i, 1)"
                  />
                  <KitButton
                    icon-only
                    size="sm"
                    variant="ghost"
                    icon="mdi-close"
                    :title="t('aidj.settings.delete_rule', '删除该规则')"
                    @click="removeRule(i)"
                  />
                </div>
              </div>
            </div>
            <div class="d-flex align-center ga-2 mt-2 flex-wrap">
              <KitButton size="sm" variant="ghost" icon="mdi-plus" @click="addRule">
                添加规则
              </KitButton>
              <KitButton size="sm" variant="ghost" icon="mdi-backup-restore" @click="resetDj">
                恢复默认
              </KitButton>
            </div>
          </div>
        </KitGrid>
      </div>

      <KitDivider />

      <KitGrid :min-col="260">
        <div>
          <div class="text-subtitle-2 mb-2">{{ t('aidj.settings.continuous', '连续播放') }}</div>
          <KitHint class="mb-2">
            播放器断开时的处理：0 = 立即结束，大于 0 = 在 N 分钟内尝试重连，小于 0 = 永不停止重连
          </KitHint>
          <KitTextField
            :model-value="reconnectMinutes"
            numeric
            size="sm"
            :label="t('aidj.settings.reconnect_minutes', '重连时长（分钟）')"
            @update:model-value="reconnectMinutes = toNum($event, reconnectMinutes)"
          />
        </div>
        <div>
          <div class="text-subtitle-2 mb-2">{{ t('aidj.settings.network_retry', '网络重试') }}</div>
          <KitHint class="mb-2">
            AI API 请求失败（断网）时的重试：0 = 立即报错，大于 0 = 在 N 分钟内重试，小于 0 =
            永不停止重试
          </KitHint>
          <KitTextField
            :model-value="networkRetryMinutes"
            numeric
            size="sm"
            :label="t('aidj.settings.network_retry_minutes', '网络重试时长（分钟）')"
            @update:model-value="networkRetryMinutes = toNum($event, networkRetryMinutes)"
          />
        </div>
      </KitGrid>

      <KitDivider />

      <div>
        <div class="text-subtitle-2 mb-2">
          {{ t('aidj.settings.metadata_inject', '元数据字段注入') }}
        </div>
        <KitGrid :min-col="140">
          <KitSwitch
            v-for="(_v, k) in libraryInjects"
            :key="k"
            v-model="libraryInjects[k]"
            size="sm"
            :label="labelFor(k)"
          />
        </KitGrid>
      </div>

      <KitDivider />

      <div>
        <div class="text-subtitle-2 mb-2">{{ t('aidj.settings.status_bar', '状态栏指示器') }}</div>
        <KitHint class="mb-2">
          {{ t('aidj.settings.status_hint', '数值为显示顺序，0 = 隐藏；相同数值按字母排序') }}
        </KitHint>
        <KitGrid :min-col="160">
          <KitTextField
            v-for="(_v, k) in statusBar"
            :key="k"
            :model-value="statusBar[k]"
            numeric
            size="sm"
            :label="labelFor(k)"
            @update:model-value="statusBar[k] = toNum($event, statusBar[k])"
          />
        </KitGrid>
      </div>

      <!-- NCM Disclaimer Dialog -->
      <KitModal
        v-model="ncmDialog"
        :title="t('aidj.disclaimer.ncm_title', '免责声明：网易云音乐内置直连')"
        icon="mdi-alert-circle-outline"
        :max-width="560"
        persistent
      >
        <div v-agent-forbidden class="text-body-2 line-height-relaxed">
          <p class="mb-3">
            {{
              t(
                'aidj.disclaimer.ncm_p1',
                '开启内置直连模式后，本程序将在本地进程中直接向第三方服务器（网易云音乐）发起检索与歌词获取请求。'
              )
            }}
          </p>
          <KitCard variant="subtle" padding="sm" class="text-caption mb-3">
            <div class="font-weight-bold mb-1">
              {{ t('aidj.disclaimer.terms_title', '特别声明与责任限制：') }}
            </div>
            <ol class="pl-4 d-flex flex-column ga-1">
              <li>
                {{
                  t(
                    'aidj.disclaimer.ncm_term1',
                    '本功能仅供个人学习、技术研究与离线本地音乐元数据整理之用。'
                  )
                }}
              </li>
              <li>
                {{
                  t(
                    'aidj.disclaimer.ncm_term2',
                    '开发者及本项目不托管、不传播、不存储任何受版权保护的音视频或商业数据。'
                  )
                }}
              </li>
              <li>
                {{
                  t(
                    'aidj.disclaimer.ncm_term3',
                    '使用者需自愿承担因调用第三方接口所产生的所有网络流量、法律及合规责任。'
                  )
                }}
              </li>
            </ol>
          </KitCard>
          <p class="text-caption text-medium-emphasis">
            {{
              t(
                'aidj.disclaimer.agree_hint',
                '点击「同意并启用」即表示您已充分阅读并理解上述声明，自愿承担所有使用风险与责任。'
              )
            }}
          </p>
        </div>
        <template #footer>
          <KitButton variant="ghost" @click="ncmDialog = false">
            {{ t('aidj.disclaimer.cancel', '取消') }}
          </KitButton>
          <KitButton variant="primary" @click="confirmNcmApproval">
            {{ t('aidj.disclaimer.agree_and_enable', '同意并启用') }}
          </KitButton>
        </template>
      </KitModal>

      <!-- Bilibili Disclaimer Dialog -->
      <KitModal
        v-model="biliDialog"
        :title="t('aidj.disclaimer.bili_title', '免责声明：Bilibili API 视频与元数据导入')"
        icon="mdi-alert-circle-outline"
        :max-width="560"
        persistent
      >
        <div v-agent-forbidden class="text-body-2 line-height-relaxed">
          <p class="mb-3">
            {{
              t(
                'aidj.disclaimer.bili_p1',
                '开启 Bilibili 扩展后，本程序可根据用户指定的 BV 号/链接下载视频流、提取字幕与弹幕，并通过 AI 生成音乐元数据。'
              )
            }}
          </p>
          <KitCard variant="subtle" padding="sm" class="text-caption mb-3">
            <div class="font-weight-bold mb-1">
              {{ t('aidj.disclaimer.terms_title', '特别声明与责任限制：') }}
            </div>
            <ol class="pl-4 d-flex flex-column ga-1">
              <li>
                {{
                  t(
                    'aidj.disclaimer.bili_term1',
                    '本功能仅供个人学习交流与多媒体技术研究之用，请勿用于商业传播。'
                  )
                }}
              </li>
              <li>
                {{
                  t(
                    'aidj.disclaimer.bili_term2',
                    '开发者及本项目不托管、不提供任何 Bilibili 网站内容，亦不提供破解保护措施。'
                  )
                }}
              </li>
              <li>
                {{
                  t(
                    'aidj.disclaimer.bili_term3',
                    '使用者须自觉遵守相关法律法规及平台规范，对所有下载与使用行为独立承担全部法律责任。'
                  )
                }}
              </li>
            </ol>
          </KitCard>
          <p class="text-caption text-medium-emphasis">
            {{
              t(
                'aidj.disclaimer.agree_hint',
                '点击「同意并启用」即表示您已充分阅读并理解上述声明，自愿承担所有使用风险与责任。'
              )
            }}
          </p>
        </div>
        <template #footer>
          <KitButton variant="ghost" @click="biliDialog = false">
            {{ t('aidj.disclaimer.cancel', '取消') }}
          </KitButton>
          <KitButton variant="primary" @click="confirmBiliApproval">
            {{ t('aidj.disclaimer.agree_and_enable', '同意并启用') }}
          </KitButton>
        </template>
      </KitModal>

      <!-- PyNCM Disclaimer Dialog -->
      <KitModal
        v-model="pyncmDialog"
        :title="t('aidj.disclaimer.pyncm_title', '免责声明：PyNCM 音乐下载与扩展功能')"
        icon="mdi-alert-circle-outline"
        :max-width="560"
        persistent
      >
        <div v-agent-forbidden class="text-body-2 line-height-relaxed">
          <p class="mb-3">
            {{
              t(
                'aidj.disclaimer.pyncm_p1',
                '开启 PyNCM 扩展后，本程序将按您配置的参数调用本地已安装的 pyncm 命令行工具下载音频，并自动拉取歌词与构建曲库元数据。'
              )
            }}
          </p>
          <KitCard variant="subtle" padding="sm" class="text-caption mb-3">
            <div class="font-weight-bold mb-1">
              {{ t('aidj.disclaimer.terms_title', '特别声明与责任限制：') }}
            </div>
            <ol class="pl-4 d-flex flex-column ga-1">
              <li>
                {{
                  t(
                    'aidj.disclaimer.pyncm_term1',
                    '本功能仅作为本地工具调度与个人离线曲库整理辅助，仅供个人学习与技术研究使用，严禁用于商业传播。'
                  )
                }}
              </li>
              <li>
                {{
                  t(
                    'aidj.disclaimer.pyncm_term2',
                    '开发者及本项目不托管、不提供、不传播任何网易云音乐版权音频，亦不提供任何绕过数字版权保护（DRM）的功能。'
                  )
                }}
              </li>
              <li>
                {{
                  t(
                    'aidj.disclaimer.pyncm_term3',
                    '使用者须自觉遵守所在地区法律法规及平台服务条款，对所有下载、播放与数据使用行为独立承担全部法律责任。'
                  )
                }}
              </li>
            </ol>
          </KitCard>
          <p class="text-caption text-medium-emphasis">
            {{
              t(
                'aidj.disclaimer.agree_hint',
                '点击「同意并启用」即表示您已充分阅读并理解上述声明，自愿承担所有使用风险与责任。'
              )
            }}
          </p>
        </div>
        <template #footer>
          <KitButton variant="ghost" @click="pyncmDialog = false">
            {{ t('aidj.disclaimer.cancel', '取消') }}
          </KitButton>
          <KitButton variant="primary" @click="confirmPyncmApproval">
            {{ t('aidj.disclaimer.agree_and_enable', '同意并启用') }}
          </KitButton>
        </template>
      </KitModal>

      <!-- Bilibili QR Login Dialog -->
      <KitModal
        v-model="qrDialog"
        :title="t('aidj.settings.bili_qr_dialog_title', 'Bilibili 扫码登录')"
        icon="mdi-qrcode-scan"
        :max-width="440"
        persistent
      >
        <div v-agent-forbidden class="d-flex flex-column align-center py-2">
          <div
            class="pa-2 border rounded-lg bg-white d-flex align-center justify-center"
            style="width: 236px; height: 236px"
          >
            <v-progress-circular v-if="qrLoading" indeterminate color="primary" size="48" />
            <img
              v-else-if="qrDataUrl"
              :src="qrDataUrl"
              alt="QR Code"
              style="width: 220px; height: 220px; display: block"
            />
            <div v-else class="text-caption text-error text-center pa-4">
              {{ qrStatusText }}
            </div>
          </div>
          <div class="text-body-2 font-weight-medium mt-4 text-center">
            {{ qrStatusText }}
          </div>
          <div class="text-caption text-medium-emphasis mt-1 text-center">
            {{ t('aidj.settings.bili_qr_subhint', '请使用 哔哩哔哩 手机客户端 扫码并确认') }}
          </div>
        </div>
        <template #footer>
          <KitButton variant="ghost" @click="qrDialog = false">
            {{ t('aidj.disclaimer.cancel', '取消') }}
          </KitButton>
          <KitButton variant="tonal" icon="mdi-refresh" :loading="qrLoading" @click="refreshQrCode">
            {{ t('aidj.settings.bili_qr_refresh', '刷新二维码') }}
          </KitButton>
        </template>
      </KitModal>

      <!-- Bilibili Import Credential Dialog -->
      <KitModal
        v-model="importDialog"
        :title="t('aidj.settings.bili_import_dialog_title', '导入 Bilibili 凭据')"
        icon="mdi-file-import-outline"
        :max-width="560"
      >
        <div v-agent-forbidden>
          <KitTabs
            :model-value="importTab"
            :items="[
              { key: 'file', label: t('aidj.settings.import_tab_file', '选择文件') },
              { key: 'text', label: t('aidj.settings.import_tab_text', '手动粘贴 Cookie / JSON') }
            ]"
            class="mb-3"
            @update:model-value="onSetImportTab"
          />

          <div v-if="importTab === 'file'">
            <div class="text-caption text-medium-emphasis mb-2">
              {{
                t(
                  'aidj.settings.import_file_hint',
                  '支持选择包含 bili_info.json 或带有 SESSDATA 的 JSON 文件'
                )
              }}
            </div>
            <KitTextField
              v-model="importFilePath"
              size="sm"
              :placeholder="
                t('aidj.settings.import_file_placeholder', '/home/user/Apps/bili_info.json')
              "
            >
              <template #append>
                <KitButton
                  icon-only
                  size="sm"
                  variant="ghost"
                  icon="mdi-folder-open"
                  :title="t('aidj.settings.pick_file', '浏览文件')"
                  @click="pickCredentialFile"
                />
              </template>
            </KitTextField>
          </div>

          <div v-else>
            <div class="text-caption text-medium-emphasis mb-2">
              {{
                t(
                  'aidj.settings.import_text_hint',
                  '支持直接粘贴浏览器 Cookie（如 SESSDATA=xxx; bili_jct=yyy;）或完整凭据 JSON'
                )
              }}
            </div>
            <KitTextarea
              v-model="importTextContent"
              :placeholder="
                t(
                  'aidj.settings.import_text_placeholder',
                  'SESSDATA=xxx; bili_jct=yyy; buvid3=zzz; DedeUserID=123...'
                )
              "
              :rows="4"
              resize="none"
            />
          </div>

          <KitAlert v-if="importErrorMsg" tone="error" class="mt-3 text-caption">
            {{ importErrorMsg }}
          </KitAlert>
        </div>
        <template #footer>
          <KitButton variant="ghost" @click="importDialog = false">
            {{ t('aidj.disclaimer.cancel', '取消') }}
          </KitButton>
          <KitButton variant="primary" :loading="importSubmitting" @click="submitImportCredential">
            {{ t('aidj.settings.bili_save_cred', '验证并保存') }}
          </KitButton>
        </template>
      </KitModal>
    </div>
  </KitSection>
</template>

<style scoped>
.tool-group-btn {
  display: flex;
  align-items: center;
  width: 100%;
  padding: 10px 12px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
}
.tool-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 0;
}
.tool-row + .tool-group-btn {
  display: flex;
  align-items: center;
  width: 100%;
  padding: 10px 12px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
}
.tool-row {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.tool-main {
  flex: 1 1 auto;
  min-width: 0;
}
/* 固定宽度，各行开关对齐（否则随说明文字宽度左右参差） */
.tool-switch {
  flex: 0 0 64px;
  justify-content: flex-end;
}
.tool-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.tool-label {
  font-weight: 600;
}
.tool-code {
  font-size: 0.75rem;
  opacity: 0.6;
}
.tool-desc {
  font-size: 0.8125rem;
  opacity: 0.75;
  margin-top: 2px;
}
.tool-warn {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 4px;
  font-size: 0.75rem;
  color: rgb(var(--v-theme-warning));
}
.tool-chip {
  padding-block: 4px;
  min-height: 24px;
}
/* Both columns are fixed to the same height so the persona textarea and the
   rules list align. The rules list scrolls internally when it overflows. */
.persona-input {
  height: 232px;
}
.persona-input :deep(.v-field),
.persona-input :deep(.v-field__field),
.persona-input :deep(.v-field__input) {
  height: 100%;
}
.rules-list {
  height: 232px;
  overflow-y: auto;
  /* Top padding gives the floating outlined label (which straddles the field's
     top border) room so the first rule's label isn't clipped by the scroll box. */
  padding: 10px 6px 8px 2px;
}
.rule-input {
  min-width: 160px;
}
.rules-empty {
  min-height: 44px;
  display: flex;
  align-items: center;
}
/* Center the switch against the outlined select/text-field siblings in the same row. */
.switch-align {
  min-height: 44px;
}
.switch-align :deep(.v-selection-control) {
  min-width: 4ch;
}
/* Gap between the toggle and the preceding input box (at least 4ch). */
.switch-col {
  padding-inline-start: 4ch;
}
</style>
