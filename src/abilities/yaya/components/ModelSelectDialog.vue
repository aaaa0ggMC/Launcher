<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import {
  KitAlert,
  KitButton,
  KitCard,
  KitChip,
  KitDivider,
  KitGrid,
  KitModal,
  KitSelect,
  KitTextField
} from '@ui/kit'
import { useI18n } from '@ui/i18n'
import type { ProviderConfig, YayaConfig } from '../types'

defineOptions({ name: 'ModelSelectDialog' })

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    currentModel: string
    currentProviderId?: string
    config: YayaConfig | null
  }>(),
  { currentProviderId: '' }
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'select', payload: { model: string; providerId: string }): void
  (e: 'add-custom-model', payload: { model: string; providerId: string }): void
}>()

const lang = inject('cockpit:lang', ref('zh')) as Ref<string>
const { t, te } = useI18n(lang)

const isOpen = computed({
  get: () => props.modelValue,
  set: (val) => emit('update:modelValue', val)
})

// 只展示已启用的服务商
const enabledProviders = computed<ProviderConfig[]>(() =>
  (props.config?.providers ?? []).filter((p) => p.enabled)
)

// Provider 过滤 Tab：'all' 或具体 provider.id
const selectedProviderTab = ref('all')

// 全局搜索（同时过滤所有 Provider 的模型名）
const globalSearch = ref('')

// 拉取结果只做本地覆盖显示，不直接改写 props 里的 config；
// 命令本身已在主进程落盘，父组件下次拉取配置时自然同步
const fetchedModels = ref<Record<string, string[]>>({})
watch(
  () => props.config,
  () => {
    fetchedModels.value = {}
  }
)
watch(
  () => enabledProviders.value.map((p) => p.id).join('|'),
  () => {
    if (
      selectedProviderTab.value !== 'all' &&
      !enabledProviders.value.some((p) => p.id === selectedProviderTab.value)
    ) {
      selectedProviderTab.value = 'all'
    }
  }
)

// 插件给模型加的小标签（插件 SDK hooks.modelHint，如价格 / 上下文长度）
const hints = ref<Record<string, { badges?: string[]; title?: string }>>({})
async function loadHints(): Promise<void> {
  const pairs = enabledProviders.value.flatMap((p) =>
    modelsOf(p).map((model) => ({ providerId: p.id, model }))
  )
  if (!pairs.length) return
  try {
    const r = (await window.cockpit.command('yaya.model-hints', {
      pairs: JSON.stringify(pairs)
    })) as { hints?: typeof hints.value }
    hints.value = r.hints ?? {}
  } catch {
    /* 没有标签也能选模型 */
  }
}
function hintOf(provider: ProviderConfig, model: string): { badges?: string[]; title?: string } {
  return hints.value[`${provider.id}/${model}`] ?? {}
}
watch(
  () => [isOpen.value, fetchedModels.value] as const,
  ([open]) => {
    if (open) void loadHints()
  }
)
let offHints: (() => void) | undefined
onMounted(() => {
  offHints = window.cockpit.on('cockpit:yaya-model-hints-changed', () => {
    if (isOpen.value) void loadHints()
  })
})
onBeforeUnmount(() => offHints?.())

// 轻量操作提示条（拉取成功 / 失败）
const toast = ref<{ text: string; ok: boolean } | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | null = null
function showToast(text: string, ok: boolean): void {
  toast.value = { text, ok }
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toast.value = null
  }, 4000)
}

const refreshingProviderId = ref<string | null>(null)
async function refreshModels(provider: ProviderConfig): Promise<void> {
  refreshingProviderId.value = provider.id
  try {
    const res = (await window.cockpit.command('yaya.provider-fetch-models', {
      providerId: provider.id
    })) as { ok: boolean; models?: string[]; error?: string }
    if (res.ok && res.models && res.models.length > 0) {
      fetchedModels.value = { ...fetchedModels.value, [provider.id]: res.models }
      showToast(
        te(
          'yaya.models.refreshOk',
          { name: provider.name, n: String(res.models.length) },
          '已从 {name} 拉取 {n} 个模型'
        ),
        true
      )
    } else {
      showToast(
        te(
          'yaya.models.refreshFail',
          { error: res.error || t('yaya.models.unknownError', '未知错误') },
          '拉取失败：{error}'
        ),
        false
      )
    }
  } catch (e) {
    showToast(te('yaya.models.refreshFail', { error: String(e) }, '拉取失败：{error}'), false)
  } finally {
    refreshingProviderId.value = null
  }
}

