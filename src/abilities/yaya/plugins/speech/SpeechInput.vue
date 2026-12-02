<script setup lang="ts">
/**
 * speech 插件的输入框扩展：往「+」面板注册「语音输入」，录音时在输入框里显示录音条。
 * - 系统语音：框架 SDK `@ui/speech` 的 recognize（安卓 App = 系统语音识别，Chrome = 在线识别），
 *   边说边显示中间结果；
 * - 接口（OpenAI 兼容 / MiMo / Gemini）：录音（MediaRecorder）→（MiMo / Gemini 先转 16k WAV）→
 *   base64 → `yaya.speech-transcribe`。
 * 识别结果插到光标处。
 * 录音只在本机内存里，不落盘；识别失败录音就丢掉（不重试，避免重复消耗额度）。
 */
import { computed, inject, onBeforeUnmount, onMounted, ref, toRef } from 'vue'
import type { Ref } from 'vue'
import { KitButton } from '@ui/kit'
import { useI18n } from '@ui/i18n'
import type { PluginInputContext } from '../../components/plugin-input'
import { pluginConfigValues } from '../../components/plugin-ui-registry'
import { recognize, systemSpeechReady, type Recognition, type SpeechError } from '@ui/speech'
import { asrWantsWav, engineOf } from './engines'
import { toWav16k } from './wav'

const props = defineProps<{ context: PluginInputContext }>()
const context = toRef(props, 'context')

const lang = inject('cockpit:lang', ref('zh')) as Ref<string>
const { t, te } = useI18n(lang)

type State = 'idle' | 'starting' | 'recording' | 'transcribing' | 'error'
const state = ref<State>('idle')
const error = ref('')
const elapsed = ref(0)
/** 电平条（0–1），录音时实时刷新 */
const levels = ref<number[]>(Array(16).fill(0))

let stream: MediaStream | null = null
let recorder: MediaRecorder | null = null
let parts: Blob[] = []
let audioCtx: AudioContext | null = null
let analyser: AnalyserNode | null = null
let frame = 0
let timer: ReturnType<typeof setInterval> | null = null
let startedAt = 0
/** 取消 = 停止录音但不识别 */
let discard = false
/** 系统识别进行中 */
let rec: Recognition | null = null
/** 系统识别的中间结果（录音条上实时显示） */
const partial = ref('')
let disposeAction: (() => void) | null = null
let disposeHooks: (() => void) | null = null

/** 预热的麦克风流：面板一打开就开麦（本地 ~0.5s 的开销提前做完），点下录音零等待 */
let warmStream: MediaStream | null = null
let warming = false
let releaseTimer: ReturnType<typeof setTimeout> | null = null
/** 「+」面板是否开着（开着才值得预热；关掉后短暂留用，点完 tile 的 run 还来得及取） */
let panelOpen = false

const maxSec = computed(() => {
  const v = Number(pluginConfigValues('speech').asr_max_sec)
  return Number.isFinite(v) && v >= 10 ? Math.min(600, v) : 120
})

/** 中间结果只显示最后一截（新说的话在末尾） */
const partialTail = computed(() =>
  partial.value.length > 48 ? `…${partial.value.slice(-48)}` : partial.value
)

const engine = computed(() => engineOf(pluginConfigValues('speech').asr_engine))

const timeText = computed(() => {
  const s = Math.floor(elapsed.value)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
})

function pickMime(): string {
  const prefs = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4']
  if (typeof MediaRecorder === 'undefined') return ''
  return prefs.find((m) => MediaRecorder.isTypeSupported(m)) ?? ''
}

function releaseWarm(): void {
  if (releaseTimer) {
    clearTimeout(releaseTimer)
    releaseTimer = null
  }
  for (const t of warmStream?.getTracks() ?? []) t.stop()
  warmStream = null
}

/**
 * 预热麦克风：把接口引擎 ~0.5s 的本地开麦（Chromium 音频服务 + AudioRecord）提前做完。
 * 只在「+」面板打开 / 手指按下语音按钮时做；权限没给过就不预热（弹窗时机不该是打开面板）。
 */
