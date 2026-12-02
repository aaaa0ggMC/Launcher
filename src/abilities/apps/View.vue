<script setup lang="ts">
defineOptions({ name: 'cockpit-apps' })

import { ref, shallowRef, computed, inject, onMounted, onBeforeUnmount } from 'vue'
import type { Ref } from 'vue'
import type { AppAction, AppEntry, AppExecSpec, LaunchResult, RiskLevel } from './types'
import LoadingBar from '@ui/components/LoadingBar.vue'
import AbilityIcon from '@ui/components/AbilityIcon.vue'
import TransformerModal from './components/TransformerModal.vue'
import { translate, translateTemplate, availableLanguages } from '@ui/i18n'
import { localize } from './localize'
import { filterByQuery, fields } from '@ui/composables/search'
import {
  KitAlert,
  KitButton,
  KitCaption,
  KitCard,
  KitCheckbox,
  KitChip,
  KitDivider,
  KitEmpty,
  KitGrid,
  KitModal,
  KitPage,
  KitProse,
  KitSelect,
  KitSwitch,
  KitTextarea,
  KitTextField,
  KitTitle,
  KitToolbar
} from '@ui/kit'

interface SearchRoot {
  path: string
  watch: boolean
}

const uiLang = inject<Ref<string>>('cockpit:lang', ref('zh'))
const openBt = inject<() => void>('cockpit:open-bt', () => {})

const EXEC_TYPES = ['uv', 'python', 'node', 'docker', 'systemd', 'script', 'desktop', 'custom']

const apps = shallowRef<Record<string, AppEntry>>({})
const roots = shallowRef<SearchRoot[]>([])
const loading = ref(false)
const searchText = ref('')
const activeTag = ref('')
const showMissing = ref(false)

function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || s
  )
}

/** Button styling encodes danger — darker background = more dangerous. */
function riskBtn(entry: AppEntry, action?: AppAction): { variant: 'tonal' | 'danger' } {
  const risk = action?.risk ?? entry.security?.risk ?? 'low'
  if (risk === 'high') return { variant: 'danger' }
  return { variant: 'tonal' }
}

function actionList(entry: AppEntry): [string, AppAction][] {
  return Object.entries(entry.actions ?? {})
}

/** Manual + auto tags, deduplicated (auto scan may re-add the same tag). */
function entryTags(entry: AppEntry): string[] {
  return [...new Set([...(entry.tags ?? []), ...(entry.tags_auto ?? [])])]
}

// ---------------------------------------------------------------------------
// Edit dialog (primary exec + clustered actions)
// ---------------------------------------------------------------------------
interface ActionForm {
  id: string
  name: string
  icon: string
  execType: string
  execCwd: string
  execCommand: string
  risk: string
  terminal: boolean
  background: boolean
  rootFlag: boolean
  stepsText: string
  localized?: Record<string, { name?: string; description?: string }>
}

interface EditForm {
  root: string
  id: string
  name: string
  alias: string
  description: string
  icon: string
  tags: string
  localized: Record<string, { name?: string; description?: string; alias?: string }>
  execType: string
  execCwd: string
  execCommand: string
  risk: string
  note: string
  terminal: boolean
  background: boolean
  rootFlag: boolean
  managed: boolean
  transformer: string
  transformerDisplay: boolean
  actions: ActionForm[]
}

const form = ref<EditForm | null>(null)
const editOpen = ref(false)
const editBusy = ref(false)

// ---------------------------------------------------------------------------
// New entry dialog
// ---------------------------------------------------------------------------
interface NewEntryForm {
  root: string
  id: string
  name: string
  path: string
  description: string
  icon: string
  localized: Record<string, { name?: string; description?: string; alias?: string }>
  execType: string
  execCwd: string
  execCommand: string
  risk: string
  terminal: boolean
  background: boolean
  rootFlag: boolean
  createDir: boolean
}

const newOpen = ref(false)
const newBusy = ref(false)
const newForm = ref<NewEntryForm | null>(null)

const newRootOpen = ref(false)
const newRootPath = ref('')

async function load(silent = false): Promise<void> {
  if (!silent) loading.value = true
  try {
    const res = await window.cockpit.listApps()
    apps.value = res.apps
    roots.value = res.roots
  } finally {
    if (!silent) loading.value = false
  }
}

const entries = computed(() =>
  Object.entries(apps.value)
    .map(([id, entry]) => ({ id, entry }))
    .filter(({ entry }) => !entry.missing || showMissing.value)
)

const allTags = computed(() => {
  const set = new Set<string>()
  for (const e of Object.values(apps.value)) {
    for (const t of [...(e.tags ?? []), ...(e.tags_auto ?? [])]) set.add(t)
  }
  return [...set].sort()
})

const filtered = computed(() => {
  let list = entries.value
  if (activeTag.value) {
    list = list.filter(({ entry }) =>
      [...(entry.tags ?? []), ...(entry.tags_auto ?? [])].includes(activeTag.value)
    )
  }
  if (!searchText.value.trim()) return list
  // shared weighted AND search: name > alias > description > id
  return filterByQuery(list, searchText.value, ({ id, entry }) => {
    const name = localize(entry, 'name', uiLang.value) ?? entry.name
    const alias = localize(entry, 'alias', uiLang.value) ?? ''
    const desc = localize(entry, 'description', uiLang.value) ?? ''
    const f = fields(name, alias, desc)
    if (id) f.push({ text: id.toLowerCase(), weight: 2 })
    return f
  })
})

