<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from '../../../main/ui/i18n'
import type { AssistantTurn, ProcessItem } from './turns'
import { processItems, processOnly, summarizeArgs } from './turns'
import type { ToolCallItem } from '../types'
import { renderMarkdown } from './markdown'
import ToolCallRow from './ToolCallRow.vue'
import EmergeText from './EmergeText.vue'
import ReasoningText from './ReasoningText.vue'
import { latestReasoningTitle, plainReasoning } from './reasoning-brief'

/**
 * 过程块：一段连续的思考 / 工具调用 / 子 Agent 步骤（AI 说的话在块外，见 turns.ts `turnSegments`）。
 * 一轮回答可能有多块；`first` 块显示工作流名，`last` 块在运行中显示「当前在做什么」。
 */
const props = withDefaults(
  defineProps<{
    turn: AssistantTurn
    assistantName: string
    live: boolean
    pendingApprovalId: string | null
    /** 这一块包含的条目（缺省 = 整轮） */
    items?: ProcessItem[]
    first?: boolean
    last?: boolean
    /** 收起时仍预览最近几步（0 = 完全折叠） */
    previewSteps?: number
    /** 默认展开（回答外观偏好 `process: 'open'`）；缺省 false = 现状的收起 + 预览 */
    openByDefault?: boolean
  }>(),
  { items: undefined, first: true, last: true, previewSteps: 1, openByDefault: false }
)

const lang = inject('cockpit:lang', ref('zh'))
const { t, te } = useI18n(lang)

const open = ref(!!props.openByDefault)

/**
 * 展开 / 收起：预览和完整过程共用一个容器，只对容器高度做一次过渡（旧高度 → 新高度），
 * 新内容淡入。以前两个 v-expand-transition 同时跑（预览收起、过程展开），过程从预览下面
 * 长出来再跳上去，还要同时量两块的高度，手机上一卡一卡。
 */
const swapEl = ref<HTMLElement | null>(null)
let swapEnd: (() => void) | null = null
watch(
  open,
  () => {
    const el = swapEl.value
    if (!el || document.documentElement.classList.contains('motion-off')) return
    swapEnd?.()
    const from = el.getBoundingClientRect().height
    void nextTick(() => {
      const to = el.scrollHeight
      if (Math.abs(to - from) < 1) return
      el.style.height = `${from}px`
      el.style.overflow = 'hidden'
      void el.offsetHeight
      el.classList.add('is-swapping')
      el.style.height = `${to}px`
      const done = (): void => {
        el.classList.remove('is-swapping')
        el.style.height = ''
        el.style.overflow = ''
        el.removeEventListener('transitionend', onEnd)
        clearTimeout(timer)
        swapEnd = null
      }
      const onEnd = (e: TransitionEvent): void => {
        if (e.target === el && e.propertyName === 'height') done()
      }
      const timer = setTimeout(done, 400)
      el.addEventListener('transitionend', onEnd)
      swapEnd = done
    })
  },
  { flush: 'pre' }
)
onBeforeUnmount(() => swapEnd?.())
const openDetails = ref<Record<string, boolean>>({})

const items = computed(() => processOnly(props.items ?? processItems(props.turn)))
/** 本块在运行（整轮在运行且是最后一块） */
const blockLive = computed(() => props.live && props.last)

const toolCount = computed(() =>
  items.value.reduce(
    (n, it) =>
      it.kind === 'llm' && !it.answer && it.part !== 'reasoning'
        ? n + (it.node.toolCalls?.length ?? 0)
        : n,
    0
  )
)
const tokens = computed(() => {
  const seen = new Set<string>()
  let n = 0
  for (const it of items.value) {
    const r = it.rec
    if (!r?.tokens || seen.has(r.id)) continue
    seen.add(r.id)
    n += r.tokens
  }
  return n
})

// 运行中实时计时
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | null = null
watch(
  () => props.live,
  (live) => {
    if (live && !timer) timer = setInterval(() => (now.value = Date.now()), 500)
    if (!live && timer) {
      clearInterval(timer)
      timer = null
    }
  },
  { immediate: true }
)
onBeforeUnmount(() => timer && clearInterval(timer))

/** 本块耗时：各步骤耗时之和；运行中的步骤按开始时间实时计 */
const elapsed = computed(() => {
  const seen = new Set<string>()
  let ms = 0
  for (const it of items.value) {
    const r = it.rec
    if (!r || seen.has(r.id)) continue
    seen.add(r.id)
    if (r.ms !== undefined) ms += r.ms
    else if (r.status === 'running' && props.live) ms += now.value - r.startedAt
  }
  return ms
})