function modelsOf(provider: ProviderConfig): string[] {
  return fetchedModels.value[provider.id] ?? provider.models
}

function filteredModelsOf(provider: ProviderConfig): string[] {
  const q = globalSearch.value.trim().toLowerCase()
  if (!q) return modelsOf(provider)
  return modelsOf(provider).filter((m) => m.toLowerCase().includes(q))
}

/** 分组标题上的模型计数：有搜索词时显示「命中 / 总数」 */
function countLabel(provider: ProviderConfig): string {
  const total = modelsOf(provider).length
  if (globalSearch.value.trim()) {
    return te(
      'yaya.models.countSearch',
      { m: String(filteredModelsOf(provider).length), n: String(total) },
      '{m} / {n} 个模型'
    )
  }
  return te('yaya.models.count', { n: String(total) }, '{n} 个模型')
}

const totalModels = computed(() =>
  enabledProviders.value.reduce((acc, p) => acc + modelsOf(p).length, 0)
)

const displayedProviders = computed<ProviderConfig[]>(() => {
  if (selectedProviderTab.value === 'all') return enabledProviders.value
  return enabledProviders.value.filter((p) => p.id === selectedProviderTab.value)
})

function isCurrentModel(provider: ProviderConfig, model: string): boolean {
  if (model !== props.currentModel) return false
  return !props.currentProviderId || props.currentProviderId === provider.id
}

function handleSelect(model: string, providerId: string): void {
  emit('select', { model, providerId })
  isOpen.value = false
}

// 自定义模型
const customModelName = ref('')
const customProviderId = ref('')
const showCustomInput = ref(false)

function handleAddCustomModel(): void {
  const name = customModelName.value.trim()
  if (!name) return
  const provider =
    enabledProviders.value.find((p) => p.id === customProviderId.value) ?? enabledProviders.value[0]
  if (!provider) return
  emit('add-custom-model', { model: name, providerId: provider.id })
  handleSelect(name, provider.id)
  customModelName.value = ''
  showCustomInput.value = false
}

// 关闭时清掉筛选态，下次打开是干净界面
watch(isOpen, (v) => {
  if (v) return
  globalSearch.value = ''
  selectedProviderTab.value = 'all'
  showCustomInput.value = false
  toast.value = null
})
</script>

