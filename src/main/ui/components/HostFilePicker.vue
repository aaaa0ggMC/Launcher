<script setup lang="ts">
/**
 * 宿主文件选择器（仅网页 / 无头模式）：浏览器拿不到宿主机上的绝对路径，
 * 所以由 web-shim 的 `file.pick` / `file.save` 派发 `cockpit:host-pick` 事件，
 * 这里弹一个对话框，经 `host.fs.list` 浏览**宿主**文件系统，点选后把路径回给调用方。
 * Electron 版有原生对话框，永远不会触发该事件。
 */
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Ref } from 'vue'
import { KitButton, KitCheckbox, KitModal, KitProgress, KitTextField } from '@ui/kit'
import { translate, translateTemplate } from '../i18n'

interface PickOpts {
  title?: string
  directory?: boolean
  any?: boolean
  defaultPath?: string
  filters?: { name: string; extensions: string[] }[]
  /** 保存模式：多给一个「复制到剪贴板」（导出类调用，见 composables/export.ts） */
  clipboard?: boolean
}
interface PickRequest {
  mode: 'open' | 'save' | 'open-multi'
  opts?: PickOpts
  resolve: (path: string | string[] | { clipboard: true } | null) => void
}
interface Listing {
  path: string
  parent: string | null
  entries: { name: string; type: 'dir' | 'file'; size?: number }[]
  roots: { label: string; path: string }[]
  error?: string
}

const uiLang = inject('cockpit:lang', ref('zh')) as Ref<string>
const t = (k: string, f?: string): string => translate(uiLang.value, k, f)
const te = (k: string, vars: Record<string, string>, f: string): string =>
  translateTemplate(uiLang.value, k, vars, f)

const open = ref(false)
const req = ref<PickRequest | null>(null)
const listing = ref<Listing | null>(null)
const loading = ref(false)
const pathInput = ref('')
const selected = ref<string | null>(null)
/** 多选模式（open-multi）：勾选的完整路径，按勾选顺序 */
const picked = ref<string[]>([])
const filename = ref('')
const showAll = ref(false)
const showHidden = ref(false)

// 「从此设备选择」：浏览器的文件选择 API 只给文件内容、不给宿主路径，所以把文件上传到宿主，
// 再把宿主上的路径当作选择结果返回。只在「选文件」时可用（文件夹 / 保存不适用）。
const fileInput = ref<HTMLInputElement | null>(null)
const uploading = ref(false)
const uploadPct = ref(0)
/** 多文件上传：第几个 / 共几个 */
const uploadIndex = ref(0)
const uploadTotal = ref(0)
const uploadError = ref(false)
/** 本次上传已成功的宿主路径（中途失败也保留，用户可只使用这些） */
const uploadedPaths = ref<string[]>([])
let uploadXhr: XMLHttpRequest | null = null
let uploadAborted = false

const mode = computed(() => req.value?.mode ?? 'open')
const opts = computed(() => req.value?.opts ?? {})
const multi = computed(() => mode.value === 'open-multi')
const wantsDir = computed(() => mode.value === 'open' && !!opts.value.directory)
const sep = computed(() =>
  listing.value && listing.value.path.includes('\\') && !listing.value.path.includes('/')
    ? '\\'
    : '/'
)

// 单选与多选都能从此设备上传（多选时逐个上传）；选目录 / 另存为不行
const canUpload = computed(
  () => (mode.value === 'open' || mode.value === 'open-multi') && !wantsDir.value
)
const acceptAttr = computed(() =>
  filterable.value ? extensions.value.map((e) => `.${e}`).join(',') : ''
)

function pickFromDevice(): void {
  uploadError.value = false
  if (window.cockpit.client) void pickNative()
  else fileInput.value?.click()
}

/**
 * 安卓 App：系统文件选择器 + 原生直接流式上传到宿主（不经过 WebView 的 JS 内存），
 * 进度经 `cockpit:client-upload-progress` 事件回来。取消选择 = 返回空列表，对话框留着。
 */
