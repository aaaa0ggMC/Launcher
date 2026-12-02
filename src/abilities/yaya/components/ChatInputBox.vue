<script setup lang="ts">
import {
  computed,
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowReactive,
  toRef,
  watch
} from 'vue'
import { KitButton, KitTextField, useKitSurface } from '@ui/kit'
import { useI18n } from '../../../main/ui/i18n'
import { fields as searchFields, filterByQuery } from '../../../main/ui/composables/search'
import type { MessageAttachment, ReasoningEffort, SearchMode, WorkflowInfo } from '../types'
import ImagePreviewDialog from './ImagePreviewDialog.vue'
import { assetUrl } from './asset-url'
import { ensurePluginMap, inputExtensions } from './plugin-ui-registry'
import {
  matchInputTrigger,
  type InputMenuAction,
  type PluginInputContext,
  type PluginInputHooks
} from './plugin-input'
import InputPlusPanel from './InputPlusPanel.vue'
import { bottomPanelEl } from './bottom-panel'

const props = defineProps<{
  isRunning: boolean
  sessionId: string
  assistantName: string
  /** 新对话草稿还没有会话时，添加附件前先创建会话 */
  ensureSession: () => Promise<string>
  workflows: WorkflowInfo[]
  /** 正在编辑一条已发送的消息（内容已载入输入框，发送 = 从它的父节点开新分支） */
  editing?: boolean
  /** 当前模型有自带联网搜索（有才显示搜索切换） */
  builtinSearchAvailable?: boolean
}>()

const emit = defineEmits<{
  (e: 'send', prompt: string, attachments: MessageAttachment[], mentions: string[]): void
  (e: 'abort'): void
  (e: 'cancelEdit'): void
}>()

/** 草稿由父组件持有（空状态的建议会往里填） */
const draft = defineModel<string>({ default: '' })
/** 当前会话使用的工作流 */
const workflowId = defineModel<string>('workflowId', { default: 'agent' })
/** 当前会话的思考强度 */
const reasoning = defineModel<ReasoningEffort>('reasoning', { default: 'default' })
const REASONING_OPTIONS: { value: ReasoningEffort; icon: string }[] = [
  { value: 'default', icon: 'mdi-brain' },
  { value: 'off', icon: 'mdi-lightning-bolt-outline' },
  { value: 'low', icon: 'mdi-signal-cellular-1' },
  { value: 'medium', icon: 'mdi-signal-cellular-2' },
  { value: 'high', icon: 'mdi-signal-cellular-3' }
]
const reasoningLabel = (v: ReasoningEffort): string =>
  ({
    default: t('yaya.reasoning.default', '默认思考'),
    off: t('yaya.reasoning.off', '不思考'),
    low: t('yaya.reasoning.low', '浅思考'),
    medium: t('yaya.reasoning.medium', '中等思考'),
    high: t('yaya.reasoning.high', '深度思考')
  })[v]
const reasoningIcon = computed(
  () => REASONING_OPTIONS.find((o) => o.value === reasoning.value)?.icon ?? 'mdi-brain'
)

/** 联网搜索用哪个：GenericSearch 插件 / 模型自带（见 services/search-mode.ts） */
const searchMode = defineModel<SearchMode>('searchMode', { default: 'generic' })
const SEARCH_OPTIONS: { value: SearchMode; icon: string }[] = [
  { value: 'generic', icon: 'mdi-magnify' },
  { value: 'builtin', icon: 'mdi-web' }
]
const searchLabel = (v: SearchMode): string =>
  v === 'builtin'
    ? t('yaya.search_mode.builtin', '模型内置搜索')
    : t('yaya.search_mode.generic', '插件搜索')
const searchHint = (v: SearchMode): string =>
  v === 'builtin'
    ? t(
        'yaya.search_mode.builtin_hint',
        '服务商替模型搜索（如 Gemini Google 搜索），回答下方附来源'
      )
    : t('yaya.search_mode.generic_hint', 'GenericSearch：用网页搜索插件里配置的引擎，作为工具调用')

/** 展开态（大编辑区，盖住消息区下半部分）由父组件定位 */
const expanded = defineModel<boolean>('expanded', { default: false })

const lang = inject('cockpit:lang', ref('zh'))
const { t, te } = useI18n(lang)

const attachments = ref<MessageAttachment[]>([])
const previews = ref<Record<string, string>>({})
const importing = ref(false)
const attachError = ref('')
const textareaEl = ref<HTMLTextAreaElement | null>(null)
useKitSurface()

