<script setup lang="ts">
/**
 * 设置 → 助手：助手列表 → 某个助手的详情（基本 / 提示词 / 插件 / MCP / 上下文 / 执行策略）。
 * 详情里的各页复用现有设置分区，传入 scopedConfig() 包出来的「助手视图」：
 * 读写插件开关等字段时落到这个助手上，服务商 / MCP 服务器列表等仍是全局的。
 */
import { useI18n } from '@ui/i18n'
import {
  KitButton,
  KitChip,
  KitDivider,
  KitHint,
  KitModal,
  KitSelect,
  KitTextField,
  useKitSurface
} from '@ui/kit'
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { useScrollMemory } from '@ui/composables/scroll-memory'
import { YAYA_SETTINGS_NAV_KEY, type YayaSettingsNav } from './shared'
import type {
  ReasoningEffort,
  SearchMode,
  WorkflowInfo,
  YayaAssistant,
  YayaConfig
} from '../../types'
import { assistantFromDefaults } from '../../assistants'
import { modelMonogram } from '../../profile'
import AvatarBadge from '../AvatarBadge.vue'
import AssistantSection from './AssistantSection.vue'
import ContextSection from './ContextSection.vue'
import PluginsSection from './PluginsSection.vue'
import PolicySection from './PolicySection.vue'
import ProfileSection from './ProfileSection.vue'
import { scopedConfig } from './assistant-scope'

defineOptions({ name: 'cockpit-yaya-settings-assistants' })
/* eslint-disable vue/no-mutating-props -- 与其他设置分区一样直接改外壳持有的配置对象 */

const props = defineProps<{ config: YayaConfig }>()

const lang = inject('cockpit:lang', ref('zh')) as Ref<string>
const { t, te } = useI18n(lang)

type Page = 'basic' | 'prompt' | 'plugins' | 'mcp' | 'context' | 'policy'

const assistants = computed<YayaAssistant[]>(() => props.config.assistants ?? [])
const search = ref('')
const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return q
    ? assistants.value.filter((a) => a.assistantName.toLowerCase().includes(q))
    : assistants.value
})

/** 正在看的助手 / 详情里的哪一页（null = 详情首页） */
const selectedId = ref<string | null>(null)
const page = ref<Page | null>(null)
const selected = computed(() => assistants.value.find((a) => a.id === selectedId.value) ?? null)
/** 被删掉了（别处删的 / 撤销）：回到列表 */
watch(selected, (a) => {
  if (!a) {
    selectedId.value = null
    page.value = null
  }
})
const scoped = computed(() => (selected.value ? scopedConfig(props.config, selected.value) : null))

const rootEl = ref<HTMLElement | null>(null)
useScrollMemory(rootEl, () => `${selectedId.value ?? ''}|${page.value ?? ''}`, 'yaya-assistants')

function open(a: YayaAssistant): void {
  selectedId.value = a.id
  page.value = null
}

function back(): void {
  if (page.value) page.value = null
  else selectedId.value = null
}

// 窄屏：头部的「返回」先退出助手的子页 / 详情
const nav = inject<YayaSettingsNav | null>(YAYA_SETTINGS_NAV_KEY, null)
const offBack = nav?.onBack(() => {
  if (!selectedId.value) return false
  back()
  return true
})
onBeforeUnmount(() => offBack?.())

// ---- 列表操作 ----

function newId(): string {
  return 'a-' + crypto.randomUUID().slice(0, 8)
}

function create(): void {
  const a = assistantFromDefaults(props.config, newId(), {
    name: t('yaya.assistants.new_name', '新助手')
  })
  props.config.assistants = [...assistants.value, a]
  open(a)
  page.value = 'basic'
}

function duplicate(a: YayaAssistant): void {
  const copy = JSON.parse(JSON.stringify(a)) as YayaAssistant
  copy.id = newId()
  copy.createdAt = Date.now()
  copy.assistantName = te('yaya.assistants.copy_name', { name: a.assistantName }, '{name} 副本')
    .trim()
    .slice(0, 32)
  props.config.assistants = [...assistants.value, copy]
}

function makeDefault(a: YayaAssistant): void {
  props.config.activeAssistantId = a.id
}

const deleteTarget = ref<YayaAssistant | null>(null)
function doDelete(): void {
  const a = deleteTarget.value
  deleteTarget.value = null
  if (!a || assistants.value.length <= 1) return
  props.config.assistants = assistants.value.filter((x) => x.id !== a.id)
  if (props.config.activeAssistantId === a.id)
    props.config.activeAssistantId = props.config.assistants[0].id
}