async function prewarmMic(): Promise<void> {
  if (engine.value === 'system' || state.value !== 'idle') return
  if (warmStream || warming) return
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return
  try {
    const st = await navigator.permissions?.query({ name: 'microphone' })
    if (!st || st.state !== 'granted') return
  } catch {
    return
  }
  warming = true
  try {
    const s = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true }
    })
    if (state.value !== 'idle') {
      // 等待期间用户已经开录：这路流没人要，直接放掉
      for (const t of s.getTracks()) t.stop()
    } else {
      warmStream = s
      // 面板已经关了（如点完就关）：留一小段给 run 取用，没人用就释放
      if (!panelOpen) releaseTimer = setTimeout(releaseWarm, 1500)
    }
  } catch {
    /* 预热失败不打扰：真正点录音时再走原路径报错 */
  } finally {
    warming = false
  }
}

function fail(message: string): void {
  cleanup()
  state.value = 'error'
  error.value = message
}

function startTimer(): void {
  startedAt = performance.now()
  elapsed.value = 0
  timer = setInterval(() => {
    elapsed.value = (performance.now() - startedAt) / 1000
    if (elapsed.value >= maxSec.value) stopRecording()
  }, 200)
}

function systemError(e: unknown): string {
  const code = (e as SpeechError)?.code
  const message = e instanceof Error ? e.message : ''
  // 安卓：本 App 有权限，但系统识别服务（小爱 / Google 等）自己没有麦克风权限
  if (code === 'permission' && message.includes('recognizer')) {
    const pkg = /\(([^)]+)\)/.exec(message)?.[1] ?? ''
    return te(
      'yaya.speech.asr.service_denied',
      { service: pkg ? ` (${pkg}) ` : '' },
      '系统语音识别服务{service}没有麦克风权限：到系统设置 → 应用里给它打开麦克风，或换一个识别引擎'
    )
  }
  if (code === 'permission') return t('yaya.speech.asr.denied', '没有麦克风权限')
  if (code === 'unsupported')
    return t(
      'yaya.speech.asr.no_system',
      '当前环境没有系统语音识别：设置 → YAYA → 插件 → 语音，换一个识别引擎'
    )
  if (code === 'network')
    return t('yaya.speech.asr.network', '连不上语音识别服务（浏览器的在线识别要能访问 Google）')
  if (code === 'busy') return t('yaya.speech.asr.busy', '语音识别正忙，稍后再试')
  return e instanceof Error ? e.message : String(e)
}

/** 系统语音识别：边说边出字，说完（或点 ✓）拿最终结果 */
async function startSystem(): Promise<void> {
  state.value = 'starting'
  partial.value = ''
  discard = false
  const support = await systemSpeechReady()
  if (!support.asr) {
    fail(systemError({ code: 'unsupported' }))
    return
  }
  const language = String(pluginConfigValues('speech').asr_language ?? '').trim()
  // 识别服务连上（麦克风真正开始收音）之前一直显示「正在连接」：
  // 提前显示「正在听」的话，用户开口的头几个字会在建连期间丢掉
  const t0 = performance.now()
  const ready = (): void => {
    if (rec !== r || state.value !== 'starting') return
    console.warn(`[asr] system ready in ${Math.round(performance.now() - t0)}ms`)
    state.value = 'recording'
    startTimer()
  }
  const r = recognize({
    lang: language && language !== 'auto' ? language : undefined,
    onReady: () => ready(),
    onPartial: (text) => {
      if (rec !== r) return
      // 个别引擎不报 ready：出字了肯定已经在听
      ready()
      partial.value = text
    },
    onLevel: (level) => {
      if (rec === r) levels.value = [...levels.value.slice(1), level]
    }
  })
  rec = r
  try {
    const text = await r.result
    if (rec !== r) return
    rec = null
    cleanup()
    if (!discard) insert(text)
    state.value = 'idle'
  } catch (e) {
    if (rec !== r) return
    rec = null
    fail(systemError(e))
  }
}