/** 收起时的标题：这一块做了什么 */
const summary = computed(() => {
  if (toolCount.value)
    return te('yaya.wf.tool_count', { n: String(toolCount.value) }, '{n} 次工具调用')
  if (items.value.some((it) => it.kind !== 'llm')) return t('yaya.wf.process', '过程')
  // 闭源模型（Gemini / Claude / OpenAI）只给思考摘要，不叫「思考过程」
  const thought = props.turn.steps.filter((n) => n.reasoningContent)
  // （运行中 meta 还没写回：带「**小标题**」分段的也当摘要）
  if (
    thought.length &&
    thought.every((n) => n.meta?.reasoningSummary || latestReasoningTitle(n.reasoningContent))
  )
    return t('yaya.wf.thinking_summary', '思考摘要')
  return t('yaya.wf.thinking', '思考过程')
})

/** 运行中标题：当前在做什么 */
const activity = computed(() => {
  for (const s of props.turn.steps) {
    for (const c of s.toolCalls ?? []) {
      if (c.id === props.pendingApprovalId)
        return te('yaya.wf.awaiting', { name: c.name }, '等待你确认 {name}')
      if (c.status === 'executing')
        return te('yaya.wf.running_tool', { name: c.name }, '正在执行 {name}')
    }
  }
  // 带工具的子 Agent（runAgent）的调用
  for (const s of props.turn.workflow?.steps ?? []) {
    for (const c of s.calls ?? []) {
      if (c.id === props.pendingApprovalId)
        return te('yaya.wf.awaiting', { name: c.name }, '等待你确认 {name}')
    }
  }
  const running = props.turn.workflow?.steps.find((s) => s.status === 'running')
  if (running && running.kind !== 'llm') return `${running.label}…`
  const last = props.turn.steps[props.turn.steps.length - 1]
  if (last?.reasoningContent && !last.content) {
    // 思考摘要的小标题 = 模型正在想什么
    const title = latestReasoningTitle(last.reasoningContent)
    return title
      ? te('yaya.thinking_live_title', { title }, '思考中：{title}')
      : t('yaya.thinking_live', '思考中…')
  }
  return t('yaya.wf.working', '处理中…')
})

const status = computed(() => {
  const w = props.turn.workflow
  if (blockLive.value) return 'running'
  if (props.live) return 'ok'
  if (w?.status === 'error' || props.turn.status === 'error') return 'error'
  if (w?.status === 'stopped') return 'stopped'
  return 'ok'
})

function agentName(agent: string): string {
  if (agent === 'main') return props.assistantName
  return t(`yaya.agent.${agent}`, agent)
}

function fmtMs(ms: number | undefined): string {
  if (ms === undefined) return ''
  if (ms < 1000) return `${ms} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`
}

function fmtTokens(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n)
}

const labels = computed(() => ({ copy: t('yaya.copy', '复制') }))
const md = (text: string): string => renderMarkdown(text, labels.value)

/** 收起时预览的块：本块最后几步过程条目 */
const previewItems = computed<ProcessItem[]>(() => {
  const n = Math.max(0, Math.round(props.previewSteps) || 0)
  if (n <= 0) return []
  return items.value.slice(-n)
})

/** 预览行：思考取尾部几行纯文本、工具调用一行摘要、子 Agent / note 一行 label */
interface PreviewRow {
  key: string
  kind: 'reasoning' | 'tool' | 'label'
  text: string
  call?: ToolCallItem
}
const previewRows = computed<PreviewRow[]>(() => {
  const out: PreviewRow[] = []
  for (const it of previewItems.value) {
    if (it.kind !== 'llm') {
      out.push({ key: it.key, kind: 'label', text: it.rec.label })
      continue
    }
    // 一步可能被拆成「思考」与「工具」两项（中间夹着 AI 说的话），各自只预览自己那部分
    const reasoning = it.part !== 'tools' ? it.node.reasoningContent?.trim() : ''
    if (reasoning) {
      out.push({ key: `${it.key}:r`, kind: 'reasoning', text: tailLines(reasoning, 3) })
    }
    const calls = it.part !== 'reasoning' && !it.answer ? (it.node.toolCalls ?? []) : []
    for (const c of calls) {
      out.push({ key: `${it.key}:${c.id}`, kind: 'tool', text: c.name, call: c })
    }
  }
  return out
})