// ---------------------------------------------------------------------------
// Edit
// ---------------------------------------------------------------------------
function openEdit(id: string): void {
  const entry = apps.value[id]
  if (!entry) return
  // A manually-written apps.json entry (or a scanner hit that produced no
  // launch spec) may lack `exec`/`actions[].exec` — open the editor with
  // safe defaults instead of crashing on `entry.exec.type`.
  const exec = entry.exec ?? ({} as AppExecSpec)
  form.value = {
    root: entry.root ?? '',
    id,
    name: entry.name,
    alias: entry.alias ?? '',
    description: entry.description ?? '',
    icon: entry.icon ?? '',
    tags: (entry.tags ?? []).join(', '),
    localized: JSON.parse(JSON.stringify(entry.localized ?? {})),
    execType: exec.type ?? 'custom',
    execCwd: exec.cwd ?? '',
    execCommand: (exec.command ?? []).join(' '),
    risk: entry.security?.risk ?? 'low',
    note: entry.security?.note ?? '',
    terminal: exec.terminal ?? false,
    rootFlag: exec.root ?? false,
    background: exec.background ?? false,
    managed: entry.managed ?? true,
    transformer: entry.transformer ?? '',
    transformerDisplay: entry.transformer_display ?? false,
    actions: Object.entries(entry.actions ?? {}).map(([aid, a]) => {
      const aExec = a.exec ?? ({} as AppExecSpec)
      return {
        id: aid,
        name: typeof a.name === 'string' ? a.name : '',
        icon: a.icon ?? '',
        execType: aExec.type ?? 'custom',
        execCwd: aExec.cwd ?? '',
        execCommand: (aExec.command ?? []).join(' '),
        risk: a.risk ?? 'low',
        terminal: aExec.terminal ?? false,
        background: aExec.background ?? false,
        rootFlag: aExec.root ?? false,
        stepsText: (a.steps ?? []).map((s) => s.command.join(' ')).join('\n'),
        localized: a.localized ?? {}
      }
    })
  }
  editOpen.value = true
}

function addActionRow(): void {
  if (!form.value) return
  const used = new Set(form.value.actions.map((a) => a.id))
  let n = form.value.actions.length + 1
  let id = `action-${n}`
  while (used.has(id)) {
    n++
    id = `action-${n}`
  }
  form.value.actions.push({
    id,
    name: '',
    icon: '',
    execType: 'custom',
    execCwd: '{self}',
    execCommand: '',
    risk: 'medium',
    terminal: false,
    background: false,
    rootFlag: false,
    stepsText: ''
  })
}

function removeActionRow(i: number): void {
  form.value?.actions.splice(i, 1)
}

/** Set a localized field value on a form's localized map. */
function setLocalized(
  f: { localized: Record<string, Record<string, string | undefined>> },
  langCode: string,
  field: string,
  value: string
): void {
  if (!f.localized[langCode]) f.localized[langCode] = {}
  f.localized[langCode][field] = value || undefined
}

/** Pick an image via the native dialog and store it as a file:// icon. */
async function browseIcon(actionIndex?: number): Promise<void> {
  if (!form.value) return
  const path = await window.cockpit.pickFile({
    title: translate(uiLang.value, 'dialog.selectIcon'),
    filters: [
      {
        name: translate(uiLang.value, 'dialog.filterImages'),
        extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg', 'ico']
      }
    ]
  })
  if (!path) return
  const v = `file/${path}`
  if (actionIndex === undefined) {
    form.value.icon = v
  } else {
    const a = form.value.actions[actionIndex]
    if (a) a.icon = v
  }
}

/** Convert an action editor row back into a persisted AppAction. */
function buildAction(a: ActionForm): AppAction {
  const cwd = a.execCwd || undefined
  const steps = a.stepsText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  if (steps.length) {
    const seq: AppExecSpec[] = steps.map((line) => ({
      type: 'custom',
      command: line.split(/\s+/),
      cwd
    }))
    const last: AppExecSpec = { ...seq[seq.length - 1] }
    // Intermediate steps run headless + awaited; only the last may open a
    // terminal / escalate / run as a background task. (terminal/root flags on
    // custom specs are honored by buildArgv in the launcher.)
    if (a.terminal) last.terminal = true
    if (a.rootFlag) last.root = true
    if (a.background) last.background = true
    seq[seq.length - 1] = last
    return {
      name: a.name.trim() || a.id.trim(),
      icon: a.icon.trim() || undefined,
      exec: last,
      steps: seq,
      risk: a.risk as RiskLevel,
      localized: a.localized && Object.keys(a.localized).length ? a.localized : undefined
    }
  }
  return {
    name: a.name.trim() || a.id.trim(),
    icon: a.icon.trim() || undefined,
    exec: {
      type: a.execType as AppAction['exec']['type'],
      command: a.execCommand.trim() ? a.execCommand.trim().split(/\s+/) : [],
      cwd: a.execCwd || undefined,
      terminal: a.terminal,
      background: a.background,
      root: a.rootFlag
    },
    risk: a.risk as RiskLevel,
    localized: a.localized && Object.keys(a.localized).length ? a.localized : undefined
  }
}