async function start(): Promise<void> {
  if (state.value === 'recording' || state.value === 'starting') return
  error.value = ''
  if (engine.value === 'system') return startSystem()
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    fail(
      window.isSecureContext
        ? t('yaya.speech.asr.unsupported', '当前环境不支持录音')
        : t(
            'yaya.speech.asr.insecure',
            '浏览器只在 https 或 localhost 下允许使用麦克风：请用安全地址打开网页版'
          )
    )
    return
  }
  state.value = 'starting'
  const t0 = performance.now()
  try {
    // 有预热的流直接用（面板打开时已开麦）：起步只剩 MediaRecorder 起动，近乎零等待
    if (warmStream) {
      stream = warmStream
      warmStream = null
      if (releaseTimer) {
        clearTimeout(releaseTimer)
        releaseTimer = null
      }
    } else {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true }
      })
    }
  } catch (e) {
    const name = e instanceof DOMException ? e.name : ''
    fail(
      name === 'NotAllowedError'
        ? t('yaya.speech.asr.denied', '没有麦克风权限')
        : name === 'NotFoundError'
          ? t('yaya.speech.asr.no_mic', '没有找到麦克风')
          : String(e)
    )
    return
  }
  const mime = pickMime()
  try {
    recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
  } catch (e) {
    fail(String(e))
    return
  }
  parts = []
  discard = false
  recorder.ondataavailable = (e) => {
    if (e.data.size) parts.push(e.data)
  }
  recorder.onstop = () => void finishRecording(recorder?.mimeType || mime || 'audio/webm')
  const r = recorder
  // 录音机真正开始（onstart）才算在听；耗时打进宿主日志（[asr]），真机排查开麦延迟用
  r.onstart = () => {
    if (recorder !== r || state.value !== 'starting') return
    console.warn(`[asr] mic open in ${Math.round(performance.now() - t0)}ms`)
    state.value = 'recording'
    startTimer()
  }
  r.start(250)
  startMeter(stream)
}

function startMeter(s: MediaStream): void {
  try {
    audioCtx = new AudioContext()
    analyser = audioCtx.createAnalyser()
    analyser.fftSize = 256
    audioCtx.createMediaStreamSource(s).connect(analyser)
    const buf = new Uint8Array(analyser.frequencyBinCount)
    const tick = (): void => {
      if (!analyser) return
      analyser.getByteTimeDomainData(buf)
      let peak = 0
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128) / 128)
      levels.value = [...levels.value.slice(1), Math.min(1, peak * 2.2)]
      frame = requestAnimationFrame(tick)
    }
    tick()
  } catch {
    /* 电平条只是装饰：失败不影响录音 */
  }
}

function stopRecording(): void {
  if (rec) {
    // 系统识别：停止收音，等最终结果
    state.value = 'transcribing'
    if (timer) clearInterval(timer)
    timer = null
    rec.stop()
    return
  }
  if (recorder && recorder.state !== 'inactive') recorder.stop()
}

function cancel(): void {
  discard = true
  if (rec) {
    const r = rec
    rec = null
    r.cancel()
    cleanup()
  } else if (recorder && recorder.state !== 'inactive') recorder.stop()
  else cleanup()
  state.value = 'idle'
}

function cleanup(): void {
  if (timer) clearInterval(timer)
  timer = null
  cancelAnimationFrame(frame)
  analyser = null
  void audioCtx?.close().catch(() => {})
  audioCtx = null
  for (const track of stream?.getTracks() ?? []) track.stop()
  stream = null
  levels.value = Array(16).fill(0)
  partial.value = ''
}