/** 取文本最后几行（思考的预览，纯文本不渲染 Markdown） */
function tailLines(text: string, lines = 3): string {
  // 只看末尾一段：思考可能有几万字，流式时每次刷新都整段 split 没必要
  const kept = plainReasoning(text.slice(-800))
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(-lines)
  return kept.join('\n')
}

function toolIcon(call: ToolCallItem): string {
  switch (call.status) {
    case 'failed':
      return 'mdi-alert-circle-outline'
    case 'awaiting_approval':
      return 'mdi-help-circle-outline'
    case 'executing':
    case 'pending':
      return 'mdi-circle-outline'
    default:
      return 'mdi-check-circle-outline'
  }
}
function toolColor(call: ToolCallItem): string | undefined {
  if (call.status === 'failed') return 'error'
  if (call.status === 'success') return 'success'
  return undefined
}
</script>

<template>
  <div class="wf" :class="`is-${status}`">
    <button
      type="button"
      class="wf-head"
      :aria-expanded="open"
      :title="open ? t('yaya.wf.collapse', '收起过程') : t('yaya.wf.expand', '展开过程')"
      @click="open = !open"
    >
      <v-icon v-if="blockLive" icon="mdi-loading" size="16" color="primary" class="wf-spin" />
      <v-icon
        v-else
        size="20"
        :icon="
          status === 'error'
            ? 'mdi-alert-circle-outline'
            : status === 'stopped'
              ? 'mdi-stop-circle-outline'
              : 'mdi-check-circle-outline'
        "
        :color="status === 'error' ? 'error' : status === 'stopped' ? undefined : 'success'"
      />
      <span class="wf-title">
        {{ blockLive ? activity : summary }}
      </span>
      <span v-if="first && turn.workflow" class="wf-badge">{{ turn.workflow.label }}</span>
      <span class="wf-spacer" />
      <span v-if="tokens" class="wf-meta wf-hide-narrow">{{ fmtTokens(tokens) }} tokens</span>
      <span v-if="elapsed" class="wf-meta">{{ fmtMs(elapsed) }}</span>
      <v-icon icon="mdi-chevron-down" size="18" class="wf-chevron" :class="{ 'is-open': open }" />
    </button>

    <div ref="swapEl" class="wf-swap">
      <div
        v-if="!open && previewRows.length"
        key="preview"
        class="wf-preview wf-fade"
        role="button"
        tabindex="0"
        :title="t('yaya.wf.expand', '展开过程')"
        :aria-label="t('yaya.wf.expand', '展开过程')"
        @click="open = true"
        @keydown.enter="open = true"
        @keydown.space.prevent="open = true"
      >
        <p v-for="row in previewRows" :key="row.key" class="wf-pv-row" :class="`is-${row.kind}`">
          <v-icon
            v-if="row.kind === 'tool' && row.call"
            :icon="toolIcon(row.call)"
            :color="toolColor(row.call)"
            size="14"
            class="wf-pv-icon"
          />
          <v-icon
            v-else-if="row.kind === 'label'"
            icon="mdi-chevron-right"
            size="14"
            class="wf-pv-icon"
          />
          <EmergeText
            v-if="row.kind === 'reasoning'"
            class="wf-pv-reasoning"
            :text="row.text"
            :live="blockLive"
          />
          <span v-else-if="row.kind === 'tool'" class="wf-pv-tool">{{ row.text }}</span>
          <span v-else class="wf-pv-label">{{ row.text }}</span>
          <span v-if="row.kind === 'tool' && row.call" class="wf-pv-args">
            {{ summarizeArgs(row.call) }}
          </span>
        </p>
      </div>

      <div v-else-if="open" key="body" class="wf-body wf-fade">
        <ol class="wf-timeline">
          <li v-for="item in items" :key="item.key" class="wf-item">
            <span class="wf-dot" :class="`is-${item.rec?.status ?? 'ok'}`" />

            <template v-if="item.kind === 'llm'">
              <div v-if="item.part !== 'tools' || !item.node.reasoningContent" class="wf-row">
                <span class="wf-agent">{{ agentName(item.rec?.agent ?? 'main') }}</span>
                <span class="wf-label">{{
                  item.rec?.label ??
                  (item.node.toolCalls?.length
                    ? t('yaya.wf.step.think', '思考与调用工具')
                    : t('yaya.wf.step.answer', '生成回答'))
                }}</span>
                <span class="wf-spacer" />
                <span v-if="item.rec?.tokens" class="wf-meta wf-hide-narrow">
                  {{ fmtTokens(item.rec.tokens) }} tokens
                </span>
                <span v-if="item.rec?.ms !== undefined" class="wf-meta">{{
                  fmtMs(item.rec.ms)
                }}</span>
              </div>
              <div v-if="item.part !== 'tools' && item.node.reasoningContent" class="wf-reasoning">
                <ReasoningText :text="item.node.reasoningContent" :live="blockLive" />
              </div>
              <div
                v-if="item.part !== 'reasoning' && !item.answer && item.node.toolCalls?.length"
                class="wf-tools"
              >
                <ToolCallRow
                  v-for="call in item.node.toolCalls"
                  :key="call.id"
                  :call="call"
                  :awaiting-approval="false"
                />
              </div>
            </template>

            <template v-else>
              <button
                type="button"
                class="wf-row wf-row-btn"
                :disabled="!item.rec.detail && !item.rec.calls?.length"
                :aria-expanded="!!openDetails[item.key]"
                @click="openDetails[item.key] = !openDetails[item.key]"
              >
                <span class="wf-agent is-sub">{{ agentName(item.rec.agent) }}</span>
                <span class="wf-label">{{ item.rec.label }}</span>
                <span v-if="item.rec.calls?.length" class="wf-meta wf-sub-calls">{{
                  te('yaya.wf.sub_calls', { n: String(item.rec.calls.length) }, '{n} 次工具调用')
                }}</span>
                <v-icon
                  v-if="item.rec.status === 'running'"
                  icon="mdi-loading"
                  size="12"
                  color="primary"
                  class="wf-spin"
                />
                <span class="wf-spacer" />
                <span v-if="item.rec.tokens" class="wf-meta wf-hide-narrow">
                  {{ fmtTokens(item.rec.tokens) }} tokens
                </span>
                <span v-if="item.rec.ms !== undefined" class="wf-meta">{{
                  fmtMs(item.rec.ms)
                }}</span>
                <v-icon
                  v-if="item.rec.detail || item.rec.calls?.length"
                  icon="mdi-chevron-down"
                  size="16"
                  class="wf-chevron"
                  :class="{ 'is-open': openDetails[item.key] }"
                />
              </button>
              <div
                v-if="openDetails[item.key] && (item.rec.detail || item.rec.calls?.length)"
                class="wf-sub"
              >
                <!-- 带工具的子 Agent（runAgent）：它调用过的工具 -->
                <div v-if="item.rec.calls?.length" class="wf-tools">
                  <ToolCallRow
                    v-for="call in item.rec.calls"
                    :key="call.id"
                    :call="call"
                    :awaiting-approval="false"
                  />
                </div>
                <!-- eslint-disable-next-line vue/no-v-html -- markdown-it html:false 已转义原始 HTML -->
                <div v-if="item.rec.detail" class="wf-text" v-html="md(item.rec.detail)" />
              </div>
            </template>
          </li>
          <li v-if="items.length === 0" class="wf-item wf-empty">
            {{ t('yaya.wf.no_steps', '还没有过程步骤') }}
          </li>
        </ol>
      </div>
    </div>
  </div>