async function saveEdit(): Promise<void> {
  if (!form.value) return
  editBusy.value = true
  try {
    const f = form.value
    const actions: Record<string, AppAction> = Object.fromEntries(
      f.actions
        .filter((a) => a.id.trim() && (a.name.trim() || a.execCommand.trim() || a.stepsText.trim()))
        .map((a) => [a.id.trim(), buildAction(a)])
    )
    await window.cockpit.updateEntry(f.root, f.id, {
      name: f.name,
      alias: f.alias || undefined,
      description: f.description || undefined,
      icon: f.icon || undefined,
      localized: Object.keys(f.localized).length ? f.localized : undefined,
      tags: f.tags
        .split(/[,，]/)
        .map((t) => t.trim())
        .filter(Boolean),
      exec: {
        type: f.execType as AppEntry['exec']['type'],
        command: f.execCommand.trim() ? f.execCommand.trim().split(/\s+/) : [],
        cwd: f.execCwd || undefined,
        terminal: f.terminal,
        background: f.background,
        root: f.rootFlag
      },
      actions: Object.keys(actions).length ? actions : undefined,
      security: {
        risk: f.risk as RiskLevel,
        note: f.note || undefined,
        acknowledged: apps.value[f.id]?.security?.acknowledged ?? false
      },
      transformer: f.transformer.trim() || undefined,
      transformer_display: f.transformerDisplay,
      managed: f.managed
    })
    editOpen.value = false
    await load()
  } finally {
    editBusy.value = false
  }
}

async function deleteEntry(): Promise<void> {
  if (!form.value) return
  editOpen.value = false
  await window.cockpit.deleteEntry(form.value.root, form.value.id)
  await load()
}

// ---------------------------------------------------------------------------
// New entry
// ---------------------------------------------------------------------------
function openNew(): void {
  newForm.value = {
    root: roots.value[0]?.path ?? '',
    id: '',
    name: '',
    path: '',
    description: '',
    icon: '',
    localized: {},
    execType: 'custom',
    execCwd: '{self}',
    execCommand: '',
    risk: 'low',
    terminal: false,
    background: false,
    rootFlag: false,
    createDir: false
  }
  newOpen.value = true
}

async function saveNew(): Promise<void> {
  if (!newForm.value) return
  const f = newForm.value
  if (!f.root || !f.name.trim()) return
  newBusy.value = true
  try {
    const id = f.id.trim() || slugify(f.path.trim() || f.name.trim())
    await window.cockpit.createEntry(
      f.root,
      id,
      {
        name: f.name.trim(),
        description: f.description || undefined,
        icon: f.icon.trim() || undefined,
        localized: Object.keys(f.localized).length ? f.localized : undefined,
        path: f.path.trim() || id,
        exec: {
          type: f.execType as AppEntry['exec']['type'],
          command: f.execCommand.trim() ? f.execCommand.trim().split(/\s+/) : [],
          cwd: f.execCwd || undefined,
          terminal: f.terminal,
          background: f.background,
          root: f.rootFlag
        },
        security: { risk: f.risk as RiskLevel },
        managed: true
      },
      { mkdir: f.createDir }
    )
    newOpen.value = false
    await load()
  } finally {
    newBusy.value = false
  }
}

// ---------------------------------------------------------------------------
// Roots
// ---------------------------------------------------------------------------
async function removeRoot(path: string): Promise<void> {
  await window.cockpit.removeRoot(path)
  await load()
}

async function addRoot(): Promise<void> {
  if (!newRootPath.value.trim()) return
  await window.cockpit.addRoot(newRootPath.value.trim())
  newRootPath.value = ''
  newRootOpen.value = false
  await load()
}

/** Pick a search-root directory via the native dialog. */
async function pickNewRoot(): Promise<void> {
  const path = await window.cockpit.pickFile({
    title: translate(uiLang.value, 'dialog.selectDir'),
    directory: true
  })
  if (!path) return
  newRootPath.value = path
}

/** Pick a directory or script for the new entry's main path. */
async function browseNewPath(): Promise<void> {
  if (!newForm.value) return
  const path = await window.cockpit.pickFile({
    title: translate(uiLang.value, 'dialog.selectPath'),
    any: true
  })
  if (!path) return
  newForm.value.path = path
}

/** Pick an image for the new entry's icon. */
async function browseNewIcon(): Promise<void> {
  if (!newForm.value) return
  const path = await window.cockpit.pickFile({
    title: translate(uiLang.value, 'dialog.selectIcon'),
    filters: [
      {
        name: translate(uiLang.value, 'dialog.filterImages'),
        extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg', 'ico']
      }
    ]
  })
  if (!path) return
  newForm.value.icon = `file/${path}`
}

let unsub: (() => void) | null = null

// ---------------------------------------------------------------------------
// Launch flow — risk confirm + live transformer modal. Owned by this ability:
// the shell just activates us with a `{ root, id, actionId? }` target and we
// run the same flow as the card buttons (confirm → launch → transformer).
// ---------------------------------------------------------------------------
const confirmOpen = ref(false)
const ackNow = ref(false)
const pendingLaunch = shallowRef<{
  root: string
  id: string
  entry: AppEntry
  actionId?: string
  action?: AppAction
} | null>(null)

const RISK_LEVEL: Record<RiskLevel, number> = { low: 0, medium: 1, high: 2 }