// ---- 头像 ----

function avatarOf(a: YayaAssistant): {
  image: string
  monogram: { text: string; hue: number } | null
} {
  const mode = a.profile?.assistantAvatarMode
  return {
    image: mode === 'custom' ? a.profile?.assistantAvatar || '' : '',
    monogram:
      mode === 'model' ? modelMonogram(a.activeModel || props.config.activeModel || 'model') : null
  }
}

function promptPreview(a: YayaAssistant): string {
  return a.systemPrompt.trim().split('\n').slice(0, 2).join(' ').slice(0, 140)
}

// ---- 详情首页的入口 ----

const pages = computed<{ id: Page; icon: string; title: string; sub: string }[]>(() => [
  {
    id: 'basic',
    icon: 'mdi-cog-outline',
    title: t('yaya.assistants.page_basic', '基本设置'),
    sub: t('yaya.assistants.page_basic_sub', '名字、头像、模型与思考强度')
  },
  {
    id: 'prompt',
    icon: 'mdi-message-text-outline',
    title: t('yaya.assistants.page_prompt', '提示词'),
    sub: t('yaya.assistants.page_prompt_sub', '系统提示词与变量')
  },
  {
    id: 'plugins',
    icon: 'mdi-puzzle-outline',
    title: t('yaya.assistants.page_plugins', '插件'),
    sub: t('yaya.assistants.page_plugins_sub', '这个助手能用哪些插件、工具与 Skill')
  },
  {
    id: 'mcp',
    icon: 'mdi-connection',
    title: t('yaya.assistants.page_mcp', 'MCP'),
    sub: t('yaya.assistants.page_mcp_sub', '这个助手能用哪些 MCP 服务器')
  },
  {
    id: 'context',
    icon: 'mdi-archive-arrow-down-outline',
    title: t('yaya.assistants.page_context', '上下文'),
    sub: t('yaya.assistants.page_context_sub', '对话太长时丢弃或压缩较早的消息')
  },
  {
    id: 'policy',
    icon: 'mdi-shield-check-outline',
    title: t('yaya.assistants.page_policy', '执行策略'),
    sub: t('yaya.assistants.page_policy_sub', '工具确认与最大步数')
  }
])
const pageTitle = computed(() => pages.value.find((p) => p.id === page.value)?.title ?? '')

// ---- 基本设置：模型 / 思考强度 / 工作流 ----

const FOLLOW = ''
const modelItems = computed(() => {
  const items: { title: string; subtitle?: string; value: string }[] = [
    {
      title: te(
        'yaya.assistants.model_follow',
        { model: props.config.activeModel || '?' },
        '跟随默认模型（{model}）'
      ),
      value: FOLLOW
    }
  ]
  for (const p of props.config.providers ?? []) {
    if (!p.enabled) continue
    for (const m of p.models) items.push({ title: m, subtitle: p.name, value: `${p.id}\n${m}` })
  }
  return items
})
const modelValue = computed({
  get: () =>
    selected.value?.activeModel
      ? `${selected.value.activeProviderId || props.config.activeProviderId}\n${selected.value.activeModel}`
      : FOLLOW,
  set: (v: string) => {
    const a = selected.value
    if (!a) return
    if (!v) {
      a.activeModel = ''
      a.activeProviderId = ''
      return
    }
    const [pid, ...rest] = v.split('\n')
    a.activeProviderId = pid
    a.activeModel = rest.join('\n')
  }
})

const reasoningItems = computed<{ title: string; value: ReasoningEffort }[]>(() =>
  (['default', 'off', 'low', 'medium', 'high'] as const).map((v) => ({
    value: v,
    title: t(`yaya.reasoning.${v}`, v)
  }))
)

const searchItems = computed<{ title: string; value: SearchMode; subtitle: string }[]>(() => [
  {
    value: 'generic',
    title: t('yaya.search_mode.generic', '插件搜索'),
    subtitle: t(
      'yaya.search_mode.generic_hint',
      'GenericSearch：用网页搜索插件里配置的引擎，作为工具调用'
    )
  },
  {
    value: 'builtin',
    title: t('yaya.search_mode.builtin', '模型内置搜索'),
    subtitle: t(
      'yaya.search_mode.builtin_hint',
      '服务商替模型搜索（如 Gemini Google 搜索），回答下方附来源'
    )
  }
])