</template>

<style scoped>
.wf-spin {
  animation: wf-spin 0.9s linear infinite;
}
@keyframes wf-spin {
  to {
    transform: rotate(360deg);
  }
}
.wf {
  border-radius: 12px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  background: rgba(var(--v-theme-on-surface), 0.025);
  overflow: hidden;
}
.wf.is-error {
  border-color: rgba(var(--v-theme-error), 0.35);
}
.wf-head {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 46px;
  padding: 8px 12px;
  border: none;
  background: none;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.wf-head:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
}
.wf-title {
  font-size: 0.875rem;
  font-weight: 500;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wf-badge {
  flex-shrink: 0;
  padding: 2px 8px;
  min-height: 20px;
  line-height: 16px;
  border-radius: 999px;
  font-size: 0.72rem;
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
}
.wf-meta {
  flex-shrink: 0;
  font-size: 0.8rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-variant-numeric: tabular-nums;
}
.wf-spacer {
  flex: 1 1 auto;
}
.wf-chevron {
  flex-shrink: 0;
  opacity: 0.6;
  transition: transform 0.2s ease;
}
.wf-chevron.is-open {
  transform: rotate(180deg);
}
.wf-swap.is-swapping {
  transition: height 0.24s cubic-bezier(0.2, 0, 0, 1);
}
.wf-swap.is-swapping .wf-fade {
  animation: wf-fade-in 0.24s ease-out both;
}
@keyframes wf-fade-in {
  from {
    opacity: 0;
  }
}
.wf-body {
  padding: 4px 12px 12px;
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}
.wf-preview {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 2px 12px 8px;
  cursor: pointer;
}
.wf-preview:hover {
  background: rgba(var(--v-theme-on-surface), 0.03);
}
.wf-pv-row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: 0;
  min-width: 0;
  font-size: 0.8rem;
  line-height: 1.45;
  color: rgba(var(--v-theme-on-surface), 0.55);
}
.wf-pv-icon {
  flex-shrink: 0;
  align-self: center;
  opacity: 0.7;
}
.wf-pv-reasoning {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
  white-space: pre-wrap;
  word-break: break-word;
}
.wf-pv-tool {
  flex-shrink: 0;
  font-family: ui-monospace, monospace;
  font-size: 0.78rem;
}
.wf-pv-args {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  opacity: 0.75;
}
.wf-pv-label {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wf-timeline {
  list-style: none;
  margin: 0;
  padding: 0;
}
.wf-item {
  position: relative;
  padding: 10px 0 10px 20px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
/* 竖向时间线 */
.wf-item::before {
  content: '';
  position: absolute;
  left: 4px;
  top: 0;
  bottom: 0;
  width: 1px;
  background: rgba(var(--v-theme-on-surface), 0.12);
}
.wf-item:first-child::before {
  top: 18px;
}
.wf-item:last-child::before {
  bottom: calc(100% - 18px);
}
.wf-dot {
  position: absolute;
  left: 0;
  top: 14px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: rgb(var(--v-theme-success));
  box-shadow: 0 0 0 3px rgb(var(--v-theme-surface));
}
.wf-dot.is-running {
  background: rgb(var(--v-theme-primary));
  animation: wf-pulse 1.2s ease-in-out infinite;
}
.wf-dot.is-error {
  background: rgb(var(--v-theme-error));
}
@keyframes wf-pulse {
  50% {
    opacity: 0.35;
  }
}
.wf-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 24px;
  min-width: 0;
}
.wf-row-btn {
  width: 100%;
  padding: 0;
  border: none;
  background: none;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.wf-row-btn:disabled {
  cursor: default;
}
.wf-agent {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 0.72rem;
  font-weight: 600;
  background: rgba(var(--v-theme-on-surface), 0.07);
}
.wf-agent.is-sub {
  background: rgba(var(--v-theme-secondary), 0.16);
  color: rgb(var(--v-theme-secondary));
}
.wf-label {
  font-size: 0.85rem;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wf-reasoning {
  padding-left: 12px;
  border-left: 2px solid rgba(var(--v-theme-on-surface), 0.15);
  color: rgba(var(--v-theme-on-surface), 0.7);
  font-size: 0.85rem;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 320px;
  overflow: auto;
}
.wf-text {
  font-size: 0.875rem;
  line-height: 1.6;
  color: rgba(var(--v-theme-on-surface), 0.85);
  word-break: break-word;
}
.wf-text :deep(p) {
  margin: 0 0 0.5em;
}
.wf-text :deep(p:last-child) {
  margin-bottom: 0;
}
.wf-text :deep(pre) {
  overflow-x: auto;
  font-size: 0.8rem;
}
.wf-text :deep(.md-math-display) {
  display: block;
  overflow-x: auto;
  overflow-y: hidden;
}
.wf-text :deep(.md-code-head) {
  display: none;
}
.wf-tools {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.wf-sub {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 6px;
}
@media (max-width: 480px) {
  .wf-sub-calls {
    display: none;
  }
}
.wf-empty {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 0.85rem;
}
@media (max-width: 720px) {
  .wf-hide-narrow {
    display: none;
  }
  .wf-head {
    padding: 8px 10px;
    gap: 8px;
  }
}

@container yaya (max-width: 600px) {
  .wf-head {
    min-height: 40px;
    padding: 6px 10px;
    gap: 8px;
  }
  .wf-title {
    font-size: 0.82rem;
  }
  .wf-meta {
    font-size: 0.72rem;
  }
  .wf-hide-narrow {
    display: none;
  }
  .wf-body {
    padding: 2px 10px 10px;
  }
  .wf-preview {
    padding: 2px 10px 6px;
  }
  .wf-pv-row {
    font-size: 0.76rem;
  }
  .wf-item {
    padding: 8px 0 8px 18px;
    gap: 6px;
  }
  .wf-label,
  .wf-text {
    font-size: 0.82rem;
  }
  .wf-reasoning {
    font-size: 0.8rem;
  }
}
</style>