let nativeBusy = false
async function pickNative(): Promise<void> {
  const client = window.cockpit.client
  if (!client || nativeBusy) return
  nativeBusy = true
  // 选择文件期间不显示进度条；第一条上传进度到了才显示
  uploadAborted = false
  uploadPct.value = 0
  uploadIndex.value = 0
  uploadTotal.value = 0
  uploadedPaths.value = []
  const off = window.cockpit.on('cockpit:client-upload-progress', (p: unknown) => {
    const e = p as { index: number; total: number; pct: number }
    uploading.value = true
    uploadIndex.value = e.index
    uploadTotal.value = e.total
    uploadPct.value = Math.max(0, e.pct)
  })
  try {
    const r = await client.call<{ paths: string[] }>('pickFiles', { multiple: multi.value })
    if (uploadAborted) return
    if (r.paths.length) finish(multi.value ? r.paths : r.paths[0])
  } catch (e) {
    if (!uploadAborted) uploadError.value = true
    console.warn('[hostpick] native pick failed', e)
  } finally {
    off()
    uploading.value = false
    nativeBusy = false
  }
}

function onDeviceFile(ev: Event): void {
  const input = ev.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = '' // 允许再次选同一个文件
  if (files.length) void uploadFiles(files)
}

/** 顺序上传（一次一个，进度按「第 i / n 个」显示）；中途失败保留已成功的路径 */
async function uploadFiles(files: File[]): Promise<void> {
  cancelUpload()
  uploading.value = true
  uploadAborted = false
  uploadPct.value = 0
  uploadIndex.value = 0
  uploadTotal.value = files.length
  uploadError.value = false
  uploadedPaths.value = []
  for (let i = 0; i < files.length; i++) {
    uploadIndex.value = i + 1
    uploadPct.value = 0
    const path = await uploadOne(files[i])
    if (uploadAborted) {
      uploading.value = false
      uploadXhr = null
      return
    }
    if (!path) {
      uploadError.value = true
      break
    }
    uploadedPaths.value.push(path)
  }
  uploading.value = false
  uploadXhr = null
  // 全部成功：直接结束；失败时留着对话框，用户可用「仅使用已上传的 n 个」
  if (!uploadError.value) {
    finish(multi.value ? uploadedPaths.value : (uploadedPaths.value[0] ?? null))
  }
}

/** 上传单个文件；取消 / 失败返回 null */
function uploadOne(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest()
    uploadXhr = xhr
    // 同源请求自动带 cockpit_token Cookie 鉴权
    xhr.open('POST', `/api/upload?name=${encodeURIComponent(file.name)}`)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) uploadPct.value = Math.round((e.loaded / e.total) * 100)
    }
    const done = (path: string | null): void => {
      if (uploadXhr === xhr) uploadXhr = null
      resolve(path)
    }
    xhr.onload = () => {
      try {
        const r = JSON.parse(xhr.responseText) as { ok?: boolean; path?: string }
        if (xhr.status === 200 && r.ok && r.path) return done(r.path)
      } catch {
        /* fallthrough */
      }
      done(null)
    }
    xhr.onerror = () => done(null)
    xhr.onabort = () => done(null)
    xhr.send(file)
  })
}

function cancelUpload(): void {
  uploadAborted = true
  uploadXhr?.abort()
  uploadXhr = null
}

/** 上传中途失败：只把已成功上传的路径当结果 */
function useUploaded(): void {
  const paths = uploadedPaths.value
  finish(multi.value ? paths : (paths[0] ?? null))
}

/**
 * 从“设备/浏览器”里选文件夹（仅目录模式 + 承载页面的原生客户端提供时可用）。
 *
 * Android 用系统目录选择器（`ACTION_OPEN_DOCUMENT_TREE`）拿到 SAF 树，再映射成宿主上的
 * 真实路径返回；浏览器没有等价 API，所以这条入口只在 App 里出现。
 */
const canSysDir = computed(() => wantsDir.value && !!window.cockpit.client)
/** 系统目录选择器失败的原因（取不到 / 没安装），显示在快捷入口下方 */
const sysDirError = ref('')
const sysDirBusy = ref(false)
async function pickDirFromSystem(): Promise<void> {
  const client = window.cockpit.client
  if (!client || sysDirBusy.value) return
  sysDirBusy.value = true
  sysDirError.value = ''
  try {
    const r = (await client.call('pickDirectory', { initial: pathInput.value.trim() })) as {
      path?: string
    }
    const p = typeof r?.path === 'string' ? r.path.trim() : ''
    if (p) await go(p) // 列出选到的目录，用户确认后再交出去
  } catch (e) {
    console.warn('[hostpick] native directory pick failed', e)
    sysDirError.value = String((e as Error | null)?.message ?? e)
  } finally {
    sysDirBusy.value = false
  }
}

/** 目录模式 + 浏览器（没有原生客户端）：按钮给出明确说明，而不是点了没反应 */
const cannotSysDir = computed(() => wantsDir.value && !window.cockpit.client)

