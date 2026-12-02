<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  inject,
  onBeforeUnmount,
  onActivated,
  onDeactivated,
  ref,
  watch
} from 'vue'
import { useI18n } from '../../../main/ui/i18n'
import type { ToolDefinition, ToolFile, ToolResult, ToolTask } from '../types'
import JsonTree from './JsonTree.vue'
import { safeSvgPreview } from './svg-preview'
import {
  KitAlert,
  KitButton,
  KitCaption,
  KitCard,
  KitHint,
  KitSelect,
  KitSwitch,
  KitTextarea,
  KitTextField,
  KitTitle
} from '@ui/kit'
const props = defineProps<{ tool: ToolDefinition }>()
const lang = inject('cockpit:lang', ref('zh'))
const { t } = useI18n(lang)
const english = computed(() => lang.value !== 'zh')
const values = ref<Record<string, unknown>>({})
const result = ref<ToolResult | null>(null)
const busy = ref(false)
const error = ref('')
const snack = ref('')
let snackTimer: ReturnType<typeof setTimeout> | undefined
function showSnack(msg: string): void {
  snack.value = msg
  if (snackTimer) clearTimeout(snackTimer)
  snackTimer = setTimeout(() => {
    snack.value = ''
  }, 2200)
}
function strVal(key: string): string {
  const v = values.value[key]
  return v === undefined || v === null ? '' : String(v)
}
function boolVal(key: string): boolean {
  return Boolean(values.value[key])
}
const taskId = ref('')
const resetNonce = ref(0)
let visible = true
let pollGeneration = 0
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | undefined
function startClock(): void {
  if (timer || props.tool.view !== 'epoch') return
  now.value = Date.now()
  timer = setInterval(() => {
    now.value = Date.now()
  }, 1000)
}
function stopClock(): void {
  if (timer) clearInterval(timer)
  timer = undefined
}
startClock()
onActivated(() => {
  visible = true
  startClock()
  if (taskId.value) void pollTask(taskId.value, revision)
})
onDeactivated(() => {
  visible = false
  pollGeneration++
  stopClock()
})
onBeforeUnmount(() => {
  visible = false
  revision++
  pollGeneration++
  stopClock()
  if (snackTimer) clearTimeout(snackTimer)
})
const LeisurePanel = defineAsyncComponent(() => import('../tools/leisure/LeisurePanel.vue'))
const currentEpoch = computed(() => ({
  seconds: Math.floor(now.value / 1000),
  milliseconds: now.value,
  UTC: new Date(now.value).toISOString()
}))
let revision = 0
watch(
  () => props.tool.id,
  () => {
    revision++
    busy.value = false
    values.value = Object.fromEntries(
      props.tool.fields.map((f) => [f.key, f.default ?? (f.type === 'boolean' ? false : '')])
    )
    result.value = null
    error.value = ''
    taskId.value = ''
    if (props.tool.category === 'files') void recoverTask(revision)
  },
  { immediate: true }
)
const resultText = computed(
  () =>
    result.value?.text ??
    (result.value?.data !== undefined ? JSON.stringify(result.value.data, null, 2) : '')
)
async function run(): Promise<void> {
  if (busy.value) return
  const current = ++revision
  error.value = ''
  for (const field of props.tool.fields) {
    const value = values.value[field.key]
    if (
      field.required &&
      (value === '' ||
        value === undefined ||
        value === null ||
        (Array.isArray(value) && !value.length))
    ) {
      error.value = `${english.value ? 'Required: ' : '请填写：'}${english.value ? (field.labelEn ?? field.label) : field.label}`
      return
    }
  }
  busy.value = true
  result.value = null
  try {
    if (props.tool.category === 'files') {
      const response = (await window.cockpit.command('toolbox.start', {
        tool: props.tool.id,
        args: JSON.parse(JSON.stringify(values.value))
      })) as { ok: boolean; task?: ToolTask; error?: string }
      if (current !== revision) return
      if (!response.ok || !response.task) {
        error.value = response.error ?? t('toolbox.failed')
        return
      }
      taskId.value = response.task.id
      await pollTask(response.task.id, current)
      return
    }
    const response = (await window.cockpit.command(
      `toolbox.${props.tool.id}`,
      JSON.parse(JSON.stringify(values.value))
    )) as { ok: boolean; payload?: ToolResult | string }
    if (current !== revision) return
    if (!response.payload || typeof response.payload === 'string') {
      error.value = t('toolbox.redacted')
      return
    }
    result.value = response.payload
    if (!response.payload.ok) error.value = response.payload.error ?? t('toolbox.failed')
  } catch {
    if (current === revision) error.value = t('toolbox.failed')
  } finally {
    if (current === revision) busy.value = false
  }
}
async function recoverTask(current: number): Promise<void> {
  try {
    const response = (await window.cockpit.command('toolbox.task', { tool: props.tool.id })) as {
      payload?: ToolTask | string | null
    }
    if (
      current !== revision ||
      !visible ||
      !response.payload ||
      typeof response.payload === 'string'
    )
      return
    taskId.value = response.payload.id
    if (response.payload.status === 'running') await pollTask(response.payload.id, current)
    else if (response.payload.result) {
      result.value = response.payload.result
      if (!result.value.ok) error.value = result.value.error ?? t('toolbox.failed')
    }
  } catch {
    /* No prior job is required to use this tool. */
  }
}
async function pollTask(id: string, current: number): Promise<void> {
  const generation = ++pollGeneration
  busy.value = true
  try {
    while (visible && generation === pollGeneration && current === revision) {
      const response = (await window.cockpit.command('toolbox.task', { id })) as {
        payload?: ToolTask | string | null
      }
      if (!visible || generation !== pollGeneration || current !== revision) return
      if (!response.payload || typeof response.payload === 'string') {
        error.value = t('toolbox.redacted')
        return
      }
      if (response.payload.status !== 'running') {
        result.value = response.payload.result ?? null
        if (result.value && !result.value.ok)
          error.value = result.value.error ?? t('toolbox.failed')
        return
      }
      await new Promise<void>((resolve) => setTimeout(resolve, 700))
    }
  } finally {
    if (generation === pollGeneration && current === revision) busy.value = false
  }
}
async function cancel(): Promise<void> {
  try {
    await window.cockpit.command('toolbox.cancel', { id: taskId.value })
  } catch {
    error.value = t('toolbox.failed')
  }
}
function reset(): void {
  if (busy.value) return
  revision++
  resetNonce.value++
  taskId.value = ''
  values.value = Object.fromEntries(
    props.tool.fields.map((f) => [f.key, f.default ?? (f.type === 'boolean' ? false : '')])
  )
  result.value = null
  error.value = ''
}
async function readFiles(key: string, event: Event, multiple: boolean): Promise<void> {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  if (
    files.reduce((n, f) => n + f.size, 0) > 128 * 1024 * 1024 ||
    files.some((f) => f.size > 64 * 1024 * 1024)
  ) {
    error.value = t('toolbox.fileTooLarge')
    input.value = ''
    return
  }
  const current = revision
  const uploads: ToolFile[] = []
  try {
    for (const file of files) {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
        reader.onerror = () => reject(new Error('read failed'))
        reader.readAsDataURL(file)
      })
      uploads.push({ name: file.name, mime: file.type || 'application/octet-stream', base64 })
    }
    if (current === revision) {
      values.value[key] = multiple ? uploads : uploads[0]
      error.value = ''
    }
  } catch {
    if (current === revision) error.value = t('toolbox.fileReadError')
  }
}
function fileNames(key: string): string {
  const data = values.value[key]
  const files = Array.isArray(data) ? data : data ? [data] : []
  return files.map((f: ToolFile) => f.name).join(', ')
}
async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(resultText.value)
    showSnack(t('toolbox.copied'))
  } catch {
    error.value = t('toolbox.copyFailed')
  }
}
async function save(file?: ToolFile): Promise<void> {
  const defaultPath = file ? file.name.replace(/[/\\]/g, '_') : `${props.tool.id}.txt`
  try {
    const path = await window.cockpit.pickSaveFile({ defaultPath })
    if (!path) return
    const response = (await window.cockpit.command(
      'toolbox.export',
      file ? { path, base64: file.base64 } : { path, text: resultText.value }
    )) as { ok: boolean; error?: string }
    if (!response.ok) error.value = response.error ?? t('toolbox.failed')
    else showSnack(t('toolbox.saved'))
  } catch {
    error.value = t('toolbox.failed')
  }
}
function preview(file: ToolFile): string | undefined {
  // SVG is validated as an offline, script-free image; HTML is download-only.
  if (file.mime === 'image/svg+xml') return safeSvgPreview(file.base64)
  return /^image\/(png|jpeg|gif|webp)$/.test(file.mime)
    ? `data:${file.mime};base64,${file.base64}`
    : undefined
}
</script>

