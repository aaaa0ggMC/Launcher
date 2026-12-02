<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount, inject } from 'vue'
import type { Ref } from 'vue'
import type { AppEntry, ProcOutputEvent } from '../types'
import UiNode from './UiNode.vue'
import { createUi, type UiNode as UiNodeDesc, type UiApi } from './transformer'
import { translate, translateTemplate } from '@ui/i18n'
import { ansiToHtml } from '@ui/ansi'
import { KitAlert, KitButton, KitCaption, KitChip, KitModal } from '@ui/kit'

const props = defineProps<{
  modelValue: boolean
  entry: AppEntry | null
  pid: number | null
}>()

const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (key: string, fallback?: string): string => translate(uiLang.value, key, fallback)
const te = (key: string, vars: Record<string, string>, fallback?: string): string =>
  translateTemplate(uiLang.value, key, vars, fallback)

const buffer = ref<UiNodeDesc[]>([])
const rawLines = ref<{ text: string; stream: 'stdout' | 'stderr' }[]>([])
const showRaw = ref(false)
const error = ref('')
const exited = ref(false)
const exitCode = ref<number | null>(null)
const autoScroll = ref(true)
const bodyEl = ref<HTMLElement | null>(null)

const MAX_NODES = 2000
const MAX_EVENTS = 4000

const visible = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v)
})

let ui: UiApi | null = null
let transformer: { onNewLine?: (e: string, ui: UiApi) => unknown } | null = null
/** Buffer every streamed event since app start (modal is mounted from the start,
 *  so nothing is missed even across the launch→dialog-open race). */
let localEvents: ProcOutputEvent[] = []

/** Evaluate the transformer source into a constructor instance. */
function buildTransformer(src: string): void {
  error.value = ''
  try {
    const make = new Function(`${src};return Transformer;`) as () => unknown
    const ctor = make()
    if (typeof ctor !== 'function')
      throw new Error(t('apps.transformer.noConstructor', 'transformer 未导出构造函数'))
    transformer = new (ctor as new () => { onNewLine?: (e: string, ui: UiApi) => unknown })()
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
    transformer = null
  }
}

function cap(): void {
  if (buffer.value.length > MAX_NODES) buffer.value.splice(0, buffer.value.length - MAX_NODES)
}

function processEvent(evt: ProcOutputEvent): void {
  if (props.pid == null || evt.pid !== props.pid) return
  if (evt.type === 'exit') {
    exited.value = true
    exitCode.value = evt.code
    return
  }
  rawLines.value.push({ text: evt.line, stream: evt.stream })
  if (rawLines.value.length > MAX_NODES) rawLines.value.splice(0, rawLines.value.length - MAX_NODES)
  if (!transformer?.onNewLine) {
    ui?.add(ui.NewText(evt.line, { mono: true, size: 'sm' }))
    cap()
    return
  }
  try {
    const ret = transformer.onNewLine(evt.line, ui!)
    if (ret == null) return
    if (Array.isArray(ret)) buffer.value.push(...ret)
    else buffer.value.push(ret as UiNodeDesc)
    cap()
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    ui?.add({ t: 'error', v: te('apps.transformer.error', { msg }, `transformer 错误: ${msg}`) })
    cap()
  }
}

function onEvent(evt: ProcOutputEvent): void {
  localEvents.push(evt)
  if (localEvents.length > MAX_EVENTS) localEvents.splice(0, localEvents.length - MAX_EVENTS)
  if (props.modelValue) processEvent(evt)
}

function clearOutput(): void {
  ui?.clear()
  rawLines.value = []
}

function scrollBottom(): void {
  if (autoScroll.value && bodyEl.value) {
    bodyEl.value.scrollTop = bodyEl.value.scrollHeight
  }
}

/** Reset on open: rebuild ui + transformer and replay buffered events. */
function reset(): void {
  buffer.value = []
  rawLines.value = []
  showRaw.value = false
  error.value = ''
  exited.value = false
  exitCode.value = null
  ui = createUi(buffer.value)
  if (props.entry) {
    if (props.entry.transformer) buildTransformer(props.entry.transformer)
    for (const evt of localEvents) processEvent(evt)
  }
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) reset()
    else {
      exited.value = false
      exitCode.value = null
    }
  }
)

watch(
  () => buffer.value.length,
  async () => {
    await nextTick()
    scrollBottom()
  }
)