const title = computed(
  () =>
    opts.value.title ||
    (mode.value === 'save'
      ? t('hostpick.title.save', '保存到…')
      : wantsDir.value
        ? t('hostpick.title.folder', '选择文件夹')
        : t('hostpick.title.file', '选择文件'))
)

const extensions = computed(() =>
  (opts.value.filters ?? []).flatMap((f) =>
    f.extensions.map((e) => e.replace(/^\./, '').toLowerCase())
  )
)
const filterable = computed(
  () => !wantsDir.value && extensions.value.length > 0 && !extensions.value.includes('*')
)

const visible = computed(() => {
  const l = listing.value
  if (!l) return []
  return l.entries.filter((e) => {
    if (!showHidden.value && e.name.startsWith('.')) return false
    if (e.type === 'dir') return true
    if (wantsDir.value) return false
    if (mode.value === 'save' || showAll.value || !filterable.value) return true
    const dot = e.name.lastIndexOf('.')
    return dot >= 0 && extensions.value.includes(e.name.slice(dot + 1).toLowerCase())
  })
})

async function go(dir?: string): Promise<void> {
  loading.value = true
  try {
    const r = (await window.cockpit.command('host.fs.list', dir ? { path: dir } : {})) as Listing
    listing.value = r
    pathInput.value = r.path
    selected.value = null
    picked.value = []
  } catch {
    listing.value = null
  } finally {
    loading.value = false
  }
}

/**
 * 路径框的回车：跳到输入的目录。手机软键盘有的只给 keydown、有的只给 keyup，
 * 两个都接；同一路径 500ms 内的重复提交直接忽略（同一次回车会被两个事件各触发一遍）。
 */
let lastSubmit = ''
let lastSubmitAt = 0
function submitPath(): void {
  const typed = pathInput.value.trim()
  const now = Date.now()
  if (typed === lastSubmit && now - lastSubmitAt < 500) return
  lastSubmit = typed
  lastSubmitAt = now
  void go(typed)
}

function join(dir: string, name: string): string {
  return dir.endsWith(sep.value) ? dir + name : dir + sep.value + name
}

function onRequest(ev: Event): void {
  const detail = (ev as CustomEvent<PickRequest>).detail
  // 已有对话框在显示：旧请求视为取消
  if (req.value) settle(req.value, null)
  req.value = detail
  showAll.value = false
  picked.value = []
  filename.value = ''
  sysDirError.value = ''
  let start: string | undefined
  const dp = detail.opts?.defaultPath
  if (dp) {
    // defaultPath 可能是「目录」或「目录/文件名」
    const cut = Math.max(dp.lastIndexOf('/'), dp.lastIndexOf('\\'))
    if (detail.mode === 'save' && cut >= 0) {
      start = dp.slice(0, cut) || '/'
      filename.value = dp.slice(cut + 1)
    } else if (detail.mode === 'save') filename.value = dp
    else start = dp
  }
  open.value = true
  void go(start)
}

onMounted(() => window.addEventListener('cockpit:host-pick', onRequest))
onBeforeUnmount(() => window.removeEventListener('cockpit:host-pick', onRequest))

type PickResult = string | string[] | { clipboard: true } | null

/**
 * 按请求的模式给出结果：多选（`pickFiles`）的约定是「取消返回 []」，单个路径也包成数组——
 * 调用方直接 `.length`，给 null 会抛 `Cannot read properties of null`。
 */
function settle(r: PickRequest, value: PickResult): void {
  if (r.mode === 'open-multi')
    r.resolve(Array.isArray(value) ? value : typeof value === 'string' ? [value] : [])
  else r.resolve(value)
}

function finish(path: PickResult): void {
  cancelUpload()
  const r = req.value
  req.value = null
  open.value = false
  if (r) settle(r, path)
}

const canConfirm = computed(() => {
  if (!listing.value || listing.value.error) return false
  if (mode.value === 'save') return filename.value.trim().length > 0
  if (wantsDir.value) return true
  if (multi.value) return picked.value.length > 0
  return !!selected.value || !!opts.value.any
})