const workflows = ref<WorkflowInfo[]>([])
/** 按正在看的助手取工作流（插件注入的只在插件对它启用时出现）；插件开关保存后重取 */
let workflowsSeq = 0
async function loadWorkflows(): Promise<void> {
  const seq = ++workflowsSeq
  try {
    const res = (await window.cockpit.command(
      'yaya.workflows-list',
      selectedId.value ? { assistant: selectedId.value } : {}
    )) as WorkflowInfo[] | { workflows?: WorkflowInfo[] }
    if (seq === workflowsSeq) workflows.value = Array.isArray(res) ? res : (res.workflows ?? [])
  } catch {
    if (seq === workflowsSeq) workflows.value = []
  }
}
watch(selectedId, () => void loadWorkflows())
useKitSurface()
const openMenuId = ref<string | null>(null)
function closeMenu(): void {
  openMenuId.value = null
}
function toggleRowMenu(id: string): void {
  openMenuId.value = openMenuId.value === id ? null : id
}
function pickMakeDefault(a: YayaAssistant): void {
  openMenuId.value = null
  makeDefault(a)
}
function pickDuplicate(a: YayaAssistant): void {
  openMenuId.value = null
  duplicate(a)
}
function pickDelete(a: YayaAssistant): void {
  openMenuId.value = null
  deleteTarget.value = a
}
function onReasoningChange(v: unknown): void {
  if (selected.value) selected.value.reasoningEffort = String(v ?? 'default') as ReasoningEffort
}
function onWorkflowChange(v: unknown): void {
  if (selected.value) selected.value.defaultWorkflow = String(v ?? 'agent')
}
onMounted(() => {
  void loadWorkflows()
  offConfig = window.cockpit.on('cockpit:yaya-config-changed', () => void loadWorkflows())
  document.addEventListener('click', closeMenu)
})
let offConfig: (() => void) | null = null
onBeforeUnmount(() => {
  offConfig?.()
  document.removeEventListener('click', closeMenu)
})
const workflowItems = computed(() => {
  const items = workflows.value.map((w) => ({
    title: w.pluginLabel ? `${w.label} · ${w.pluginLabel}` : w.label,
    value: w.id
  }))
  // 选了的插件工作流现在不可用（插件被关）：照样列出，说明会回落
  const cur = selected.value?.defaultWorkflow
  if (cur && !items.some((i) => i.value === cur))
    items.push({
      title: te('yaya.wf.unavailable', { id: cur }, '{id}（插件未启用，会回落到全局默认）'),
      value: cur
    })
  return items
})
</script>