function riskNeedsConfirm(entry: AppEntry, action?: AppAction): boolean {
  const level = RISK_LEVEL[action?.risk ?? entry.security?.risk ?? 'low']
  // Only medium/high risk needs confirmation (unless already acknowledged).
  return level >= RISK_LEVEL.medium && !entry.security?.acknowledged
}

function effectiveEntry(entry: AppEntry, action?: AppAction): AppEntry {
  if (!action?.risk) return entry
  return { ...entry, security: { ...entry.security, risk: action.risk } }
}

async function runLaunch(
  root: string,
  id: string,
  entry: AppEntry,
  action?: AppAction,
  actionId?: string
): Promise<void> {
  const res =
    actionId && action
      ? await window.cockpit.command('launch.action', { root, id, action: actionId })
      : await window.cockpit.command('launch.run', { root, id })
  openTransformer(res as LaunchResult, entry)
}

function launchEntry(root: string, id: string, entry: AppEntry): void {
  if (riskNeedsConfirm(entry)) {
    pendingLaunch.value = { root, id, entry }
    ackNow.value = false
    confirmOpen.value = true
    return
  }
  void runLaunch(root, id, entry)
}

function launchEntryAction(
  root: string,
  id: string,
  entry: AppEntry,
  actionId: string,
  action: AppAction
): void {
  if (riskNeedsConfirm(effectiveEntry(entry, action), action)) {
    pendingLaunch.value = { root, id, entry, actionId, action }
    ackNow.value = false
    confirmOpen.value = true
    return
  }
  void runLaunch(root, id, entry, action, actionId)
}

async function doLaunch(): Promise<void> {
  const p = pendingLaunch.value
  if (!p) return
  confirmOpen.value = false
  if (ackNow.value) {
    await window.cockpit.command('apps.update', {
      root: p.root,
      id: p.id,
      patch: { security: { ...(p.entry.security ?? {}), acknowledged: true } }
    })
  }
  await runLaunch(p.root, p.id, p.entry, p.action, p.actionId)
}

const pendingRisk = computed<RiskLevel>(() => {
  const p = pendingLaunch.value
  if (!p) return 'medium'
  return (p.action?.risk ?? p.entry.security?.risk ?? 'medium') as RiskLevel
})

const pendingTitle = computed(() => {
  const p = pendingLaunch.value
  if (!p) return ''
  return p.action ? `${p.entry.name} · ${p.action.name}` : p.entry.name
})

// -- live output transformer modal -----------------------------------------
const transformerOpen = ref(false)
const transformerEntry = shallowRef<AppEntry | null>(null)
const transformerPid = ref<number | null>(null)

function openTransformer(res: LaunchResult | void, entry: AppEntry): void {
  if (!res || !res.ok) return
  // A launch converted into a background task → surface the global panel.
  if (res.taskId) {
    openBt()
    return
  }
  if (!res.monitor || !entry.transformer || !entry.transformer_display) return
  transformerEntry.value = entry
  transformerPid.value = res.pid ?? null
  transformerOpen.value = true
}

/** Shell quick-launch entry point: target = `{ root, id, actionId? }`. */
function onActivate(target: unknown): void {
  const t = (target ?? {}) as { root?: string; id?: string; actionId?: string }
  const rootArg = t.root
  const idArg = t.id
  if (!rootArg || !idArg) return
  void window.cockpit.command('apps.get', { root: rootArg, id: idArg }).then((r) => {
    const entry = r as AppEntry | null
    if (!entry) return
    const root = entry.root ?? rootArg
    const action = t.actionId ? entry.actions?.[t.actionId] : undefined
    if (t.actionId && action) launchEntryAction(root, idArg, entry, t.actionId, action)
    else launchEntry(root, idArg, entry)
  })
}

onMounted(() => {
  load()
  unsub = window.cockpit.on('cockpit:apps-changed', () => load(true))
})

onBeforeUnmount(() => unsub?.())