let unsub: (() => void) | null = null

onMounted(() => {
  unsub = window.cockpit.on('cockpit:proc-output', (...args: unknown[]) => {
    if (args[0]) onEvent(args[0] as ProcOutputEvent)
  })
})

onBeforeUnmount(() => unsub?.())
</script>

<template>
  <KitModal v-model="visible" :max-width="1200">
    <template #header>
      <div class="d-flex align-center ga-2 flex-wrap flex-grow-1 min-width-0">
        <v-icon color="primary">mdi-radar</v-icon>
        <span class="kit-modal-title text-truncate">{{
          entry?.name ?? t('apps.transformer.output', '输出')
        }}</span>
        <KitChip size="inline" tone="neutral">pid {{ pid ?? '—' }}</KitChip>
        <KitChip v-if="exited" size="inline" :tone="exitCode === 0 ? 'success' : 'error'">
          {{
            te(
              'apps.transformer.exited',
              { code: String(exitCode ?? '?') },
              `已退出 (${exitCode ?? '?'})`
            )
          }}
        </KitChip>
        <KitChip v-else size="inline" tone="primary">
          {{ t('apps.transformer.running', '运行中') }}
        </KitChip>
        <div class="flex-grow-1" />
        <div class="d-flex align-center ga-1">
          <KitButton
            icon-only
            size="sm"
            :variant="!showRaw ? 'tonal' : 'ghost'"
            icon="mdi-view-dashboard"
            :title="t('apps.transformer.viewComponents', '组件视图')"
            @click="showRaw = false"
          />
          <KitButton
            icon-only
            size="sm"
            :variant="showRaw ? 'tonal' : 'ghost'"
            icon="mdi-code-tags"
            :title="t('apps.transformer.rawOutput', '原始输出')"
            @click="showRaw = true"
          />
          <KitButton
            icon-only
            size="sm"
            :variant="autoScroll ? 'tonal' : 'ghost'"
            icon="mdi-arrow-down-bold-box-outline"
            :title="t('apps.transformer.autoScroll', '自动滚动')"
            @click="autoScroll = !autoScroll"
          />
          <KitButton
            icon-only
            size="sm"
            variant="ghost"
            icon="mdi-broom"
            :title="t('apps.transformer.clear', '清空')"
            @click="clearOutput"
          />
        </div>
      </div>
    </template>

    <div ref="bodyEl" class="transform-body">
      <KitAlert
        v-if="error"
        tone="error"
        :title="t('apps.transformer.loadFailed', 'transformer 加载失败')"
        class="mb-3"
      >
        {{ error }}
      </KitAlert>
      <div
        v-if="!showRaw && buffer.length === 0 && !error"
        class="d-flex align-center ga-2 on-surface-variant"
      >
        <v-progress-circular indeterminate size="18" />
        <KitCaption>{{ t('apps.transformer.waiting', '等待程序输出…') }}</KitCaption>
      </div>
      <!-- eslint-disable vue/no-v-html -- content escaped by ansiToHtml -->
      <template v-if="showRaw">
        <div
          v-for="(l, i) in rawLines"
          :key="i"
          class="raw-line"
          :class="l.stream === 'stderr' ? 'raw-err' : ''"
          v-html="ansiToHtml(l.text)"
        ></div>
        <KitCaption v-if="rawLines.length === 0 && !error">
          {{ t('apps.transformer.noRaw', '暂无原始输出') }}
        </KitCaption>
      </template>
      <!-- eslint-enable vue/no-v-html -->
      <div v-else class="d-flex flex-column ga-2">
        <UiNode v-for="(n, i) in buffer" :key="i" :node="n" />
      </div>
    </div>
  </KitModal>
</template>

<style scoped>
.kit-modal-title {
  font-size: var(--kit-text-title);
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}
.min-width-0 {
  min-width: 0;
}
.transform-body {
  min-height: 55vh;
  max-height: 70vh;
  overflow-y: auto;
}
.raw-line {
  font-family: var(--v-font-family-mono, monospace);
  font-size: 0.82rem;
  white-space: pre-wrap;
  word-break: break-all;
  line-height: 1.5;
  color: rgba(var(--v-theme-on-surface), 0.92);
}
.raw-err {
  color: rgb(var(--v-theme-error));
}
</style>