<template>
  <LeisurePanel v-if="tool.view === 'pomodoro'" :tool="tool" />
  <div v-else class="runner">
    <KitCard v-if="tool.view === 'epoch'" variant="surface" padding="lg" class="clock-card">
      <KitCaption class="mb-2">{{ t('toolbox.currentEpoch') }}</KitCaption>
      <div class="clock-values">
        <div>
          <KitCaption>{{ t('toolbox.seconds') }}</KitCaption>
          <strong>{{ currentEpoch.seconds }}</strong>
        </div>
        <div>
          <KitCaption>{{ t('toolbox.milliseconds') }}</KitCaption>
          <strong>{{ currentEpoch.milliseconds }}</strong>
        </div>
        <div>
          <KitCaption>UTC</KitCaption>
          <strong>{{ currentEpoch.UTC }}</strong>
        </div>
      </div>
    </KitCard>
    <KitAlert v-if="tool.dependency" tone="info">
      {{ `${t('toolbox.dependency')}: ${tool.dependency}` }}
    </KitAlert>
    <KitAlert v-if="tool.network" tone="warning">
      {{ t('toolbox.networkNote') }}
    </KitAlert>
    <KitCard variant="surface" padding="lg">
      <KitTitle level="h" class="mb-4">{{ t('toolbox.input') }}</KitTitle>
      <form v-privacy="'toolbox.content'" @submit.prevent="run">
        <div class="tool-fields">
          <div
            v-for="field in tool.fields"
            :key="field.key"
            :class="{ 'wide-field': ['textarea', 'file', 'files'].includes(field.type) }"
          >
            <template v-if="field.type === 'textarea'">
              <KitTextarea
                :model-value="strVal(field.key)"
                :label="english ? (field.labelEn ?? field.label) : field.label"
                :placeholder="field.placeholder"
                :rows="6"
                @update:model-value="values[field.key] = $event"
              />
              <KitHint v-if="field.hint" class="mt-1">{{ field.hint }}</KitHint>
            </template>
            <template v-else-if="field.type === 'select'">
              <KitSelect
                :model-value="values[field.key]"
                :label="english ? (field.labelEn ?? field.label) : field.label"
                :items="field.options"
                @update:model-value="values[field.key] = $event"
              />
              <KitHint v-if="field.hint" class="mt-1">{{ field.hint }}</KitHint>
            </template>
            <KitSwitch
              v-else-if="field.type === 'boolean'"
              :model-value="boolVal(field.key)"
              :label="english ? (field.labelEn ?? field.label) : field.label"
              @update:model-value="values[field.key] = $event"
            />
            <div v-else-if="field.type === 'file' || field.type === 'files'" class="file-field">
              <label :for="`toolbox-${tool.id}-${field.key}`" class="font-weight-medium">{{
                english ? (field.labelEn ?? field.label) : field.label
              }}</label>
              <input
                :id="`toolbox-${tool.id}-${field.key}`"
                :key="resetNonce"
                type="file"
                :multiple="field.type === 'files'"
                :accept="field.accept"
                @change="readFiles(field.key, $event, field.type === 'files')"
              />
              <KitCaption>
                {{ fileNames(field.key) || t('toolbox.fileHint') }}
              </KitCaption>
            </div>
            <KitTextField
              v-else-if="field.type === 'password'"
              v-agent-forbidden
              :model-value="strVal(field.key)"
              type="password"
              autocomplete="off"
              :label="english ? (field.labelEn ?? field.label) : field.label"
              @update:model-value="values[field.key] = $event"
            />
            <template v-else>
              <KitTextField
                :model-value="strVal(field.key)"
                :type="
                  field.type === 'number' ? 'number' : field.type === 'color' ? 'color' : 'text'
                "
                :label="english ? (field.labelEn ?? field.label) : field.label"
                :min="field.min"
                :max="field.max"
                :placeholder="field.placeholder"
                @update:model-value="values[field.key] = $event"
              />
              <KitHint v-if="field.hint" class="mt-1">{{ field.hint }}</KitHint>
            </template>
          </div>
        </div>
        <div class="d-flex ga-3 flex-wrap pt-4">
          <KitButton type="submit" variant="primary" icon="mdi-play" :loading="busy">
            {{ t('toolbox.run') }}
          </KitButton>
          <KitButton v-if="busy && taskId" variant="ghost" icon="mdi-stop" @click="cancel">
            {{ t('toolbox.stop') }}
          </KitButton>
          <KitButton variant="ghost" icon="mdi-restore" :disabled="busy" @click="reset">
            {{ t('toolbox.reset') }}
          </KitButton>
        </div>
      </form>
    </KitCard>
    <KitAlert v-if="error" v-privacy="'toolbox.content'" tone="error">
      {{ error }}
    </KitAlert>
    <KitCard
      v-if="result?.ok"
      v-privacy="tool.id === 'password-generator' ? 'secret' : 'toolbox.content'"
      variant="surface"
      padding="lg"
    >
      <div class="d-flex align-center flex-wrap ga-3 mb-4">
        <KitTitle level="h">{{ t('toolbox.result') }}</KitTitle>
        <div class="flex-grow-1" />
        <KitButton v-if="resultText" variant="ghost" icon="mdi-content-copy" @click="copy">
          {{ t('toolbox.copy') }}
        </KitButton>
        <KitButton v-if="resultText" variant="ghost" icon="mdi-download" @click="save()">
          {{ t('toolbox.saveText') }}
        </KitButton>
      </div>
      <KitAlert v-if="result.note" tone="info" class="mb-4">
        {{ result.note }}
      </KitAlert>
      <JsonTree
        v-if="tool.id === 'json-tree' && result.data !== undefined"
        :value="result.data"
        class="mb-5"
      />
      <pre v-if="resultText" class="result-text">{{ resultText }}</pre>
      <div v-if="result.files?.length" class="result-files mt-5">
        <KitCard v-for="(file, i) in result.files" :key="i" variant="subtle" padding="md">
          <img v-if="preview(file)" :src="preview(file)" :alt="file.name" class="result-image" />
          <div class="text-body-2 text-break my-3">{{ file.name }}</div>
          <KitButton variant="secondary" size="sm" icon="mdi-download" @click="save(file)">
            {{ t('toolbox.download') }}
          </KitButton>
        </KitCard>
      </div>
    </KitCard>
    <div v-if="snack" class="toolbox-toast kit-surface">{{ snack }}</div>
  </div>