<template>
  <KitModal
    v-model="isOpen"
    :max-width="640"
    :title="t('yaya.models.title', '选择大模型')"
    :subtitle="t('yaya.models.subtitle', '切换推理模型与服务商')"
    icon="mdi-robot-outline"
  >
    <!-- 工具栏：Provider 过滤 tab + 全局搜索 -->
    <template v-if="enabledProviders.length > 0">
      <div class="pb-3">
        <div class="provider-tabs mb-3" role="tablist">
          <button
            type="button"
            role="tab"
            class="provider-tab-chip"
            :class="{ 'is-active': selectedProviderTab === 'all' }"
            :aria-selected="selectedProviderTab === 'all'"
            @click="selectedProviderTab = 'all'"
          >
            <v-icon icon="mdi-view-grid-outline" size="16" />
            <span>{{ t('yaya.models.tabAll', '全部') }} ({{ totalModels }})</span>
          </button>

          <button
            v-for="p in enabledProviders"
            :key="p.id"
            type="button"
            role="tab"
            class="provider-tab-chip"
            :class="{ 'is-active': selectedProviderTab === p.id }"
            :aria-selected="selectedProviderTab === p.id"
            @click="selectedProviderTab = p.id"
          >
            <v-icon :icon="p.type === 'ollama' ? 'mdi-server' : 'mdi-cloud-outline'" size="16" />
            <span>{{ p.name }} ({{ modelsOf(p).length }})</span>
          </button>
        </div>

        <KitTextField
          v-model="globalSearch"
          class="global-search"
          prefix-icon="mdi-magnify"
          :placeholder="t('yaya.models.search', '搜索模型名称...')"
          clearable
        />
      </div>

      <KitDivider class="mb-3" />
    </template>

    <!-- 模型列表 -->
    <div class="model-scroll">
      <!-- 操作提示条（轻量，不是大红块） -->
      <KitAlert v-if="toast" :tone="toast.ok ? 'success' : 'error'" class="mb-3" role="status">
        {{ toast.text }}
      </KitAlert>

      <!-- 空状态：没有启用的服务商 -->
      <div
        v-if="enabledProviders.length === 0"
        class="model-empty text-center py-8 text-medium-emphasis"
      >
        <v-icon icon="mdi-server-off" size="30" class="mb-2" />
        <div class="text-body-2 font-weight-medium mb-1">
          {{ t('yaya.models.emptyTitle', '暂无可用服务商') }}
        </div>
        <div class="text-caption">
          {{ t('yaya.models.emptyBody', '请先在设置里启用至少一个模型服务商') }}
        </div>
      </div>

      <div v-for="provider in displayedProviders" :key="provider.id" class="provider-group mb-4">
        <!-- 服务商头部：名称 + 计数 + 拉取 -->
        <div class="d-flex flex-wrap align-center ga-2 pb-2">
          <v-icon
            :icon="provider.type === 'ollama' ? 'mdi-server' : 'mdi-server-network'"
            size="18"
            color="primary"
          />
          <span class="text-subtitle-2 font-weight-bold text-truncate">{{ provider.name }}</span>
          <KitChip size="inline" class="info-chip">{{ provider.type }}</KitChip>
          <KitChip size="inline" tone="primary" class="info-chip">
            {{ countLabel(provider) }}
          </KitChip>
          <div class="flex-grow-1" />
          <KitButton
            icon-only
            size="sm"
            variant="ghost"
            icon="mdi-cloud-download-outline"
            :loading="refreshingProviderId === provider.id"
            :title="t('yaya.models.refresh', '从端点拉取模型列表')"
            :aria-label="t('yaya.models.refresh', '从端点拉取模型列表')"
            @click.stop="refreshModels(provider)"
          />
        </div>

        <div class="model-list">
          <button
            v-for="model in filteredModelsOf(provider)"
            :key="model"
            type="button"
            class="model-row"
            :class="{ 'is-active': isCurrentModel(provider, model) }"
            @click="handleSelect(model, provider.id)"
          >
            <v-icon
              :icon="isCurrentModel(provider, model) ? 'mdi-check-circle' : 'mdi-cube-outline'"
              :color="isCurrentModel(provider, model) ? 'primary' : 'medium-emphasis'"
              size="18"
              class="flex-shrink-0"
            />
            <div class="model-row-text">
              <div class="text-body-2 font-weight-medium text-truncate">
                {{ model }}
              </div>
              <div
                v-if="hintOf(provider, model).badges?.length"
                class="model-hint text-caption text-medium-emphasis"
                :title="hintOf(provider, model).title"
              >
                {{ hintOf(provider, model).badges!.join(' · ') }}
              </div>
            </div>
            <KitChip
              v-if="isCurrentModel(provider, model)"
              tone="primary"
              size="inline"
              class="active-tag-chip"
            >
              {{ t('yaya.models.current', '当前使用') }}
            </KitChip>
          </button>
        </div>

        <div
          v-if="filteredModelsOf(provider).length === 0"
          class="model-none text-caption text-medium-emphasis text-center py-4 border rounded border-dashed"
        >
          {{ t('yaya.models.noMatch', '未找到匹配的模型') }}
        </div>
      </div>

      <!-- 自定义模型 -->
      <KitCard
        v-if="enabledProviders.length > 0"
        variant="subtle"
        padding="sm"
        class="custom-model-card"
      >
        <div
          class="d-flex align-center justify-space-between cursor-pointer"
          @click="showCustomInput = !showCustomInput"
        >
          <div class="d-flex align-center ga-2">
            <v-icon icon="mdi-plus-circle-outline" size="18" color="primary" />
            <span class="text-body-2 font-weight-medium">
              {{ t('yaya.models.customTitle', '输入自定义模型名称') }}
            </span>
          </div>
          <v-icon :icon="showCustomInput ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="18" />
        </div>

        <div v-if="showCustomInput" class="pt-3">
          <KitGrid :min-col="200" :gap="12">
            <KitSelect
              v-model="customProviderId"
              :items="enabledProviders.map((p) => ({ title: p.name, value: p.id }))"
              :label="t('yaya.models.customProvider', '所属服务商')"
            />
            <KitTextField
              v-model="customModelName"
              :label="t('yaya.models.customName', '模型标识')"
              :placeholder="t('yaya.models.customPlaceholder', '如 claude-sonnet-4、qwen-max')"
              @keyup.enter="handleAddCustomModel"
            />
          </KitGrid>
          <div class="d-flex justify-end mt-3">
            <KitButton
              variant="tonal"
              icon="mdi-check"
              :disabled="!customModelName.trim()"
              @click="handleAddCustomModel"
            >
              {{ t('yaya.models.customApply', '应用并加入列表') }}
            </KitButton>
          </div>
        </div>
      </KitCard>
    </div>

    <template #footer>
      <KitButton
        v-if="globalSearch.trim()"
        variant="ghost"
        icon="mdi-refresh"
        @click="globalSearch = ''"
      >
        {{ t('yaya.models.resetSearch', '重置搜索') }}
      </KitButton>
      <div class="flex-grow-1" />
      <KitButton variant="tonal" @click="isOpen = false">
        {{ t('yaya.models.close', '关闭') }}
      </KitButton>
    </template>
  </KitModal>