async function confirm(): Promise<void> {
  const l = listing.value
  if (!l || !canConfirm.value) return
  if (wantsDir.value) {
    // 目录模式：路径框里改了路径但没按回车时，输入框才算用户的选择——
    // 先跳到那里列出内容（读不了就地报错，不当成选中），Termux 家目录这类
    // 空输入照旧确认“当前列出的目录”
    const typed = pathInput.value.trim()
    if (!typed) return finish(l.path)
    if (typed === l.path) return finish(l.path)
    await go(typed)
    const nl = listing.value
    if (!nl || nl.error) return
    return finish(nl.path)
  }
  if (mode.value === 'save') return finish(join(l.path, filename.value.trim()))
  if (multi.value) return finish([...picked.value])
  if (selected.value) return finish(join(l.path, selected.value))
  finish(l.path) // any 模式下没选文件 = 选当前目录
}

function fullPath(e: Listing['entries'][number]): string {
  return join(listing.value!.path, e.name)
}

function isPicked(e: Listing['entries'][number]): boolean {
  return picked.value.includes(fullPath(e))
}

function togglePicked(path: string): void {
  picked.value = picked.value.includes(path)
    ? picked.value.filter((p) => p !== path)
    : [...picked.value, path]
}

function onItem(e: Listing['entries'][number]): void {
  if (e.type === 'dir') return void go(fullPath(e))
  if (mode.value === 'save') filename.value = e.name
  else if (multi.value) togglePicked(fullPath(e))
  else selected.value = e.name
}

function size(n?: number): string {
  if (n === undefined) return ''
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}
</script>