</template>

<style scoped>
.runner {
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.tool-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px 24px;
}
.wide-field {
  grid-column: 1 / -1;
}
.file-field {
  display: flex;
  flex-direction: column;
  gap: 12px;
  border: 1px dashed rgba(var(--v-theme-on-surface), 0.3);
  padding: 20px;
  border-radius: 12px;
}
.file-field input {
  max-width: 100%;
  font: inherit;
}
.result-text {
  font-family: monospace;
  font-size: 14px;
  line-height: 1.65;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 540px;
  overflow: auto;
  padding: 20px;
  border-radius: 12px;
  background: rgba(var(--v-theme-on-surface), 0.04);
}
.result-files {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 16px;
}
.result-image {
  width: 100%;
  max-height: 280px;
  object-fit: contain;
  background-image: repeating-conic-gradient(#ddd 0% 25%, #fff 0% 50%);
  background-size: 20px 20px;
  border-radius: 8px;
}
.clock-values {
  display: flex;
  flex-wrap: wrap;
  gap: 24px;
}
.clock-values > div {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.clock-values strong {
  font-size: 24px;
  font-variant-numeric: tabular-nums;
}
.toolbox-toast {
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  padding: 10px 18px;
  border-radius: var(--kit-radius-md);
  box-shadow: var(--kit-shadow-md);
  font-size: var(--kit-text-body);
  z-index: 2000;
}
@media (max-width: 800px) {
  .tool-fields {
    grid-template-columns: 1fr;
  }
}
</style>