/** Export the app registry as markdown (name/desc/path/exec/risk/tags/actions). */
function toMarkdown(): string {
  const lines: string[] = [translate(uiLang.value, 'apps.mdHeading')]
  if (roots.value.length) {
    lines.push(
      translateTemplate(uiLang.value, 'apps.mdRoots', {
        paths: roots.value.map((r) => `\`${r.path}\``).join(' · ')
      })
    )
    lines.push('')
  }
  for (const { id, entry } of entries.value) {
    const name = localize(entry, 'name', uiLang.value) || entry.name
    const missing = entry.missing ? ` _(${translate(uiLang.value, 'apps.mdMissing')})_` : ''
    lines.push(`- **${name}**${missing} — ${entry.description || entry.path}`)
    lines.push(`  - ID: \`${id}\` · Path: \`${entry.path}\``)
    if (entry.exec.command.length)
      lines.push(
        `  - ${translate(uiLang.value, 'apps.mdExec')}: \`${entry.exec.command.join(' ')}\``
      )
    const risk = entry.security?.risk
    if (risk && risk !== 'low')
      lines.push(`  - ${translate(uiLang.value, 'apps.mdRisk')}: **${risk}**`)
    const tags = entryTags(entry)
    if (tags.length) lines.push(`  - ${translate(uiLang.value, 'apps.mdTags')}: ${tags.join(', ')}`)
    const acts = Object.entries(entry.actions ?? {})
    if (acts.length) {
      lines.push(`  - ${translate(uiLang.value, 'apps.mdActions')}:`)
      for (const [aid, a] of acts) {
        const cmd = a.exec?.command?.join(' ') ?? ''
        lines.push(`    - **${a.name || aid}**${cmd ? ` — \`${cmd}\`` : ''}`)
      }
    }
  }
  if (entries.value.length === 0) lines.push(`- ${translate(uiLang.value, 'apps.empty')}`)
  return lines.join('\n')
}

defineExpose({ toMarkdown, onActivate })
</script>

<template>
  <KitPage mode="document" max-width="none" :gutter="false">
    <KitToolbar
      :title="translate(uiLang, 'apps.heading')"
      :subtitle="translate(uiLang, 'apps.subtitle')"
    >
      <template #actions>
        <KitButton variant="secondary" icon="mdi-folder-search" @click="newRootOpen = true">
          {{ translate(uiLang, 'apps.addDir') }}
        </KitButton>
        <KitButton variant="primary" icon="mdi-plus" @click="openNew">
          {{ translate(uiLang, 'apps.addApp') }}
        </KitButton>
      </template>
    </KitToolbar>

    <div class="d-flex flex-wrap align-center ga-3 mb-3">
      <KitTextField
        v-model="searchText"
        size="sm"
        prefix-icon="mdi-magnify"
        :placeholder="translate(uiLang, 'apps.search')"
        clearable
        class="apps-search"
        @clear="searchText = ''"
      />
      <div class="d-flex flex-wrap align-center ga-2 flex-grow-1">
        <KitChip
          interactive
          :active="activeTag === ''"
          :tone="activeTag === '' ? 'primary' : 'neutral'"
          @click="activeTag = ''"
        >
          {{ translate(uiLang, 'apps.all') }}
        </KitChip>
        <KitChip
          v-for="t in allTags"
          :key="t"
          interactive
          :active="activeTag === t"
          :tone="activeTag === t ? 'primary' : 'neutral'"
          @click="activeTag = activeTag === t ? '' : t"
        >
          {{ t }}
        </KitChip>
      </div>
      <KitCheckbox v-model="showMissing" :label="translate(uiLang, 'apps.showMissing')" />
    </div>

    <div class="d-flex flex-wrap ga-2 mb-3">
      <KitChip
        v-for="r in roots"
        :key="r.path"
        size="inline"
        variant="outline"
        closable
        @close="removeRoot(r.path)"
      >
        {{ r.path }}
      </KitChip>
      <KitChip
        v-if="roots.length === 0"
        size="inline"
        tone="warning"
        interactive
        icon="mdi-folder-alert-outline"
        @click="newRootOpen = true"
      >
        {{ translate(uiLang, 'apps.noRoots') }}
      </KitChip>
    </div>

    <LoadingBar :loading="loading" />

    <KitGrid v-if="filtered.length > 0" :min-col="280" :gap="12">
      <KitCard
        v-for="{ id, entry } in filtered"
        :key="id"
        variant="surface"
        padding="md"
        :class="entry.missing ? 'opacity-60' : ''"
        class="app-card card-fill"
      >
        <div class="d-flex align-start ga-3 flex-grow-1">
          <div class="app-avatar">
            <AbilityIcon
              :icon="entry.icon && entry.icon !== 'auto' ? entry.icon : null"
              :size="22"
            />
          </div>
          <div class="flex-grow-1 min-width-0">
            <div class="d-flex align-center ga-2 flex-wrap">
              <KitProse class="font-weight-medium text-truncate">
                {{ localize(entry, 'name', uiLang) || entry.name }}
              </KitProse>
              <v-icon
                v-if="entry.security?.risk === 'high'"
                color="error"
                size="small"
                :title="translate(uiLang, 'apps.highRisk')"
              >
                mdi-shield-alert-outline
              </v-icon>
              <KitChip v-if="entry.missing" size="inline" tone="neutral">
                {{ translate(uiLang, 'apps.missing') }}
              </KitChip>
            </div>
            <KitCaption class="text-truncate mt-1">
              {{ localize(entry, 'description', uiLang) || entry.description || entry.path }}
            </KitCaption>
            <div v-if="entryTags(entry).length" class="d-flex flex-wrap gap-1 mt-2">
              <KitChip v-for="t in entryTags(entry)" :key="t" size="inline" tone="neutral">
                {{ t }}
              </KitChip>
            </div>
          </div>
        </div>
        <template #footer>
          <div class="d-flex align-center justify-space-between ga-2 flex-wrap w-100">
            <KitButton variant="ghost" size="sm" icon="mdi-pencil" @click="openEdit(id)">
              {{ translate(uiLang, 'apps.edit') }}
            </KitButton>
            <div class="d-flex ga-2 justify-end flex-wrap">
              <KitButton
                :variant="riskBtn(entry).variant"
                size="sm"
                icon="mdi-play"
                :disabled="entry.missing"
                @click="launchEntry(entry.root ?? '', id, entry)"
              >
                {{ translate(uiLang, 'apps.launch') }}
              </KitButton>
              <KitButton
                v-for="[aid, act] in actionList(entry)"
                :key="aid"
                :variant="riskBtn(entry, act).variant"
                size="sm"
                :disabled="entry.missing"
                @click="launchEntryAction(entry.root ?? '', id, entry, aid, act)"
              >
                <AbilityIcon v-if="act.icon" :icon="act.icon" :size="16" />
                {{ act.name || aid }}
              </KitButton>
            </div>
          </div>
        </template>
      </KitCard>
    </KitGrid>

    <KitEmpty
      v-if="filtered.length === 0"
      icon="mdi-apps"
      :title="translate(uiLang, 'apps.empty')"
      :text="translate(uiLang, 'apps.emptyText')"
      class="mt-6"
    />

    <!-- Add search root -->
    <KitModal
      v-model="newRootOpen"
      :max-width="440"
      :title="translate(uiLang, 'apps.addRootTitle')"
    >
      <KitTextField
        v-model="newRootPath"
        size="sm"
        :label="translate(uiLang, 'apps.absolutePath')"
        placeholder="/home/aaaa0ggmc/Apps"
      >
        <template #append>
          <KitButton
            icon-only
            size="sm"
            variant="ghost"
            icon="mdi-folder-open"
            :title="translate(uiLang, 'apps.selectDir')"
            @click="pickNewRoot"
          />
        </template>
      </KitTextField>
      <template #footer>
        <KitButton variant="ghost" @click="newRootOpen = false">
          {{ translate(uiLang, 'apps.cancel') }}
        </KitButton>
        <KitButton variant="primary" @click="addRoot">
          {{ translate(uiLang, 'apps.add') }}
        </KitButton>
      </template>
    </KitModal>

    <!-- New entry -->
    <KitModal v-model="newOpen" :max-width="580" :title="translate(uiLang, 'apps.addEntryTitle')">
      <div v-if="newForm" class="d-flex flex-column ga-3">
        <KitSelect
          v-model="newForm.root"
          size="sm"
          :items="roots.map((r) => r.path)"
          :label="translate(uiLang, 'apps.storeDir')"
        />
        <KitTextField v-model="newForm.name" size="sm" :label="translate(uiLang, 'apps.name')" />
        <KitTextField v-model="newForm.id" size="sm" :label="translate(uiLang, 'apps.idAuto')" />
        <KitTextField v-model="newForm.path" size="sm" :label="translate(uiLang, 'apps.path')">
          <template #append>
            <KitButton
              icon-only
              size="sm"
              variant="ghost"
              icon="mdi-folder-open"
              :title="translate(uiLang, 'apps.selectPath')"
              @click="browseNewPath"
            />
          </template>
        </KitTextField>
        <KitTextField
          v-model="newForm.description"
          size="sm"
          :label="translate(uiLang, 'apps.description')"
        />
        <KitTextField v-model="newForm.icon" size="sm" :label="translate(uiLang, 'apps.icon')">
          <template #append>
            <KitButton
              icon-only
              size="sm"
              variant="ghost"
              icon="mdi-folder-image"
              :title="translate(uiLang, 'apps.selectIcon')"
              @click="browseNewIcon"
            />
          </template>
        </KitTextField>
        <KitGrid :min-col="200" :gap="10">
          <KitSelect
            v-model="newForm.execType"
            size="sm"
            :items="EXEC_TYPES"
            :label="translate(uiLang, 'apps.execType')"
          />
          <KitSelect
            v-model="newForm.risk"
            size="sm"
            :items="['low', 'medium', 'high']"
            :label="translate(uiLang, 'apps.risk')"
          />
        </KitGrid>
        <KitTextField
          v-model="newForm.execCommand"
          size="sm"
          :label="translate(uiLang, 'apps.command')"
        />
        <div class="d-flex flex-wrap align-center ga-4">
          <KitSwitch v-model="newForm.terminal" :label="translate(uiLang, 'apps.terminal')" />
          <KitSwitch v-model="newForm.background" :label="translate(uiLang, 'apps.background')" />
          <KitCheckbox v-model="newForm.createDir" :label="translate(uiLang, 'apps.createDir')" />
        </div>
        <details class="multilang-details">
          <summary class="multilang-summary">{{ translate(uiLang, 'apps.multilang') }}</summary>
          <div class="d-flex flex-column ga-3 mt-2">
            <div
              v-for="lang in availableLanguages"
              :key="lang.code"
              class="d-flex flex-column ga-2"
            >
              <KitCaption class="font-weight-medium">{{ lang.label }}</KitCaption>
              <KitTextField
                size="sm"
                :model-value="newForm.localized[lang.code]?.name ?? ''"
                :label="translate(uiLang, 'apps.name')"
                @update:model-value="setLocalized(newForm, lang.code, 'name', $event)"
              />
              <KitTextField
                size="sm"
                :model-value="newForm.localized[lang.code]?.description ?? ''"
                :label="translate(uiLang, 'apps.description')"
                @update:model-value="setLocalized(newForm, lang.code, 'description', $event)"
              />
            </div>
          </div>
        </details>
      </div>
      <template #footer>
        <KitButton variant="ghost" @click="newOpen = false">
          {{ translate(uiLang, 'apps.cancel') }}
        </KitButton>
        <KitButton variant="primary" :loading="newBusy" @click="saveNew">
          {{ translate(uiLang, 'apps.create') }}
        </KitButton>
      </template>
    </KitModal>

    <!-- Edit entry -->
    <KitModal
      v-model="editOpen"
      :max-width="660"
      :title="translateTemplate(uiLang, 'apps.editTitle', { name: form?.name || '' })"
    >
      <div v-if="form" class="d-flex flex-column ga-3">
        <KitTextField v-model="form.name" size="sm" :label="translate(uiLang, 'apps.name')" />
        <KitTextField v-model="form.alias" size="sm" :label="translate(uiLang, 'apps.alias')" />
        <KitTextField
          v-model="form.description"
          size="sm"
          :label="translate(uiLang, 'apps.description')"
        />
        <div class="d-flex align-end ga-3">
          <div class="flex-grow-1 min-width-0">
            <KitTextField v-model="form.icon" size="sm" :label="translate(uiLang, 'apps.icon')">
              <template #append>
                <KitButton
                  icon-only
                  size="sm"
                  variant="ghost"
                  icon="mdi-folder-image"
                  :title="translate(uiLang, 'apps.selectIcon')"
                  @click="browseIcon()"
                />
              </template>
            </KitTextField>
            <KitCaption class="mt-1">{{ translate(uiLang, 'apps.iconHint') }}</KitCaption>
          </div>
          <div class="app-avatar">
            <AbilityIcon :icon="form.icon || null" :size="22" />
          </div>
        </div>
        <KitTextField v-model="form.tags" size="sm" :label="translate(uiLang, 'apps.tags')" />

        <KitDivider />

        <KitTitle level="sub">{{ translate(uiLang, 'apps.mainAction') }}</KitTitle>
        <KitGrid :min-col="200" :gap="10">
          <KitSelect
            v-model="form.execType"
            size="sm"
            :items="EXEC_TYPES"
            :label="translate(uiLang, 'apps.execType')"
          />
          <KitTextField v-model="form.execCwd" size="sm" :label="translate(uiLang, 'apps.cwd')" />
        </KitGrid>
        <KitTextField
          v-model="form.execCommand"
          size="sm"
          :label="translate(uiLang, 'apps.command')"
        />
        <KitGrid :min-col="200" :gap="10">
          <KitSelect
            v-model="form.risk"
            size="sm"
            :items="['low', 'medium', 'high']"
            :label="translate(uiLang, 'apps.risk')"
          />
          <KitTextField v-model="form.note" size="sm" :label="translate(uiLang, 'apps.riskNote')" />
        </KitGrid>
        <div class="d-flex flex-wrap ga-4">
          <KitSwitch v-model="form.terminal" :label="translate(uiLang, 'apps.terminal')" />
          <KitSwitch v-model="form.background" :label="translate(uiLang, 'apps.background')" />
          <KitSwitch v-model="form.rootFlag" :label="translate(uiLang, 'apps.rootRun')" />
        </div>

        <KitDivider />

        <div class="d-flex align-center justify-space-between ga-2 flex-wrap">
          <KitTitle level="sub">{{ translate(uiLang, 'apps.transformerSection') }}</KitTitle>
          <KitSwitch
            v-model="form.transformerDisplay"
            :label="translate(uiLang, 'apps.transformerToggle')"
          />
        </div>
        <KitTextarea
          v-model="form.transformer"
          mono
          :rows="3"
          :label="translate(uiLang, 'apps.transformerInput')"
        />
        <KitCaption>{{ translate(uiLang, 'apps.transformerHint') }}</KitCaption>

        <KitDivider />

        <div class="d-flex align-center justify-space-between ga-2 flex-wrap">
          <KitTitle level="sub">{{ translate(uiLang, 'apps.actionsSection') }}</KitTitle>
          <KitButton variant="secondary" size="sm" icon="mdi-plus" @click="addActionRow">
            {{ translate(uiLang, 'apps.addAction') }}
          </KitButton>
        </div>
        <KitCard
          v-for="(a, i) in form.actions"
          :key="a.id || i"
          variant="subtle"
          padding="sm"
          class="action-editor"
        >
          <div class="d-flex flex-column ga-2">
            <div class="d-flex align-end ga-2 flex-wrap">
              <KitTextField
                v-model="a.id"
                size="sm"
                :label="translate(uiLang, 'apps.actionId')"
                class="flex-grow-1 action-field"
              />
              <KitTextField
                v-model="a.name"
                size="sm"
                :label="translate(uiLang, 'apps.actionName')"
                class="flex-grow-1 action-field"
              />
              <KitTextField
                v-model="a.icon"
                size="sm"
                :label="translate(uiLang, 'apps.actionIcon')"
                class="flex-grow-1 action-field"
              >
                <template #append>
                  <KitButton
                    icon-only
                    size="sm"
                    variant="ghost"
                    icon="mdi-folder-image"
                    :title="translate(uiLang, 'apps.selectIcon')"
                    @click="browseIcon(i)"
                  />
                </template>
              </KitTextField>
              <KitButton
                icon-only
                size="sm"
                variant="danger"
                icon="mdi-delete"
                @click="removeActionRow(i)"
              />
            </div>
            <KitGrid :min-col="180" :gap="8">
              <KitSelect
                v-model="a.execType"
                size="sm"
                :items="EXEC_TYPES"
                :label="translate(uiLang, 'apps.actionExecType')"
              />
              <KitTextField
                v-model="a.execCommand"
                size="sm"
                :label="translate(uiLang, 'apps.actionCommand')"
              />
              <KitTextField
                v-model="a.execCwd"
                size="sm"
                :label="translate(uiLang, 'apps.actionCwd')"
              />
              <KitSelect
                v-model="a.risk"
                size="sm"
                :items="['low', 'medium', 'high']"
                :label="translate(uiLang, 'apps.actionRisk')"
              />
            </KitGrid>
            <div class="d-flex flex-wrap ga-4">
              <KitSwitch v-model="a.terminal" :label="translate(uiLang, 'apps.actionTerminal')" />
              <KitSwitch
                v-model="a.background"
                :label="translate(uiLang, 'apps.actionBackground')"
              />
              <KitSwitch v-model="a.rootFlag" :label="translate(uiLang, 'apps.actionRoot')" />
            </div>
            <KitTextarea
              v-model="a.stepsText"
              :rows="2"
              :label="translate(uiLang, 'apps.actionSteps')"
            />
          </div>
        </KitCard>
        <KitCaption v-if="form.actions.length === 0">
          {{ translate(uiLang, 'apps.noActions') }}
        </KitCaption>
        <details class="multilang-details">
          <summary class="multilang-summary">{{ translate(uiLang, 'apps.multilang') }}</summary>
          <div class="d-flex flex-column ga-3 mt-2">
            <div
              v-for="lang in availableLanguages"
              :key="lang.code"
              class="d-flex flex-column ga-2"
            >
              <KitCaption class="font-weight-medium">{{ lang.label }}</KitCaption>
              <KitTextField
                size="sm"
                :model-value="form.localized[lang.code]?.name ?? ''"
                :label="translate(uiLang, 'apps.name')"
                @update:model-value="setLocalized(form, lang.code, 'name', $event)"
              />
              <KitTextField
                size="sm"
                :model-value="form.localized[lang.code]?.description ?? ''"
                :label="translate(uiLang, 'apps.description')"
                @update:model-value="setLocalized(form, lang.code, 'description', $event)"
              />
            </div>
          </div>
        </details>
      </div>
      <template #footer>
        <div class="d-flex align-center justify-space-between w-100 ga-2 flex-wrap">
          <KitButton variant="danger" icon="mdi-delete" @click="deleteEntry">
            {{ translate(uiLang, 'apps.delete') }}
          </KitButton>
          <div class="d-flex align-center ga-2">
            <KitButton variant="ghost" @click="editOpen = false">
              {{ translate(uiLang, 'apps.cancel') }}
            </KitButton>
            <KitButton variant="primary" :loading="editBusy" @click="saveEdit">
              {{ translate(uiLang, 'apps.save') }}
            </KitButton>
          </div>
        </div>
      </template>
    </KitModal>

    <!-- Confirm-before-launch dialog -->
    <KitModal
      v-model="confirmOpen"
      :max-width="480"
      icon="mdi-shield-alert-outline"
      :title="translateTemplate(uiLang, 'confirm.title', { name: pendingTitle })"
    >
      <div class="d-flex flex-column ga-3">
        <KitAlert
          v-if="pendingLaunch?.entry.security?.auto_note || pendingLaunch?.entry.security?.note"
          :tone="pendingRisk === 'high' ? 'error' : 'warning'"
        >
          <template v-if="pendingLaunch?.entry.security?.auto_note">
            {{ translate(uiLang, 'confirm.detected') }}
            {{ pendingLaunch.entry.security.auto_note }}
          </template>
          <div v-if="pendingLaunch?.entry.security?.note">
            {{ translate(uiLang, 'confirm.note') }} {{ pendingLaunch.entry.security.note }}
          </div>
        </KitAlert>
        <KitProse class="d-flex align-center ga-2 flex-wrap">
          <span>{{
            translateTemplate(uiLang, 'confirm.aboutToLaunch', { name: pendingTitle })
          }}</span>
          <KitChip size="inline" :tone="pendingRisk === 'high' ? 'error' : 'warning'">
            {{ pendingRisk }}
          </KitChip>
        </KitProse>
        <KitCheckbox v-model="ackNow" :label="translate(uiLang, 'confirm.ack')" />
      </div>
      <template #footer>
        <KitButton variant="ghost" @click="confirmOpen = false">
          {{ translate(uiLang, 'confirm.cancel') }}
        </KitButton>
        <KitButton variant="primary" @click="doLaunch">
          {{ translate(uiLang, 'confirm.launch') }}
        </KitButton>
      </template>
    </KitModal>

    <!-- Live output transformer modal -->
    <TransformerModal v-model="transformerOpen" :entry="transformerEntry" :pid="transformerPid" />
  </KitPage>
</template>

<style scoped>
.gap-1 {
  gap: 4px;
}
.opacity-60 {
  opacity: 0.6;
}
.min-width-0 {
  min-width: 0;
}
.apps-search {
  width: 240px;
  max-width: 100%;
}
.app-card {
  min-height: 168px;
}
.app-avatar {
  width: 40px;
  height: 40px;
  border-radius: var(--kit-radius-md);
  background: rgba(var(--v-theme-surface-variant), 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.action-editor {
  border-style: dashed;
}
.action-field {
  min-width: 120px;
}
.multilang-details {
  border: 1px solid var(--kit-control-border);
  border-radius: var(--kit-radius-md);
  padding: 10px 12px;
}
.multilang-summary {
  cursor: pointer;
  font-size: var(--kit-text-body);
  font-weight: 500;
  color: rgb(var(--v-theme-on-surface));
}
</style>