<template>
  <KitModal
    v-model="open"
    :max-width="640"
    :title="title"
    @update:model-value="(v: boolean) => !v && finish(null)"
  >
    <div class="hp-body">
      <div class="pb-3 d-flex align-center ga-2">
        <KitButton
          icon-only
          size="sm"
          variant="ghost"
          icon="mdi-arrow-up"
          :disabled="!listing?.parent"
          :aria-label="t('hostpick.up', '上一级')"
          :title="t('hostpick.up', '上一级')"
          @click="listing?.parent && go(listing.parent)"
        />
        <KitTextField
          v-model="pathInput"
          size="sm"
          class="flex-grow-1"
          :aria-label="t('hostpick.path', '路径')"
          @keyup.enter="submitPath"
          @keydown.enter="submitPath"
        />
      </div>

      <div class="pb-3 d-flex flex-wrap ga-2">
        <KitButton
          v-for="r in listing?.roots ?? []"
          :key="r.path"
          size="sm"
          variant="secondary"
          @click="go(r.path)"
        >
          {{ t('hostpick.root.' + r.label, r.label) }}
        </KitButton>
        <KitButton
          v-if="canUpload"
          size="sm"
          variant="tonal"
          icon="mdi-upload"
          :disabled="uploading"
          @click="pickFromDevice"
        >
          {{ t('hostpick.fromDevice', '从此设备选择') }}
        </KitButton>
        <!-- 目录模式：安卓 App 用系统目录选择器；浏览器给不了宿主持有路径，只说明 -->
        <KitButton
          v-if="canSysDir"
          size="sm"
          variant="tonal"
          icon="mdi-folder-open"
          :disabled="sysDirBusy"
          @click="pickDirFromSystem"
        >
          {{ t('hostpick.fromSystemDir', '从设备选择文件夹') }}
        </KitButton>
        <span v-else-if="cannotSysDir" class="text-caption text-medium-emphasis align-self-center">
          {{ t('hostpick.noSystemDir', '浏览器拿不到宿主持有的目录路径，请浏览或在上方输入') }}
        </span>
        <span v-if="sysDirError" class="text-error text-body-2">
          {{ t('hostpick.dirPickFailed', '系统选择器没能返回目录，请浏览或在上方输入') }}
        </span>
        <input
          ref="fileInput"
          type="file"
          class="d-none"
          :accept="acceptAttr"
          :multiple="multi"
          @change="onDeviceFile"
        />
      </div>

      <div v-if="uploading || uploadError" class="pb-3">
        <template v-if="uploading">
          <div class="d-flex align-center ga-2 mb-1">
            <span class="text-body-2">
              <template v-if="uploadTotal > 1">
                {{
                  te(
                    'hostpick.uploading_multi',
                    { i: String(uploadIndex), n: String(uploadTotal) },
                    '正在上传第 {i} / {n} 个…'
                  )
                }}
                {{ uploadPct }}%
              </template>
              <template v-else
                >{{ t('hostpick.uploading', '正在上传…') }} {{ uploadPct }}%</template
              >
            </span>
            <div class="flex-grow-1" />
            <KitButton variant="ghost" size="sm" @click="cancelUpload">
              {{ t('hostpick.cancel', '取消') }}
            </KitButton>
          </div>
          <KitProgress :value="uploadPct" :height="6" />
        </template>
        <div v-else class="d-flex flex-wrap align-center ga-2">
          <span class="text-error text-body-2">
            {{ t('hostpick.uploadFailed', '上传失败，请重试') }}
          </span>
          <KitButton v-if="uploadedPaths.length" variant="ghost" size="sm" @click="useUploaded">
            {{
              te(
                'hostpick.use_uploaded',
                { n: String(uploadedPaths.length) },
                '仅使用已上传的 {n} 个'
              )
            }}
          </KitButton>
        </div>
      </div>

      <div class="hp-list-box">
        <KitProgress v-if="loading" indeterminate :height="3" />
        <div v-if="listing?.error" class="pa-6 text-error">
          {{ t('hostpick.error', '无法读取该目录') }}：{{ listing.error }}
        </div>
        <div v-else-if="!loading && !visible.length" class="pa-6 text-medium-emphasis">
          {{ t('hostpick.empty', '这里没有可选的内容') }}
        </div>
        <div class="hp-list">
          <div
            v-for="e in visible"
            :key="e.name"
            class="hp-row"
            :class="{ 'is-active': multi ? isPicked(e) : selected === e.name }"
            @click="onItem(e)"
            @dblclick="
              !multi && e.type === 'file' && mode === 'open' && ((selected = e.name), confirm())
            "
          >
            <span v-if="multi && e.type === 'file'" class="hp-row-check" @click.stop>
              <KitCheckbox
                :model-value="isPicked(e)"
                :title="te('hostpick.toggle', { name: e.name }, '选择 {name}')"
                :aria-label="te('hostpick.toggle', { name: e.name }, '选择 {name}')"
                @update:model-value="onItem(e)"
              />
            </span>
            <v-icon
              v-else
              :icon="e.type === 'dir' ? 'mdi-folder-outline' : 'mdi-file-outline'"
              size="18"
              class="flex-shrink-0"
            />
            <span class="hp-row-name text-truncate">{{ e.name }}</span>
            <span v-if="size(e.size)" class="hp-row-size text-caption text-medium-emphasis">{{
              size(e.size)
            }}</span>
          </div>
        </div>
      </div>

      <div v-if="mode === 'save'" class="pt-4">
        <KitTextField
          v-model="filename"
          :label="t('hostpick.filename', '文件名')"
          @keydown.enter="confirm"
        />
      </div>
    </div>

    <template #footer>
      <KitCheckbox
        v-if="filterable && mode === 'open'"
        v-model="showAll"
        :label="t('hostpick.showAll', '显示所有文件')"
      />
      <KitCheckbox v-model="showHidden" :label="t('hostpick.showHidden', '显示隐藏文件')" />
      <div class="flex-grow-1" />
      <KitButton
        v-if="mode === 'save' && opts.clipboard"
        variant="tonal"
        icon="mdi-content-copy"
        @click="finish({ clipboard: true })"
      >
        {{ t('hostpick.toClipboard', '复制到剪贴板') }}
      </KitButton>
      <KitButton variant="ghost" @click="finish(null)">{{
        t('hostpick.cancel', '取消')
      }}</KitButton>
      <span v-if="multi && picked.length" class="text-caption text-medium-emphasis">
        {{ te('hostpick.picked', { n: String(picked.length) }, '已选 {n} 个') }}
      </span>
      <KitButton variant="primary" :disabled="!canConfirm || loading" @click="confirm">
        <template v-if="mode === 'save'">{{ t('hostpick.save', '保存') }}</template>
        <template v-else-if="multi">
          {{ te('hostpick.select_multi', { n: String(picked.length) }, '选择（{n}）') }}
        </template>
        <template v-else-if="wantsDir || (!selected && opts.any)">
          {{ t('hostpick.selectFolder', '选择此文件夹') }}
        </template>
        <template v-else>{{ t('hostpick.select', '选择') }}</template>
      </KitButton>
    </template>
  </KitModal>
</template>

<style scoped>
.hp-list-box {
  height: 360px;
  overflow-y: auto;
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}
.hp-list {
  display: flex;
  flex-direction: column;
  padding: 4px 0;
}
.hp-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  padding: 6px 12px;
  border-radius: var(--kit-radius-sm, 6px);
  cursor: pointer;
  transition: background-color 0.15s ease;
}
.hp-row:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.hp-row.is-active {
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
}
.hp-row-name {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 0.9rem;
}
.hp-row-size {
  flex: 0 0 auto;
}
</style>