</template>

<style scoped>
.model-select-card {
  border-radius: 14px;
  max-height: 82vh;
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-theme-surface-bright), 0.2);
}

/* chip 默认密度 + 显式 padding-block，label 不贴边 */
.provider-tab-chip,
.info-chip,
.active-tag-chip {
  padding-block: 4px;
  min-height: 24px;
}

/* tab 横向滑动列表本身滚，不会把滚动条甩到页面 */
.provider-tabs {
  display: flex;
  flex-wrap: nowrap;
  gap: 8px;
  max-width: 100%;
  overflow-x: auto;
  scrollbar-width: none;
}
.provider-tabs::-webkit-scrollbar {
  display: none;
}

.provider-tab-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  font: inherit;
  font-size: 0.8125rem;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}
.provider-tab-chip:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.provider-tab-chip.is-active {
  background: rgb(var(--v-theme-primary));
  border-color: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
}

.model-scroll {
  min-height: 0;
}

.model-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.model-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 44px;
  padding: 8px 12px;
  border: 0;
  border-radius: var(--kit-radius-md, 8px);
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.model-row:hover {
  background: rgba(var(--v-theme-primary), 0.08);
}

.model-row.is-active {
  background: rgba(var(--v-theme-primary), 0.12);
}

.model-row-text {
  flex: 1 1 auto;
  min-width: 0;
}

/* 轻量提示条：细边框 + 淡淡的语义色，不是大红块 */
.model-toast {
  border: 1px solid rgba(var(--v-theme-surface-bright), 0.25);
  background: rgba(var(--v-theme-surface-variant), 0.18);
}

.model-toast.is-ok {
  color: rgb(var(--v-theme-primary));
}

.model-toast.is-error {
  color: rgb(var(--v-theme-error));
}

.custom-model-card {
  background: rgba(var(--v-theme-surface-variant), 0.08);
  border-color: rgba(var(--v-theme-surface-bright), 0.3) !important;
}

/* 手机：弹窗全屏，卡片撑满，行高保触摸下限 */
@media (max-width: 720px) {
  .model-select-card {
    max-height: 100%;
    height: 100%;
  }

  .model-row {
    min-height: 48px;
  }
}
.model-hint {
  font-variant-numeric: tabular-nums;
}
</style>