<template>
  <div ref="rootEl" class="assistants-section d-flex flex-column ga-4">
    <!-- 列表 -->
    <template v-if="!selected">
      <div class="text-caption text-medium-emphasis">
        {{
          t(
            'yaya.assistants.desc',
            '每个助手有自己的名字、提示词、模型、插件与 MCP。新对话用标星的那个，聊天页顶部可以切换。'
          )
        }}
      </div>
      <div class="d-flex align-center ga-2">
        <KitTextField
          v-model="search"
          class="flex-grow-1"
          prefix-icon="mdi-magnify"
          :placeholder="t('yaya.assistants.search', '搜索助手')"
          clearable
        />
        <KitButton variant="tonal" icon="mdi-plus" @click="create">
          {{ t('yaya.assistants.create', '新建') }}
        </KitButton>
      </div>

      <div class="d-flex flex-column ga-2">
        <div
          v-for="a in filtered"
          :key="a.id"
          class="assistant-card d-flex align-center ga-3 rounded-lg"
          role="button"
          tabindex="0"
          :aria-label="a.assistantName"
          @click="open(a)"
          @keydown.enter.prevent="open(a)"
        >
          <AvatarBadge v-bind="avatarOf(a)" :size="44" />
          <div class="min-w-0 flex-grow-1">
            <div class="d-flex align-center ga-2">
              <span class="text-body-1 font-weight-medium text-truncate">{{
                a.assistantName
              }}</span>
              <v-icon
                v-if="config.activeAssistantId === a.id"
                icon="mdi-star"
                color="primary"
                size="16"
                :title="t('yaya.assistants.is_default', '新对话默认用这个助手')"
                :aria-label="t('yaya.assistants.is_default', '新对话默认用这个助手')"
              />
            </div>
            <div class="text-caption text-medium-emphasis text-truncate">
              {{ a.activeModel || t('yaya.assistants.follow_short', '默认模型') }}
            </div>
          </div>
          <div class="assistant-menu-wrap flex-shrink-0" @click.stop>
            <KitButton
              icon-only
              size="sm"
              variant="ghost"
              icon="mdi-dots-vertical"
              :title="t('yaya.assistants.menu', '助手操作')"
              :aria-label="t('yaya.assistants.menu', '助手操作')"
              @click="toggleRowMenu(a.id)"
            />
            <div v-if="openMenuId === a.id" class="assistant-menu-pop kit-popover">
              <button
                v-if="config.activeAssistantId !== a.id"
                type="button"
                class="assistant-menu-item"
                @click="pickMakeDefault(a)"
              >
                <v-icon size="16">mdi-star-outline</v-icon>
                <span>{{ t('yaya.assistants.make_default', '设为新对话默认') }}</span>
              </button>
              <button type="button" class="assistant-menu-item" @click="pickDuplicate(a)">
                <v-icon size="16">mdi-content-copy</v-icon>
                <span>{{ t('yaya.assistants.duplicate', '复制') }}</span>
              </button>
              <button
                v-if="assistants.length > 1"
                type="button"
                class="assistant-menu-item assistant-menu-item--danger"
                @click="pickDelete(a)"
              >
                <v-icon size="16" color="error">mdi-delete-outline</v-icon>
                <span>{{ t('yaya.assistants.delete', '删除') }}</span>
              </button>
            </div>
          </div>
        </div>
        <div v-if="filtered.length === 0" class="text-body-2 text-medium-emphasis text-center py-6">
          {{ t('yaya.assistants.empty_search', '没有匹配的助手') }}
        </div>
      </div>
    </template>

    <!-- 详情 -->
    <template v-else-if="scoped">
      <div v-if="!nav?.narrow.value || page" class="d-flex align-center ga-2">
        <KitButton
          v-if="!nav?.narrow.value"
          variant="ghost"
          class="text-none"
          icon="mdi-chevron-left"
          @click="back"
        >
          {{ page ? selected.assistantName : t('yaya.assistants.back_list', '助手列表') }}
        </KitButton>
        <span v-if="page" class="text-subtitle-1 font-weight-bold text-truncate">{{
          pageTitle
        }}</span>
      </div>

      <!-- 详情首页：头像 + 名字 + 提示词预览 + 各页入口 -->
      <template v-if="!page">
        <div class="detail-head d-flex flex-column align-center ga-2 text-center">
          <AvatarBadge v-bind="avatarOf(selected)" :size="80" />
          <div class="text-h6">{{ selected.assistantName }}</div>
          <div
            v-if="promptPreview(selected)"
            class="text-body-2 text-medium-emphasis prompt-preview"
          >
            {{ promptPreview(selected) }}
          </div>
          <KitButton
            v-if="config.activeAssistantId !== selected.id"
            variant="tonal"
            icon="mdi-star-outline"
            @click="makeDefault(selected)"
          >
            {{ t('yaya.assistants.make_default', '设为新对话默认') }}
          </KitButton>
          <KitChip v-else size="inline" tone="primary" variant="soft" class="chip-pad">
            <v-icon size="14" class="mr-1">mdi-star</v-icon>
            {{ t('yaya.assistants.is_default', '新对话默认用这个助手') }}
          </KitChip>
        </div>
        <div class="d-flex flex-column ga-2">
          <div
            v-for="p in pages"
            :key="p.id"
            class="page-row d-flex align-center ga-3 rounded-lg"
            role="button"
            tabindex="0"
            @click="page = p.id"
            @keydown.enter.prevent="page = p.id"
          >
            <v-icon :icon="p.icon" size="24" color="primary" class="flex-shrink-0" />
            <div class="min-w-0 flex-grow-1">
              <div class="text-body-1 font-weight-medium">{{ p.title }}</div>
              <div class="text-caption text-medium-emphasis">{{ p.sub }}</div>
            </div>
            <v-icon icon="mdi-chevron-right" class="flex-shrink-0" />
          </div>
        </div>
      </template>

      <!-- 基本设置 -->
      <div v-else-if="page === 'basic'" class="d-flex flex-column ga-4">
        <div>
          <KitTextField
            v-model="selected.assistantName"
            :label="t('yaya.settings.assistant_name', '助手名称')"
            :maxlength="32"
          />
          <KitHint class="mt-1 text-right"> {{ selected.assistantName.length }} / 32 </KitHint>
        </div>
        <ProfileSection :config="scoped" part="assistant" />
        <KitDivider />
        <v-select
          v-model="modelValue"
          :items="modelItems"
          :label="t('yaya.assistants.model', '模型')"
          :menu-props="{ contentClass: 'kit-popover' }"
          :hint="
            t(
              'yaya.assistants.model_hint',
              '这个助手的新对话用这个模型；聊天页里换模型也会记到这里'
            )
          "
          persistent-hint
          variant="outlined"
        >
          <template #item="{ props: itemProps, item }">
            <v-list-item v-bind="itemProps" :subtitle="item.raw.subtitle" />
          </template>
        </v-select>
        <KitSelect
          :model-value="selected.reasoningEffort ?? 'default'"
          :items="reasoningItems"
          :label="t('yaya.reasoning.title', '思考强度')"
          @update:model-value="onReasoningChange"
        />
        <v-select
          :model-value="selected.searchMode ?? 'generic'"
          :items="searchItems"
          :label="t('yaya.search_mode.title', '联网搜索')"
          :menu-props="{ contentClass: 'kit-popover' }"
          :hint="
            t(
              'yaya.search_mode.assistant_hint',
              '选「模型内置」时，模型不支持自带搜索就照旧用插件搜索；聊天里也能单独切换'
            )
          "
          persistent-hint
          variant="outlined"
          @update:model-value="(v: SearchMode) => (selected!.searchMode = v)"
        >
          <template #item="{ props: itemProps, item }">
            <v-list-item v-bind="itemProps" :subtitle="item.raw.subtitle" />
          </template>
        </v-select>
        <KitSelect
          v-if="workflowItems.length"
          :model-value="selected.defaultWorkflow ?? 'agent'"
          :items="workflowItems"
          :label="t('yaya.settings.default_workflow', '默认工作流')"
          @update:model-value="onWorkflowChange"
        />
      </div>

      <AssistantSection v-else-if="page === 'prompt'" :config="scoped" prompt-only />
      <PluginsSection
        v-else-if="page === 'plugins'"
        :key="`plugins-${selected.id}`"
        :config="scoped"
        :root-config="config"
        :assistant-id="selected.id"
        :only="['plugins', 'skills']"
      />
      <PluginsSection
        v-else-if="page === 'mcp'"
        :key="`mcp-${selected.id}`"
        :config="scoped"
        :root-config="config"
        :assistant-id="selected.id"
        :only="['mcp']"
      />
      <ContextSection v-else-if="page === 'context'" :config="scoped" />
      <PolicySection v-else-if="page === 'policy'" :config="scoped" assistant-scope />
    </template>

    <KitModal
      :model-value="!!deleteTarget"
      :title="t('yaya.assistants.delete_title', '删除助手')"
      :max-width="400"
      @update:model-value="deleteTarget = null"
    >
      <div class="text-body-2 text-medium-emphasis">
        {{
          te(
            'yaya.assistants.delete_body',
            { name: deleteTarget?.assistantName ?? '' },
            '删除「{name}」？用它的旧对话会改用第一个助手的设置，对话记录不会删除。'
          )
        }}
      </div>
      <template #footer>
        <KitButton variant="ghost" @click="deleteTarget = null">
          {{ t('yaya.sessions.cancel', '取消') }}
        </KitButton>
        <KitButton variant="danger" @click="doDelete">
          {{ t('yaya.assistants.delete', '删除') }}
        </KitButton>
      </template>
    </KitModal>
  </div>
</template>

<style scoped>
.assistants-section {
  width: 100%;
  min-width: 0;
}
.assistant-card,
.page-row {
  min-height: 64px;
  padding: 12px 8px 12px 16px;
  cursor: pointer;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  background: rgba(var(--v-theme-surface-variant), 0.08);
}
.page-row {
  padding-right: 16px;
}
.assistant-card:hover,
.page-row:hover {
  background: rgba(var(--v-theme-primary), 0.08);
}
.detail-head {
  padding: 8px 16px 4px;
}
.prompt-preview {
  max-width: 520px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}
.chip-pad {
  padding-block: 4px;
  min-height: 28px;
}

.assistant-menu-wrap {
  position: relative;
}

.assistant-menu-pop {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  min-width: 190px;
  padding: 6px;
  border-radius: 12px;
  border: 1px solid rgba(var(--v-theme-surface-bright), 0.25);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.35);
  display: flex;
  flex-direction: column;
  gap: 2px;
  z-index: 30;
}

.assistant-menu-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}

.assistant-menu-item:hover {
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
}

.assistant-menu-item--danger {
  color: rgb(var(--v-theme-error));
}
</style>