function syncTextareaHeight(): void {
  const el = textareaEl.value
  if (!el) return
  if (expanded.value) {
    el.style.height = ''
    return
  }
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 148)}px`
}
watch([draft, expanded], () => void nextTick(syncTextareaHeight))
onMounted(() => void nextTick(syncTextareaHeight))

/** 触屏：回车换行，靠发送按钮发送（手机输入法回车发送很容易误触） */
const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

const canSend = computed(
  () =>
    // 运行中也能发：= 打断当前运行（已生成的内容和已执行的工具结果都保留）+ 以这条消息继续
    !importing.value &&
    (!!draft.value.trim() ||
      attachments.value.length > 0 ||
      [...inputHooks.values()].some((hooks) => hooks.hasContent?.()))
)

// Extensions register per composer instance; disabling a plugin unmounts and unregisters it.
const inputHooks = shallowReactive(new Map<symbol, PluginInputHooks>())
const toolbarTarget = ref<HTMLElement | null>(null)
ensurePluginMap()

// ---- 「+」面板：宿主自带「文件」，其余由插件 addAction 注入（Rikkahub 式，输入框不被按钮挤爆） ----
const extraActions = shallowReactive(new Map<symbol, InputMenuAction>())
const plusOpen = ref(false)
/** 窄屏 / 触屏用底部弹层，桌面用输入框上方的弹出菜单 */
const narrowMq = typeof matchMedia === 'function' ? matchMedia('(max-width: 720px)') : null
const narrow = ref(narrowMq?.matches ?? false)
const onNarrowChange = (e: MediaQueryListEvent): void => {
  narrow.value = e.matches
}
narrowMq?.addEventListener('change', onNarrowChange)
onBeforeUnmount(() => narrowMq?.removeEventListener('change', onNarrowChange))
const sheetMode = computed(() => coarse || narrow.value)

// ---- 底部弹层：全局下滑收起 ----
// 面板上任意位置（含按钮 / 列表项）和面板外的遮罩上，按住往下划都能收起：
// 面板内阈值 72px、遮罩上 40px（外面没有内容要保留，随手一划就收）；甩得快
// （≥0.5px/ms）时 32px 就收——手指一甩本来就没多长距离，别只认死距离。
// 监听挂在 document 上（捕获阶段）——弹层 teleport 到 body，scoped 样式和
// 组件内 @pointer 都盖不到遮罩；拖拽判定成立后吞掉随后补发的 click，
// 不然在按钮上起手会把按钮也点一下。
const sheetCardEl = ref<HTMLElement | null>(null)
const sheetDragY = ref(0)
const sheetDragging = ref(false)
let sheetStartY = 0
let sheetStartT = 0
let sheetPointerId: number | null = null
let sheetDecided = false
let sheetInside = false
let sheetJustDragged = false

/** 模板 ref 挂在原生元素上 */
function sheetCardNode(): HTMLElement | null {
  return sheetCardEl.value
}

function onSheetDocDown(e: PointerEvent): void {
  if (e.pointerType === 'mouse') return
  sheetJustDragged = false
  sheetInside = !!sheetCardNode()?.contains(e.target as Node)
  sheetStartY = e.clientY
  sheetStartT = e.timeStamp
  sheetPointerId = e.pointerId
  sheetDecided = false
}

function onSheetDocMove(e: PointerEvent): void {
  if (sheetPointerId !== e.pointerId) return
  const dy = e.clientY - sheetStartY
  if (!sheetDecided) {
    if (dy < 8) return // 向下且超过 8px 才算拖拽（避免把手抖当滑动）
    sheetDecided = true
    sheetDragging.value = true
  }
  sheetDragY.value = Math.max(0, dy)
}

function onSheetDocUp(e: PointerEvent): void {
  if (sheetPointerId !== e.pointerId) return
  const dy = sheetDragY.value
  const dragged = sheetDecided
  const dt = Math.max(1, e.timeStamp - sheetStartT)
  sheetPointerId = null
  sheetDecided = false
  const threshold = sheetInside ? 72 : 40
  if (dragged && (dy > threshold || (dy >= 32 && dy / dt >= 0.5))) {
    sheetJustDragged = true
    plusOpen.value = false
    // 收起时保持拖拽位置直接离场（is-dragging 仍生效 = 无过渡）：
    // 这里若把位移归零，面板会先回弹上去、再播往下的离场动画，快速一甩就是
    // 一上一下地抽搐。拖拽状态留到下次打开时复位（见下面的 watch）。
    return
  }
  sheetDragging.value = false
  sheetDragY.value = 0
}

/** 拖拽收起后吞掉抬手时浏览器补发的 click（点不到面板里的按钮） */
function onSheetDocClick(e: MouseEvent): void {
  if (!sheetJustDragged) return
  sheetJustDragged = false
  e.preventDefault()
  e.stopPropagation()
}

function bindSheetGestures(): void {
  document.addEventListener('pointerdown', onSheetDocDown, true)
  document.addEventListener('pointermove', onSheetDocMove, true)
  document.addEventListener('pointerup', onSheetDocUp, true)
  document.addEventListener('pointercancel', onSheetDocUp, true)
  document.addEventListener('click', onSheetDocClick, true)
}

function unbindSheetGestures(): void {
  document.removeEventListener('pointerdown', onSheetDocDown, true)
  document.removeEventListener('pointermove', onSheetDocMove, true)
  document.removeEventListener('pointerup', onSheetDocUp, true)
  document.removeEventListener('pointercancel', onSheetDocUp, true)
  document.removeEventListener('click', onSheetDocClick, true)
}

let sheetUnbindTimer: ReturnType<typeof setTimeout> | null = null
watch(plusOpen, (open) => {
  if (sheetUnbindTimer) {
    clearTimeout(sheetUnbindTimer)
    sheetUnbindTimer = null
  }
  if (open) {
    // 上次收起时保留了拖拽位移（让它直接离场不回弹），这里在渲染前归零
    sheetDragY.value = 0
    sheetDragging.value = false
    void nextTick(bindSheetGestures)
    return
  }
  // 关闭后短暂保留监听：抬手与 click 之间还有一个事件任务，立刻解绑会漏拦
  sheetUnbindTimer = setTimeout(unbindSheetGestures, 400)
})
onBeforeUnmount(() => {
  if (sheetUnbindTimer) clearTimeout(sheetUnbindTimer)
  unbindSheetGestures()
})
// 底部面板区随组件卸载：清掉模块级挂载点，别让面板 Teleport 到已脱离文档的节点
onBeforeUnmount(() => {
  bottomPanelEl.value = null
})

const plusActions = computed<InputMenuAction[]>(() => {
  const builtin: InputMenuAction = {
    id: 'host.attach',
    icon: 'mdi-paperclip',
    label: t('yaya.input.attach_short', '文件'),
    description: t('yaya.input.attach', '添加附件'),
    order: 0,
    disabled: () => importing.value,
    run: attach
  }
  return [builtin, ...extraActions.values()]
    .map((a, i) => ({ a, i }))
    .sort((x, y) => (x.a.order ?? 100) - (y.a.order ?? 100) || x.i - y.i)
    .map((x) => x.a)
})

function runPlusAction(action: InputMenuAction): void {
  if (action.disabled?.()) return
  if (!action.keepOpen) plusOpen.value = false
  void Promise.resolve()
    .then(() => action.run())
    .catch((e: unknown) => {
      attachError.value = e instanceof Error ? e.message : String(e)
    })
}

function nativeTextarea(): HTMLTextAreaElement | null {
  return textareaEl.value
}

const inputContext: PluginInputContext = {
  draft,
  sessionId: toRef(props, 'sessionId'),
  toolbarTarget,
  addAction: (action) => {
    const key = Symbol('input-action')
    extraActions.set(key, action)
    return () => {
      extraActions.delete(key)
    }
  },
  focus: () => textareaEl.value?.focus(),
  selection: () => {
    const el = nativeTextarea()
    return {
      start: el?.selectionStart ?? draft.value.length,
      end: el?.selectionEnd ?? draft.value.length
    }
  },
  replaceRange: (start, end, text, opts) => {
    draft.value = draft.value.slice(0, start) + text + draft.value.slice(end)
    void nextTick(() => {
      const el = nativeTextarea()
      if (!el) return
      if (opts?.refocus !== false) el.focus()
      // 焦点之外也推进选区：不回焦的场景（表情连选）下次插入接着排
      el.setSelectionRange(start + text.length, start + text.length)
    })
  },
  register: (hooks) => {
    const key = Symbol('input-extension')
    inputHooks.set(key, hooks)
    return () => {
      inputHooks.delete(key)
    }
  }
}

function onInput(): void {
  syncTextareaHeight()
  void nextTick(notifyInput)
}

function notifyInput(): void {
  const selection = inputContext.selection()
  const caret = selection.start
  for (const hooks of inputHooks.values())
    hooks.onTrigger?.(
      selection.start === selection.end
        ? matchInputTrigger(draft.value, caret, hooks.triggers ?? [])
        : null
    )
}

function resetExtensions(): void {
  for (const hooks of inputHooks.values()) hooks.reset?.()
}
watch(() => props.sessionId, resetExtensions)
onBeforeUnmount(resetExtensions)

function onKeyDown(e: KeyboardEvent): void {
  if (e.isComposing || e.keyCode === 229) return
  for (const hooks of inputHooks.values()) {
    if (hooks.onKeyDown?.(e)) return
  }
  if (e.key === 'Escape' && expanded.value) {
    expanded.value = false
    return
  }
  if (e.key === 'Escape' && props.editing) {
    emit('cancelEdit')
    return
  }
  if (e.key !== 'Enter' || e.isComposing || coarse) return
  // 展开态写长文：Enter 换行，Ctrl/⌘+Enter 发送；收起态：Enter 发送，Shift+Enter 换行
  if (expanded.value ? !(e.ctrlKey || e.metaKey) : e.shiftKey) return
  e.preventDefault()
  send()
}

/** 多行 / 较长时才显示展开按钮（展开态总是显示收起） */
const canExpand = computed(
  () => expanded.value || draft.value.includes('\n') || draft.value.length > 80
)
/**
 * 输入框旁的按钮：按下时不抢走输入框焦点。否则手机上一按下键盘就开始收起、页面跟着重排，
 * 按钮在手指下面移走，抬起时落空（看起来按下了却没反应）。pointerdown 取消默认动作只阻止
 * 兼容鼠标事件（焦点转移），click 照常触发。
 */
function keepFocus(e: PointerEvent): void {
  const a = document.activeElement
  if (a instanceof HTMLTextAreaElement || a instanceof HTMLInputElement) e.preventDefault()
}

function toggleExpanded(): void {
  expanded.value = !expanded.value
  textareaEl.value?.focus()
}

const currentWorkflow = computed(
  () => props.workflows.find((w) => w.id === workflowId.value) ?? props.workflows[0]
)

// 工作流菜单：插件越装越多，带搜索 + 限高滚动
const wfOpen = ref(false)
const wfQuery = ref('')
/** 思考强度 / 联网搜索菜单：受控以便同样参与「关掉回焦输入框」（见 onOverlay） */
const reasonOpen = ref(false)
const searchOpen = ref(false)

function togglePicker(which: 'plus' | 'wf' | 'reason' | 'search'): void {
  const nextPlus = which === 'plus' ? !plusOpen.value : false
  const nextWf = which === 'wf' ? !wfOpen.value : false
  const nextReason = which === 'reason' ? !reasonOpen.value : false
  const nextSearch = which === 'search' ? !searchOpen.value : false
  plusOpen.value = nextPlus
  wfOpen.value = nextWf
  reasonOpen.value = nextReason
  searchOpen.value = nextSearch
}

function closeAllMenus(): void {
  if (!sheetMode.value) plusOpen.value = false
  wfOpen.value = false
  reasonOpen.value = false
  searchOpen.value = false
}

function onPickerDocDown(e: PointerEvent): void {
  if (!plusOpen.value && !wfOpen.value && !reasonOpen.value && !searchOpen.value) return
  const target = e.target as HTMLElement | null
  if (!target?.closest('.picker-wrap')) closeAllMenus()
}

function onPickerEsc(e: KeyboardEvent): void {
  if (e.key !== 'Escape') return
  if (
    wfOpen.value ||
    reasonOpen.value ||
    searchOpen.value ||
    (!sheetMode.value && plusOpen.value)
  ) {
    closeAllMenus()
  } else if (sheetMode.value && plusOpen.value) {
    plusOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', onPickerDocDown)
  window.addEventListener('keydown', onPickerEsc)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPickerDocDown)
  window.removeEventListener('keydown', onPickerEsc)
})
// 触屏上自动聚焦会顶出键盘，只在鼠标设备上自动聚焦
const finePointer = typeof matchMedia !== 'undefined' && matchMedia('(pointer: fine)').matches
const filteredWorkflows = computed(() =>
  wfQuery.value?.trim()
    ? filterByQuery(props.workflows, wfQuery.value, (w) =>
        searchFields(w.label, w.pluginLabel ?? '', w.description, {
          text: w.id.toLowerCase(),
          weight: 1
        })
      )
    : props.workflows
)
watch(wfOpen, (open) => {
  if (!open) wfQuery.value = ''
})
function pickWorkflow(id: string): void {
  workflowId.value = id
  wfOpen.value = false
}
function pickReasoning(val: ReasoningEffort): void {
  reasoning.value = val
  reasonOpen.value = false
}
function pickSearch(val: SearchMode): void {
  searchMode.value = val
  searchOpen.value = false
}
function pickFirstWorkflow(): void {
  const first = filteredWorkflows.value[0]
  if (first) pickWorkflow(first.id)
}

/**
 * 浮层（「+」面板 / 工作流 / 思考 / 搜索菜单）开关时保住输入焦点：
 * 打开时输入框有焦点就记下，关掉时把焦点还回去——遮罩 / 面板外的点按会把焦点甩到 body，
 * 手机上键盘一收、输入框就降下去（底部这些都算「在输入」，不该把键盘挤掉）。
 * 打开时键盘本来就收着的话，关掉也不自动弹键盘。
 *
 * 底部弹层（「+」的 sheet 模式）内部是 VDialog：afterEnter 把焦点吸到弹层内容，IME 当场
 * 收起、随后回焦又弹回——真机录屏里就是键盘「一闪」（轮询回焦慢一步，空窗 ~125ms）。
 * 改为监听 focusin **同步**拽回：抢焦与回焦在同一个事件循环里完成，系统来不及收键盘。
 * plusOpen 已关就不动手——表情等后续对话框正常接管焦点（runPlusAction 先关面板再 run）。
 */
let refocusOnClose = false
function keepSheetInputFocus(e: FocusEvent): void {
  if (!plusOpen.value || !refocusOnClose) return
  const t = e.target
  if (t instanceof HTMLTextAreaElement || t instanceof HTMLInputElement) return
  textareaEl.value?.focus()
}
function onOverlay(open: boolean, sheet = false): void {
  if (open) {
    refocusOnClose = document.activeElement === nativeTextarea()
    if (refocusOnClose && sheet && sheetMode.value)
      document.addEventListener('focusin', keepSheetInputFocus, true)
    return
  }
  document.removeEventListener('focusin', keepSheetInputFocus, true)
  if (refocusOnClose) {
    refocusOnClose = false
    textareaEl.value?.focus()
  }
}
watch(plusOpen, (o) => {
  onOverlay(o, true)
  // 输入框 SDK：面板开合钩子（语音插件据此预热麦克风等）
  for (const hooks of inputHooks.values()) hooks.onPanelOpen?.(o)
})
watch(wfOpen, onOverlay)
watch(reasonOpen, onOverlay)
watch(searchOpen, onOverlay)
onBeforeUnmount(() => document.removeEventListener('focusin', keepSheetInputFocus, true))

function send(): void {
  if (!canSend.value) return
  emit('send', draft.value.trim(), JSON.parse(JSON.stringify(attachments.value)), [
    ...new Set([...inputHooks.values()].flatMap((hooks) => hooks.collect?.().mentions ?? []))
  ])
  draft.value = ''
  resetExtensions()
  expanded.value = false
  attachments.value = []
  previews.value = {}
}

function remove(id: string): void {
  attachments.value = attachments.value.filter((a) => a.id !== id)
}

function formatSize(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

/** 粘贴 / 拖放进来的单个文件上限（与主进程 yaya.asset-import-data 一致） */
const MAX_PASTED_BYTES = 20 * 1024 * 1024

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

function baseName(p: string): string {
  return p.split(/[\\/]/).pop() || p
}

/** 图片附件（已有预览）显示成缩略图；其余（含预览失败的图片）显示文件 chip */
const imageAttachments = computed(() =>
  attachments.value.filter((a) => a.mimeType.startsWith('image/') && !!previews.value[a.id])
)
const fileAttachments = computed(() =>
  attachments.value.filter((a) => !imageAttachments.value.includes(a))
)
const previewImages = computed(() =>
  imageAttachments.value.map((a) => ({ src: previews.value[a.id], name: a.name }))
)

async function attach(): Promise<void> {
  attachError.value = ''
  const paths = await window.cockpit.pickFiles({ title: t('yaya.input.pick_title', '选择附件') })
  await importPaths(paths)
}

async function importPaths(paths: string[] | null | undefined): Promise<void> {
  // 取消选择：各宿主约定返回 []，这里再兜一次底（旧版宿主 / 原生壳可能给 null）
  if (!Array.isArray(paths) || !paths.length) return
  importing.value = true
  try {
    const session = await props.ensureSession()
    for (const p of paths) {
      try {
        const att = (await window.cockpit.command('yaya.asset-import', {
          session,
          path: p
        })) as MessageAttachment
        await addAttachment(att)
      } catch (e) {
        attachError.value = te(
          'yaya.input.attach_file_failed',
          { name: baseName(p), error: errText(e) },
          '添加「{name}」失败：{error}'
        )
      }
    }
  } catch (e) {
    attachError.value = te(
      'yaya.input.attach_failed',
      { error: errText(e) },
      '添加附件失败：{error}'
    )
  } finally {
    importing.value = false
    textareaEl.value?.focus()
  }
}

/** 粘贴 / 拖放的文件：读成 base64 走 yaya.asset-import-data，逐个导入、互不影响 */
async function importDataFiles(files: File[]): Promise<void> {
  if (!files.length) return
  const tooBig = files.find((f) => f.size > MAX_PASTED_BYTES)
  if (tooBig) {
    attachError.value = te(
      'yaya.input.attach_too_large',
      { name: tooBig.name },
      '「{name}」超过 20MB，无法作为附件'
    )
    return
  }
  importing.value = true
  attachError.value = ''
  try {
    const session = await props.ensureSession()
    for (const f of files) {
      try {
        const name = f.name || `pasted-${Date.now()}`
        const data = await readAsBase64(f)
        const att = (await window.cockpit.command('yaya.asset-import-data', {
          session,
          name,
          mime: f.type || 'application/octet-stream',
          data
        })) as MessageAttachment
        await addAttachment(att)
      } catch (e) {
        attachError.value = te(
          'yaya.input.attach_file_failed',
          { name: f.name, error: errText(e) },
          '添加「{name}」失败：{error}'
        )
      }
    }
  } catch (e) {
    attachError.value = te(
      'yaya.input.attach_failed',
      { error: errText(e) },
      '添加附件失败：{error}'
    )
  } finally {
    importing.value = false
    textareaEl.value?.focus()
  }
}

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const text = String(reader.result ?? '')
      const comma = text.indexOf(',')
      resolve(comma >= 0 ? text.slice(comma + 1) : text)
    }
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(file)
  })
}

/** 加入附件列表并拉预览图（图片） */
async function addAttachment(att: MessageAttachment): Promise<void> {
  if (attachments.value.some((a) => a.id === att.id)) return
  attachments.value.push(att)
  if (att.mimeType.startsWith('image/')) previews.value[att.id] = assetUrl(att.assetPath)
}

/** 粘贴：有图片文件时按附件导入，纯文本保持默认行为 */
async function onPaste(e: ClipboardEvent): Promise<void> {
  const dt = e.clipboardData
  if (!dt) return
  let files: File[] = []
  if (dt.files?.length) files = Array.from(dt.files)
  else {
    for (const item of Array.from(dt.items ?? [])) {
      if (item.kind !== 'file') continue
      const f = item.getAsFile()
      if (f) files.push(f)
    }
  }
  const images = files.filter((f) => f.type.startsWith('image/'))
  if (!images.length) return
  e.preventDefault()
  await importDataFiles(images)
}

function onDragOver(e: DragEvent): void {
  // 不 preventDefault 不会触发 drop
  e.preventDefault()
}

async function onDrop(e: DragEvent): Promise<void> {
  e.preventDefault()
  const files = Array.from(e.dataTransfer?.files ?? [])
  await importDataFiles(files)
}

const previewOpen = ref(false)
const previewIndex = ref(0)

function openPreview(id: string): void {
  const i = imageAttachments.value.findIndex((a) => a.id === id)
  if (i < 0) return
  previewIndex.value = i
  previewOpen.value = true
}

/** 安卓 App 分享进来的内容：文件（已在宿主上）变成附件，文字接在草稿后面 */
async function acceptShare(share: {
  paths?: string[]
  text?: string
  error?: string
}): Promise<void> {
  if (share.error)
    attachError.value = te(
      'yaya.input.share_failed',
      { error: share.error },
      '接收分享失败：{error}'
    )
  const text = share.text?.trim()
  if (text) draft.value = draft.value ? `${draft.value}\n${text}` : text
  if (share.paths?.length) await importPaths(share.paths)
}

// ---- 编辑已发送的消息 ----
/** 进入编辑前用户正在写的草稿：编辑结束（发送或取消）后放回去，不吃掉没发的字 */
let stash: { draft: string; attachments: MessageAttachment[] } | null = null

function loadForEdit(message: {
  text: string
  attachments: MessageAttachment[]
  mentions: { ref: string; label: string; kind: string }[]
}): void {
  if (!props.editing && !stash && (draft.value.trim() || attachments.value.length))
    stash = { draft: draft.value, attachments: attachments.value }
  draft.value = message.text
  attachments.value = message.attachments.map((a) => ({ ...a }))
  previews.value = {}
  for (const att of attachments.value) {
    if (att.mimeType.startsWith('image/')) previews.value[att.id] = assetUrl(att.assetPath)
  }
  attachError.value = ''
  for (const hooks of inputHooks.values()) {
    hooks.reset?.()
    hooks.restore?.({ mentions: message.mentions })
  }
  void nextTick(() => {
    syncTextareaHeight()
    textareaEl.value?.focus()
  })
}

watch(
  () => props.editing,
  (on, was) => {
    if (on || !was) return
    // 编辑结束：发送已清空输入框；取消时清掉载入的内容，再把编辑前的草稿放回
    const saved = stash
    stash = null
    draft.value = saved?.draft ?? ''
    attachments.value = saved?.attachments ?? []
    previews.value = {}
    for (const att of attachments.value) {
      if (att.mimeType.startsWith('image/')) previews.value[att.id] = assetUrl(att.assetPath)
    }
    resetExtensions()
  }
)
// 换会话：暂存的草稿属于旧会话（附件在旧会话的资产目录里），不带过去
watch(
  () => props.sessionId,
  () => (stash = null)
)

defineExpose({ focus: () => textareaEl.value?.focus(), acceptShare, loadForEdit })
</script>

<template>
  <div class="input-wrap" :class="{ 'is-expanded': expanded }">
    <div class="input-card kit-surface" @dragover.prevent="onDragOver" @drop.prevent="onDrop">
      <div v-if="editing" class="edit-banner" role="status">
        <v-icon icon="mdi-pencil-outline" size="18" class="text-primary flex-shrink-0" />
        <span class="edit-banner-text">
          {{ t('yaya.input.editing', '正在编辑消息，发送后会从这里开一个新分支') }}
        </span>
        <KitButton variant="ghost" size="sm" @pointerdown.prevent @click="emit('cancelEdit')">
          {{ t('yaya.cancel', '取消') }}
        </KitButton>
      </div>
      <component
        :is="extension.component"
        v-for="extension in inputExtensions"
        :key="extension.pluginId"
        :context="inputContext"
      />
      <div v-if="attachments.length || importing" class="att-row">
        <div v-for="att in imageAttachments" :key="att.id" class="att-img">
          <button
            type="button"
            class="att-thumb-btn"
            :title="`${t('yaya.input.image_preview_open', '查看大图')}: ${att.name}`"
            :aria-label="`${t('yaya.input.image_preview_open', '查看大图')}: ${att.name}`"
            @click="openPreview(att.id)"
          >
            <img
              v-if="previews[att.id]"
              :src="previews[att.id]"
              :alt="att.name"
              class="att-thumb"
            />
            <v-icon v-else icon="mdi-image-outline" size="24" class="att-thumb-missing" />
          </button>
          <button
            type="button"
            class="att-remove"
            :title="t('yaya.input.remove', '移除附件')"
            :aria-label="t('yaya.input.remove', '移除附件')"
            @click="remove(att.id)"
          >
            <v-icon icon="mdi-close" size="16" />
          </button>
        </div>
        <div v-for="att in fileAttachments" :key="att.id" class="att">
          <v-icon icon="mdi-file-outline" size="20" class="att-icon" />
          <div class="att-meta">
            <div class="att-name text-truncate" :title="att.name">{{ att.name }}</div>
            <div class="att-size text-medium-emphasis">{{ formatSize(att.size) }}</div>
          </div>
          <KitButton
            icon-only
            size="sm"
            variant="ghost"
            icon="mdi-close"
            :title="t('yaya.input.remove', '移除附件')"
            :aria-label="t('yaya.input.remove', '移除附件')"
            @click="remove(att.id)"
          />
        </div>
        <div v-if="importing" class="att">
          <v-icon icon="mdi-loading" size="18" class="input-spin" />
          <span class="text-medium-emphasis att-size">{{
            t('yaya.input.importing', '正在添加…')
          }}</span>
        </div>
      </div>

      <div class="text-wrap">
        <textarea
          ref="textareaEl"
          v-model="draft"
          :placeholder="te('yaya.input.placeholder', { name: assistantName }, '给 {name} 发消息')"
          :rows="expanded ? 12 : 1"
          class="input-textarea"
          @keydown="onKeyDown"
          @input="onInput"
          @click="onInput"
          @keyup="onInput"
          @paste="onPaste"
        />
        <KitButton
          v-if="canExpand"
          icon-only
          size="sm"
          variant="ghost"
          :icon="expanded ? 'mdi-arrow-collapse' : 'mdi-arrow-expand'"
          class="expand-btn"
          :title="expanded ? t('yaya.input.collapse', '收起') : t('yaya.input.expand', '展开编辑')"
          :aria-label="
            expanded ? t('yaya.input.collapse', '收起') : t('yaya.input.expand', '展开编辑')
          "
          @pointerdown="keepFocus"
          @click="toggleExpanded"
        />
      </div>

      <div class="input-tools">
        <!-- 「+」：附件与插件注入的动作（语音输入、点名…）都在这里 -->
        <div v-if="!sheetMode" class="picker-wrap">
          <KitButton
            icon-only
            size="sm"
            variant="ghost"
            icon="mdi-plus"
            class="plus-btn"
            :class="{ 'is-open': plusOpen }"
            :aria-expanded="plusOpen"
            :title="t('yaya.input.more', '更多：文件、语音输入、插件…')"
            :aria-label="t('yaya.input.more', '更多：文件、语音输入、插件…')"
            @pointerdown="keepFocus"
            @click="togglePicker('plus')"
          />
          <div v-if="plusOpen" class="picker-pop picker-pop--plus kit-popover">
            <InputPlusPanel :actions="plusActions" @run="runPlusAction" />
          </div>
        </div>
        <KitButton
          v-else
          icon-only
          size="sm"
          variant="ghost"
          icon="mdi-plus"
          class="plus-btn"
          :class="{ 'is-open': plusOpen }"
          :aria-expanded="plusOpen"
          :title="t('yaya.input.more', '更多：文件、语音输入、插件…')"
          :aria-label="t('yaya.input.more', '更多：文件、语音输入、插件…')"
          @pointerdown="keepFocus"
          @click="plusOpen = !plusOpen"
        />
        <Teleport to="body">
          <div v-if="sheetMode && plusOpen" class="plus-sheet-scrim" @click.self="plusOpen = false">
            <div
              ref="sheetCardEl"
              class="plus-sheet kit-popover"
              :class="{ 'is-dragging': sheetDragging }"
              :style="sheetDragY ? { transform: `translateY(${sheetDragY}px)` } : undefined"
            >
              <div class="plus-sheet-handle" aria-hidden="true" />
              <InputPlusPanel sheet :actions="plusActions" @run="runPlusAction" />
            </div>
          </div>
        </Teleport>
        <div ref="toolbarTarget" class="plugin-input-tools" />
        <div v-if="workflows.length > 1" class="picker-wrap">
          <button
            type="button"
            class="wf-pick"
            :aria-expanded="wfOpen"
            :title="t('yaya.input.workflow', '工作流')"
            :aria-label="`${t('yaya.input.workflow', '工作流')}: ${currentWorkflow?.label ?? ''}`"
            @pointerdown="keepFocus"
            @click="togglePicker('wf')"
          >
            <v-icon icon="mdi-source-branch" size="16" />
            <span class="wf-pick-label">{{ currentWorkflow?.label }}</span>
            <v-icon icon="mdi-chevron-up" size="16" />
          </button>
          <div v-if="wfOpen" class="picker-pop wf-card kit-popover">
            <div class="wf-search">
              <KitTextField
                v-model="wfQuery"
                size="sm"
                clearable
                :autofocus="finePointer"
                prefix-icon="mdi-magnify"
                :placeholder="t('yaya.input.workflow_search', '搜索工作流')"
                :aria-label="t('yaya.input.workflow_search', '搜索工作流')"
                @keydown.enter.prevent="pickFirstWorkflow"
              />
            </div>
            <div class="wf-menu wf-scroll">
              <button
                v-for="w in filteredWorkflows"
                :key="w.id"
                type="button"
                class="picker-item"
                :class="{ 'is-active': w.id === workflowId }"
                @pointerdown.prevent
                @click="pickWorkflow(w.id)"
              >
                <v-icon v-if="w.icon" :icon="w.icon" size="18" class="flex-shrink-0" />
                <span class="picker-item-body">
                  <span class="picker-item-title">
                    <span class="text-truncate">{{ w.label }}</span>
                    <span v-if="w.pluginLabel" class="wf-plugin">{{ w.pluginLabel }}</span>
                  </span>
                  <span v-if="w.description" class="wf-desc">{{ w.description }}</span>
                </span>
              </button>
              <div v-if="!filteredWorkflows.length" class="wf-empty">
                {{ t('yaya.input.workflow_none', '没有匹配的工作流') }}
              </div>
            </div>
          </div>
        </div>
        <div class="picker-wrap">
          <button
            type="button"
            class="wf-pick"
            :aria-expanded="reasonOpen"
            :title="t('yaya.reasoning.title', '思考强度')"
            :aria-label="`${t('yaya.reasoning.title', '思考强度')}: ${reasoningLabel(reasoning)}`"
            @pointerdown="keepFocus"
            @click="togglePicker('reason')"
          >
            <v-icon :icon="reasoningIcon" size="16" />
            <span class="wf-pick-label">{{ reasoningLabel(reasoning) }}</span>
            <v-icon icon="mdi-chevron-up" size="16" />
          </button>
          <div v-if="reasonOpen" class="picker-pop wf-menu kit-popover">
            <div class="picker-subheader">{{ t('yaya.reasoning.title', '思考强度') }}</div>
            <button
              v-for="o in REASONING_OPTIONS"
              :key="o.value"
              type="button"
              class="picker-item"
              :class="{ 'is-active': o.value === reasoning }"
              @pointerdown.prevent
              @click="pickReasoning(o.value)"
            >
              <v-icon :icon="o.icon" size="18" class="flex-shrink-0" />
              <span class="picker-item-body">
                <span class="picker-item-title">{{ reasoningLabel(o.value) }}</span>
                <span v-if="o.value === 'default'" class="wf-desc">
                  {{ t('yaya.reasoning.default_hint', '不发送思考参数，按模型自己的默认') }}
                </span>
              </span>
            </button>
          </div>
        </div>
        <div v-if="builtinSearchAvailable" class="picker-wrap">
          <button
            type="button"
            class="wf-pick"
            :aria-expanded="searchOpen"
            :title="t('yaya.search_mode.title', '联网搜索')"
            :aria-label="`${t('yaya.search_mode.title', '联网搜索')}: ${searchLabel(searchMode)}`"
            @pointerdown="keepFocus"
            @click="togglePicker('search')"
          >
            <v-icon
              :icon="searchMode === 'builtin' ? 'mdi-web' : 'mdi-magnify'"
              size="16"
              :color="searchMode === 'builtin' ? 'primary' : undefined"
            />
            <span class="wf-pick-label">{{ searchLabel(searchMode) }}</span>
            <v-icon icon="mdi-chevron-up" size="16" />
          </button>
          <div v-if="searchOpen" class="picker-pop wf-menu kit-popover">
            <div class="picker-subheader">{{ t('yaya.search_mode.title', '联网搜索') }}</div>
            <button
              v-for="o in SEARCH_OPTIONS"
              :key="o.value"
              type="button"
              class="picker-item"
              :class="{ 'is-active': o.value === searchMode }"
              @pointerdown.prevent
              @click="pickSearch(o.value)"
            >
              <v-icon :icon="o.icon" size="18" class="flex-shrink-0" />
              <span class="picker-item-body">
                <span class="picker-item-title">{{ searchLabel(o.value) }}</span>
                <span class="wf-desc">{{ searchHint(o.value) }}</span>
              </span>
            </button>
          </div>
        </div>
        <span class="hint text-disabled">
          {{
            coarse
              ? ''
              : expanded
                ? t('yaya.input.hint_expanded', 'Ctrl+Enter 发送 · Esc 收起')
                : t('yaya.input.hint', 'Enter 发送 · Shift+Enter 换行')
          }}
        </span>
        <div class="flex-grow-1" />
        <KitButton
          v-if="isRunning"
          variant="danger"
          icon="mdi-stop"
          class="send-btn"
          :aria-label="t('yaya.stop', '停止')"
          @pointerdown="keepFocus"
          @click="emit('abort')"
        >
          <span class="btn-text">{{ t('yaya.stop', '停止') }}</span>
        </KitButton>
        <KitButton
          v-if="!isRunning || canSend"
          variant="primary"
          :icon="isRunning ? 'mdi-debug-step-over' : 'mdi-arrow-up'"
          class="send-btn"
          :disabled="!canSend"
          :title="
            isRunning
              ? t(
                  'yaya.input.interrupt_send_hint',
                  '停止当前回答（保留已完成的部分），用这条消息继续'
                )
              : undefined
          "
          :aria-label="
            isRunning ? t('yaya.input.interrupt_send', '打断并发送') : t('yaya.send', '发送')
          "
          @pointerdown="keepFocus"
          @click="send"
        >
          <span class="btn-text">{{
            isRunning ? t('yaya.input.interrupt_send', '打断并发送') : t('yaya.send', '发送')
          }}</span>
        </KitButton>
      </div>
    </div>
    <!-- 底部面板区（QQ 式）：输入条下方的挂载点，表情等底部面板 Teleport 到这里（遮不住输入条） -->
    <div ref="bottomPanelEl" class="bottom-panel-zone" />
    <ImagePreviewDialog v-model="previewOpen" :images="previewImages" :index="previewIndex" />
    <div v-if="attachError" class="attach-error text-error">{{ attachError }}</div>
  </div>
</template>

<style scoped>
.input-wrap {
  width: 100%;
  max-width: 820px;
  margin: 0 auto;
}
.input-card {
  /* @ 候选框相对它定位 */
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 10px 12px 8px;
  border-radius: 20px;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.12);
  transition: border-color 0.15s;
}
.input-spin {
  animation: input-spin 0.9s linear infinite;
}
@keyframes input-spin {
  to {
    transform: rotate(360deg);
  }
}
.edit-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: -2px 0 8px;
  padding: 2px 0 2px 4px;
  border-bottom: 1px solid rgba(var(--v-theme-primary), 0.2);
}
.edit-banner-text {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 0.85rem;
  line-height: 1.4;
  color: rgba(var(--v-theme-on-surface), 0.75);
}
.input-card:focus-within {
  border-color: rgba(var(--v-theme-primary), 0.55);
}
.text-wrap {
  position: relative;
}
.expand-btn {
  position: absolute;
  top: 0;
  right: -4px;
  opacity: 0.6;
}
.expand-btn:hover {
  opacity: 1;
}
.text-wrap:has(.expand-btn) .input-textarea {
  padding-right: 36px;
}
/* 展开态：外层由 View 撑高，编辑区吃满剩余高度 */
.input-wrap.is-expanded,
.input-wrap.is-expanded .input-card {
  height: 100%;
}
.input-wrap.is-expanded .input-card {
  display: flex;
  flex-direction: column;
}
.input-wrap.is-expanded .text-wrap {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
}
.input-wrap.is-expanded .input-textarea {
  flex: 1 1 auto;
  height: 100% !important;
  max-height: none;
  overflow-y: auto;
}
.picker-wrap {
  position: relative;
  flex-shrink: 0;
}
.picker-pop {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 0;
  z-index: 60;
  min-width: 220px;
  max-width: min(360px, calc(100vw - 32px));
}
.picker-pop--plus {
  min-width: 240px;
}
.picker-subheader {
  padding: 8px 14px 4px;
  font-size: 0.75rem;
  font-weight: 600;
  opacity: 0.65;
}
.picker-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  width: 100%;
  min-height: 44px;
  padding: 8px 14px;
  border: 0;
  border-radius: var(--kit-radius-sm, 6px);
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease;
}
.picker-item:hover {
  background: rgba(var(--v-theme-on-surface), 0.07);
}
.picker-item.is-active {
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
}
.picker-item-body {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1 1 auto;
}
.picker-item-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.875rem;
  font-weight: 500;
}
.wf-pick {
  display: flex;
  align-items: center;
  gap: 4px;
  min-height: 32px;
  max-width: 180px;
  padding: 4px 8px 4px 10px;
  border-radius: 999px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  background: none;
  color: inherit;
  font-size: 0.8rem;
  cursor: pointer;
}
.wf-plugin {
  flex-shrink: 0;
  padding: 1px 8px;
  border-radius: 10px;
  font-size: 0.6875rem;
  font-weight: 500;
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
}
.wf-pick:hover {
  background: rgba(var(--v-theme-primary), 0.08);
}
.wf-pick-label {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* 弹出菜单：图标与文字之间默认 32px 的空隙在手机上显得很散，收紧到与顶栏菜单一致 */
.wf-menu :deep(.v-list-item__spacer) {
  width: 14px !important;
}
.wf-menu :deep(.v-list-item) {
  min-height: 44px;
}
.wf-card {
  display: flex;
  flex-direction: column;
  max-height: min(460px, calc(var(--app-vh, 100dvh) * 0.6));
}
.wf-search {
  flex-shrink: 0;
  padding: 12px 12px 4px;
}
.wf-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  background: transparent !important;
}
.wf-empty {
  padding: 16px;
  text-align: center;
  font-size: 0.85rem;
  opacity: 0.7;
}
.wf-desc {
  white-space: normal !important;
  -webkit-line-clamp: 3 !important;
  line-height: 1.4;
}
/* 手机上菜单收紧一档（见 pop.css），说明最多两行 */
@media (max-width: 720px), (pointer: coarse) {
  .wf-desc {
    -webkit-line-clamp: 2 !important;
  }
  .wf-menu :deep(.v-list-item) {
    min-height: 40px;
  }
}
.input-textarea {
  display: block;
  width: 100%;
  max-height: 148px;
  border: 0;
  outline: none;
  resize: none;
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  font: inherit;
  font-size: 0.95rem;
  line-height: 1.55;
  padding: 6px 6px 4px;
  overflow-y: auto;
}
.input-textarea::placeholder {
  color: rgba(var(--v-theme-on-surface), 0.5);
}
.input-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
}
.hint {
  font-size: 0.75rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
.send-btn {
  border-radius: 999px;
}
.plus-btn :deep(.v-icon) {
  transition: transform 0.2s;
}
.plus-btn.is-open :deep(.v-icon) {
  transform: rotate(45deg);
}
.plus-sheet {
  border-radius: 24px 24px 0 0 !important;
  padding-bottom: env(safe-area-inset-bottom);
  /* 下滑收起：拖拽跟手（无过渡），松手回弹 / 关闭有过渡 */
  transition: transform 0.2s ease;
  /* 整块面板都是拖拽热区：禁掉默认触控行为，下滑手势才跟手
     （面板内容设计上放得下，不需要内部滚动） */
  touch-action: none;
}
/* 弹层 teleport 到 body，遮罩的 touch-action 只能写在文件末尾的非 scoped 块里 */
.plus-sheet.is-dragging {
  transition: none;
}
.plus-sheet-handle {
  width: 36px;
  height: 4px;
  margin: 10px auto 0;
  border-radius: 2px;
  background: rgba(var(--v-theme-on-surface), 0.25);
}
.plugin-input-tools {
  display: flex;
  align-items: center;
  gap: 8px;
}
.plugin-input-tools:empty {
  display: none;
}
.att-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 2px 2px 8px;
}
.att {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 260px;
  min-height: 44px;
  padding: 4px 4px 4px 6px;
  border-radius: 12px;
  background: rgba(var(--v-theme-on-surface), 0.06);
}
/* 图片附件：方形缩略图，点开预览；右上角移除按钮（触屏热区 ≥ 32px） */
.att-img {
  position: relative;
  flex-shrink: 0;
  margin: 6px;
}
.att-thumb-btn {
  display: block;
  width: 64px;
  height: 64px;
  padding: 0;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 10px;
  overflow: hidden;
  background: rgba(var(--v-theme-on-surface), 0.06);
  cursor: zoom-in;
}
.att-thumb-btn:hover {
  border-color: rgba(var(--v-theme-primary), 0.6);
}
.att-thumb {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.att-thumb-missing {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: rgba(var(--v-theme-on-surface), 0.45);
}
.att-remove {
  position: absolute;
  top: -6px;
  right: -6px;
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  padding: 0;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 50%;
  background: rgba(var(--v-theme-surface), 0.95);
  color: rgb(var(--v-theme-on-surface));
  cursor: pointer;
}
.att-remove:hover {
  background: rgba(var(--v-theme-error), 0.16);
}
/* 触屏：移除按钮热区再放大一点 */
@media (pointer: coarse) {
  .att-remove {
    width: 40px;
    height: 40px;
  }
  .att-remove :deep(.v-icon) {
    font-size: 20px;
  }
}
.att-icon {
  margin: 0 6px;
}
.att-meta {
  min-width: 0;
  flex: 1 1 auto;
}
.att-name {
  font-size: 0.85rem;
}
.att-size {
  font-size: 0.72rem;
}
.attach-error {
  font-size: 0.8rem;
  padding: 6px 12px 0;
}
@media (max-width: 720px) {
  .input-card {
    border-radius: 16px;
    padding: 8px 8px 6px;
  }
  .hint {
    display: none;
  }
  .att {
    max-width: 100%;
  }
}

@container yaya (max-width: 600px) {
  .input-card {
    padding: 6px 8px 4px;
    border-radius: 16px;
  }
  .input-textarea {
    font-size: 0.9rem;
    padding: 4px 4px 2px;
  }
  .input-tools {
    min-height: 36px;
    gap: 4px;
  }
  .hint {
    display: none;
  }
  .wf-pick {
    min-height: 30px;
    max-width: 130px;
    padding: 2px 6px 2px 8px;
    font-size: 0.75rem;
  }
  .att {
    min-height: 40px;
  }
  .att-img {
    margin: 4px;
  }
  .att-thumb-btn {
    width: 56px;
    height: 56px;
  }
}
/* 很窄时发送 / 停止只留图标（保留 aria-label） */
@container yaya (max-width: 420px) {
  .send-btn .btn-text {
    display: none;
  }
  .send-btn {
    min-width: 44px !important;
    padding-inline: 10px !important;
  }
  .send-btn :deep(.v-btn__prepend) {
    margin-inline: 0 !important;
  }
  /* 两个选择器（工作流 / 思考）只留图标，名字在 aria-label / 菜单里 */
  .wf-pick-label {
    display: none;
  }
}
</style>

<style scoped>
.plus-sheet-scrim {
  position: fixed;
  inset: 0;
  z-index: 2500;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  background: rgba(0, 0, 0, 0.45);
  touch-action: none;
}
</style>