async function finishRecording(mime: string): Promise<void> {
  const blob = new Blob(parts, { type: mime })
  parts = []
  recorder = null
  cleanup()
  if (discard) {
    state.value = 'idle'
    return
  }
  if (!blob.size) {
    fail(t('yaya.speech.err_no_audio', '没有录到声音'))
    return
  }
  state.value = 'transcribing'
  try {
    let audio = blob
    let type = mime.split(';')[0]
    // MiMo / Gemini 不认 webm / ogg：转成 16k 单声道 WAV
    if (asrWantsWav(engine.value) && type !== 'audio/wav') {
      audio = await toWav16k(blob)
      type = 'audio/wav'
    }
    const b64 = await blobToBase64(audio)
    const res = (await window.cockpit.command('yaya.speech-transcribe', {
      audio: b64,
      mime: type
    })) as { text?: string }
    if (state.value !== 'transcribing') return
    insert((res.text ?? '').trim())
    state.value = 'idle'
  } catch (e) {
    if (state.value === 'transcribing') fail(e instanceof Error ? e.message : String(e))
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const s = String(reader.result ?? '')
      resolve(s.slice(s.indexOf(',') + 1))
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

/** 识别结果插到光标处（前后按需补空格，中文不补） */
function insert(text: string): void {
  if (!text) return
  const draft = context.value.draft.value
  const { start, end } = context.value.selection()
  const before = draft.slice(0, start)
  const after = draft.slice(end)
  const ascii = /[A-Za-z0-9]$/
  const lead = before && ascii.test(before) && /^[A-Za-z0-9]/.test(text) ? ' ' : ''
  const trail = after && /^[A-Za-z0-9]/.test(after) && ascii.test(text) ? ' ' : ''
  context.value.replaceRange(start, end, lead + text + trail)
}

function toggle(): void {
  if (state.value === 'recording') stopRecording()
  else void start()
}

onMounted(() => {
  disposeAction = context.value.addAction({
    id: 'asr',
    icon: 'mdi-microphone-outline',
    label: t('yaya.speech.asr.action', '语音输入'),
    description: t('yaya.speech.asr.action_desc', '录音并转成文字，插到光标处'),
    order: 10,
    active: () => state.value === 'recording',
    disabled: () => state.value === 'transcribing' || state.value === 'starting',
    // 按下那一刻再确认一次预热（面板外的未来入口也覆盖）
    prepare: () => void prewarmMic(),
    run: toggle
  })
  // 切换会话 / 发送后宿主会 reset：正在录的直接丢掉
  disposeHooks = context.value.register({
    reset: () => {
      if (state.value === 'recording' || state.value === 'starting') cancel()
      if (state.value === 'error') state.value = 'idle'
    },
    // 面板打开 = 麦克风提前热身；关掉留 1.5s（点完 tile 的 run 还来得及取用），没人用就释放
    onPanelOpen: (open) => {
      panelOpen = open
      if (open) {
        if (releaseTimer) {
          clearTimeout(releaseTimer)
          releaseTimer = null
        }
        void prewarmMic()
      } else if (warmStream) {
        releaseTimer = setTimeout(releaseWarm, 1500)
      }
    }
  })
})

onBeforeUnmount(() => {
  discard = true
  rec?.cancel()
  rec = null
  if (recorder && recorder.state !== 'inactive') recorder.stop()
  releaseWarm()
  cleanup()
  disposeAction?.()
  disposeHooks?.()
})
</script>

<template>
  <div v-if="state !== 'idle'" class="asr-row" :class="`is-${state}`" role="status">
    <template v-if="state === 'starting'">
      <v-icon icon="mdi-loading" size="16" color="primary" class="asr-spin flex-shrink-0" />
      <span class="asr-hint asr-connecting">{{
        engine === 'system'
          ? t('yaya.speech.asr.connecting', '正在连接，稍等再开口…')
          : t('yaya.speech.asr.opening_mic', '正在打开麦克风…')
      }}</span>
      <div class="flex-grow-1" />
      <KitButton
        icon-only
        size="sm"
        variant="ghost"
        icon="mdi-close"
        :title="t('yaya.speech.asr.cancel', '取消录音')"
        :aria-label="t('yaya.speech.asr.cancel', '取消录音')"
        @pointerdown.prevent
        @click="cancel"
      />
    </template>
    <template v-else-if="state === 'recording'">
      <span class="asr-dot" aria-hidden="true" />
      <div class="asr-levels" aria-hidden="true">
        <span
          v-for="(l, i) in levels"
          :key="i"
          :style="{ transform: `scaleY(${0.15 + l * 0.85})` }"
        />
      </div>
      <span class="asr-time">{{ timeText }}</span>
      <span v-if="partial" class="asr-partial" :title="partial">{{ partialTail }}</span>
      <span v-else class="asr-hint asr-listening text-medium-emphasis">{{
        t('yaya.speech.asr.listening', '正在听…')
      }}</span>
      <div class="flex-grow-1" />
      <KitButton
        icon-only
        size="sm"
        variant="ghost"
        icon="mdi-close"
        :title="t('yaya.speech.asr.cancel', '取消录音')"
        :aria-label="t('yaya.speech.asr.cancel', '取消录音')"
        @pointerdown.prevent
        @click="cancel"
      />
      <!-- 主操作比取消大一档：防误点叉，margin-left 见 .asr-done -->
      <KitButton
        icon-only
        size="sm"
        variant="tonal"
        icon="mdi-check"
        class="asr-done"
        :title="t('yaya.speech.asr.done', '结束并识别')"
        :aria-label="t('yaya.speech.asr.done', '结束并识别')"
        @pointerdown.prevent
        @click="stopRecording"
      />
    </template>
    <template v-else-if="state === 'transcribing'">
      <v-icon icon="mdi-loading" size="18" color="primary" class="asr-spin" />
      <span class="asr-hint">{{ t('yaya.speech.asr.transcribing', '正在识别…') }}</span>
    </template>
    <template v-else>
      <v-icon icon="mdi-microphone-off" size="18" color="error" class="flex-shrink-0" />
      <span class="asr-error text-error" :title="error">{{ error }}</span>
      <div class="flex-grow-1" />
      <KitButton
        icon-only
        size="sm"
        variant="ghost"
        icon="mdi-close"
        :title="t('yaya.cancel', '取消')"
        :aria-label="t('yaya.cancel', '取消')"
        @pointerdown.prevent
        @click="state = 'idle'"
      />
    </template>
  </div>
</template>

<style scoped>
.asr-spin {
  animation: asr-spin 0.9s linear infinite;
}
@keyframes asr-spin {
  to {
    transform: rotate(360deg);
  }
}
.asr-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  margin: -2px 0 8px;
  padding: 2px 0 6px 4px;
  border-bottom: 1px solid rgba(var(--v-theme-primary), 0.2);
}
.asr-row.is-error {
  border-bottom-color: rgba(var(--v-theme-error), 0.3);
}
/* 结束按钮（✓）：比取消（✕，20px）整体大 10% = 盒子 22px + 字形 scale(1.1)，
   并与 ✕ 拉开到 18px（行 gap 10 + 这里 8）——手指不容易点错叉。 */
.asr-done {
  width: 22px !important;
  height: 22px !important;
  margin-left: 8px;
}
.asr-done :deep(.v-icon) {
  transform: scale(1.1);
}
.asr-dot {
  width: 10px;
  height: 10px;
  flex-shrink: 0;
  border-radius: 50%;
  background: rgb(var(--v-theme-error));
  animation: asr-pulse 1.2s ease-in-out infinite;
}
@keyframes asr-pulse {
  50% {
    opacity: 0.35;
  }
}
@media (prefers-reduced-motion: reduce) {
  .asr-dot {
    animation: none;
  }
}
.asr-levels {
  display: flex;
  align-items: center;
  gap: 2px;
  height: 22px;
  flex-shrink: 0;
}
.asr-levels span {
  width: 3px;
  height: 100%;
  border-radius: 2px;
  background: rgb(var(--v-theme-primary));
  transform-origin: center;
  transition: transform 0.08s linear;
}
.asr-time {
  font-variant-numeric: tabular-nums;
  font-size: 0.875rem;
  font-weight: 500;
}
.asr-hint {
  font-size: 0.8125rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
.asr-partial {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 0.875rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.asr-error {
  font-size: 0.8125rem;
  min-width: 0;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
@media (max-width: 720px) {
  .asr-listening {
    display: none;
  }
}
</style>
